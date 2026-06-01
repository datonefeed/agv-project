/* ============================================================
   MOCK REALTIME ORCHESTRATION ENGINE
   Pure JS singleton: graph routing (Dijkstra), AGV movement
   with interpolation, edge-reservation traffic control, task
   dispatch lifecycle, battery model, fake websocket + alarms.
   React reads SIM directly; useSimTick() drives re-render.
   ============================================================ */
import { FACTORY } from '../data/graph.js';

const F = FACTORY;
  const NI = F.nodeIndex;

  // ---------- adjacency + routing ----------
  const adj = {};
  F.nodes.forEach(n => (adj[n.id] = []));
  F.edges.forEach(e => {
    adj[e.source].push({ to: e.target, edge: e });
    if (e.dir === "bidirectional") adj[e.target].push({ to: e.source, edge: e });
  });
  const ek = (a, b) => (a < b ? a + "|" + b : b + "|" + a);
  const edgeMap = {};
  F.edges.forEach(e => { edgeMap[ek(e.source, e.target)] = e; });
  const edgeBetween = (a, b) => edgeMap[ek(a, b)];

  function dijkstra(start, goal) {
    if (start === goal) return [start];
    const dist = {}, prev = {}, seen = {};
    F.nodes.forEach(n => (dist[n.id] = Infinity));
    dist[start] = 0;
    const pq = [[0, start]];
    while (pq.length) {
      pq.sort((a, b) => a[0] - b[0]);
      const [d, u] = pq.shift();
      if (seen[u]) continue; seen[u] = 1;
      if (u === goal) break;
      (adj[u] || []).forEach(({ to, edge }) => {
        const nd = d + edge.length / (edge.speed || 1);
        if (nd < dist[to]) { dist[to] = nd; prev[to] = u; pq.push([nd, to]); }
      });
    }
    if (dist[goal] === Infinity) return null;
    const path = [goal]; let c = goal;
    while (c !== start) { c = prev[c]; if (c == null) return null; path.unshift(c); }
    return path;
  }

  // ---------- node helpers ----------
  const nodesByType = t => F.nodes.filter(n => n.type === t);
  const pickupNodes = nodesByType("pickup");
  const dropoffNodes = nodesByType("dropoff");
  const docks = nodesByType("charging");
  const junctions = F.nodes.filter(n => n.type === "junction" || n.type === "station");
  const rnd = arr => arr[(Math.random() * arr.length) | 0];

  // ---------- state ----------
  const COLORS = ["#2563eb", "#11a36b", "#f59e0b", "#6366f1", "#e23d3d", "#0ea5e9", "#db2777", "#7c3aed"];
  export const SIM = {
    agvs: [],
    tasks: [],
    events: [],
    edgeOcc: {},      // edgeKey -> agvId  (occupied)
    nodeRes: {},      // nodeId -> agvId   (reserved / occupied)
    reserved: {},     // edgeKey -> agvId  (look-ahead reservation, for overlay)
    emergency: { stopAll: false, paused: false },
    ws: { connected: true, latency: 24, since: Date.now(), reconnects: 0 },
    plc: { connected: true, watchdog: true },
    speedScale: 1,
    stats: { completed: 0, failed: 0, conflicts: 0 },
    selected: null,
    listeners: new Set(),
    frame: 0,
    paused: false,
  };
  window.SIM = SIM;

  let seq = 1;
  function emit(level, type, msg, agvId) {
    SIM.events.unshift({ id: seq++, t: Date.now(), level, type, msg, agvId });
    if (SIM.events.length > 200) SIM.events.length = 200;
  }

  // ---------- task ----------
  let taskSeq = 1;
  function makeTask() {
    const p = rnd(pickupNodes), d = rnd(dropoffNodes);
    const t = {
      id: "T" + String(taskSeq++).padStart(3, "0"),
      pickup: p.id, dropoff: d.id,
      priority: Math.random() < 0.22 ? "HIGH" : (Math.random() < 0.5 ? "NORMAL" : "LOW"),
      status: "QUEUED", agv: null, created: Date.now(), retries: 0,
    };
    SIM.tasks.unshift(t);
    if (SIM.tasks.length > 40) SIM.tasks.length = 40;
    emit("info", "TASK", `${t.id} đã vào hàng đợi · ${NI[p.id].label} → ${NI[d.id].label}`);
    return t;
  }

  // ---------- agv ----------
  function makeAGV(i) {
    const start = rnd(junctions);
    const a = {
      id: "AGV-" + String(i + 1).padStart(2, "0"),
      name: "AGV-" + String(i + 1).padStart(2, "0"),
      color: COLORS[i % COLORS.length],
      status: "IDLE",
      battery: 55 + Math.random() * 40,
      baseSpeed: 78 + Math.random() * 26,   // px/s
      currentNode: start.id,
      targetNode: null,
      route: [start.id], segIndex: 0, segT: 0,
      x: start.x, y: start.y, heading: -Math.PI / 2,
      task: null, phase: "idle",
      waiting: false, connected: true, isolated: false,
      claimedEdge: null,
      load: false,
      lastEvt: 0, errAt: 0,
    };
    SIM.nodeRes[start.id] = a.id;
    return a;
  }
  function spawn(n) {
    for (let i = 0; i < n; i++) SIM.agvs.push(makeAGV(i));
  }

  function assignTask(agv, task) {
    const route = dijkstra(agv.currentNode, task.pickup);
    if (!route) { task.status = "QUEUED"; return false; }
    agv.task = task.id; agv.phase = "toPickup";
    agv.route = route; agv.segIndex = 0; agv.segT = 0;
    agv.targetNode = task.pickup;
    agv.status = "RUNNING";
    task.status = "ASSIGNED"; task.agv = agv.id;
    emit("ok", "DISPATCH", `${task.id} → ${agv.name} · đến điểm lấy ${NI[task.pickup].label}`, agv.id);
    return true;
  }

  function routeTo(agv, target) {
    const r = dijkstra(agv.currentNode, target);
    if (!r) return false;
    agv.route = r; agv.segIndex = 0; agv.segT = 0; agv.targetNode = target;
    return true;
  }

  function nearestDock(agv) {
    let best = null, bd = Infinity;
    docks.forEach(d => {
      if (SIM.nodeRes[d.id] && SIM.nodeRes[d.id] !== agv.id) return;
      const r = dijkstra(agv.currentNode, d.id);
      if (r) { const len = r.length; if (len < bd) { bd = len; best = d; } }
    });
    return best || rnd(docks);
  }

  function updatePos(agv) {
    const a = NI[agv.route[agv.segIndex]];
    const b = NI[agv.route[agv.segIndex + 1]];
    if (!b) { agv.x = a.x; agv.y = a.y; return; }
    agv.x = a.x + (b.x - a.x) * agv.segT;
    agv.y = a.y + (b.y - a.y) * agv.segT;
    const ang = Math.atan2(b.y - a.y, b.x - a.x);
    // smooth heading
    let d = ang - agv.heading;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    agv.heading += d * 0.25;
  }

  function releaseClaims(agv) {
    if (agv.claimedEdge && SIM.edgeOcc[agv.claimedEdge] === agv.id) delete SIM.edgeOcc[agv.claimedEdge];
    agv.claimedEdge = null;
  }

  function onRouteDone(agv) {
    const node = NI[agv.currentNode];
    if (agv.phase === "toPickup") {
      const t = SIM.tasks.find(x => x.id === agv.task);
      if (t) { t.status = "RUNNING"; agv.load = true; emit("info", "PICK", `${agv.name} đã lấy hàng tại ${node.label}`, agv.id); routeTo(agv, t.dropoff); agv.phase = "toDropoff"; agv.status = "RUNNING"; }
      else { agv.phase = "idle"; agv.status = "IDLE"; }
    } else if (agv.phase === "toDropoff") {
      const t = SIM.tasks.find(x => x.id === agv.task);
      if (t) { t.status = "COMPLETED"; t.done = Date.now(); SIM.stats.completed++; emit("ok", "DONE", `${t.id} hoàn tất tại ${node.label} · ${agv.name}`, agv.id); }
      agv.load = false; agv.task = null; agv.phase = "idle"; agv.status = "IDLE";
    } else if (agv.phase === "toCharge") {
      agv.status = "CHARGING"; agv.phase = "charging";
      emit("ok", "CHARGE", `${agv.name} bắt đầu sạc tại ${node.label}`, agv.id);
    } else {
      agv.status = "IDLE"; agv.phase = "idle";
    }
  }

  function step(agv, dt) {
    if (SIM.emergency.stopAll || SIM.emergency.paused || agv.isolated || agv.status === "ERROR") {
      agv.waiting = false; return;
    }
    // charging
    if (agv.status === "CHARGING") {
      agv.battery = Math.min(100, agv.battery + 7 * dt);
      if (agv.battery >= 99.5) {
        agv.battery = 100; agv.status = "IDLE"; agv.phase = "idle";
        emit("info", "CHARGE", `${agv.name} sạc đầy, sẵn sàng nhận lệnh`, agv.id);
      }
      return;
    }

    // low battery → go charge
    if (agv.battery < 18 && agv.phase !== "toCharge" && agv.phase !== "charging") {
      const d = nearestDock(agv);
      if (d && routeTo(agv, d.id)) { agv.phase = "toCharge"; agv.status = "DOCKING"; agv.task = null; emit("warn", "BATTERY", `${agv.name} pin yếu (${agv.battery | 0}%) → về dock ${d.label}`, agv.id); }
    }

    // idle → take a task or wander
    if (agv.phase === "idle" && (!agv.route || agv.segIndex >= agv.route.length - 1)) {
      const q = SIM.tasks.find(t => t.status === "QUEUED");
      if (q && agv.battery > 25) { assignTask(agv, q); }
      else if (Math.random() < 0.004) { routeTo(agv, rnd(junctions).id); agv.phase = "wander"; agv.status = "RUNNING"; }
      else { agv.status = "IDLE"; return; }
    }
    if (agv.phase === "wander" && (!agv.route || agv.segIndex >= agv.route.length - 1)) { agv.phase = "idle"; agv.status = "IDLE"; return; }
    if (!agv.route || agv.segIndex >= agv.route.length - 1) { onRouteDone(agv); return; }

    const aId = agv.route[agv.segIndex], bId = agv.route[agv.segIndex + 1];
    const key = ek(aId, bId);

    // claim edge + next node
    if (agv.claimedEdge !== key) {
      const occ = SIM.edgeOcc[key], nres = SIM.nodeRes[bId];
      if ((occ && occ !== agv.id) || (nres && nres !== agv.id)) {
        if (!agv.waiting) { SIM.stats.conflicts++; if (Date.now() - agv.lastEvt > 4000) { agv.lastEvt = Date.now(); emit("warn", "TRAFFIC", `${agv.name} chờ tại ${NI[aId].label} · cạnh ${NI[bId].label} đang bận`, agv.id); } }
        agv.waiting = true; SIM.reserved[key] = occ || nres; return;
      }
      releaseClaims(agv);
      SIM.edgeOcc[key] = agv.id; SIM.nodeRes[bId] = agv.id; agv.claimedEdge = key; agv.waiting = false;
    }

    const edge = edgeBetween(aId, bId);
    const len = edge ? edge.length : Math.hypot(NI[aId].x - NI[bId].x, NI[aId].y - NI[bId].y);
    const v = agv.baseSpeed * SIM.speedScale * (edge ? edge.speed : 1);
    agv.segT += (v * dt) / len;
    agv.battery = Math.max(0, agv.battery - dt * (0.42 + (agv.load ? 0.18 : 0)));

    if (agv.segT >= 1) {
      agv.segT = 0;
      if (SIM.edgeOcc[key] === agv.id) delete SIM.edgeOcc[key];
      if (SIM.nodeRes[aId] === agv.id) delete SIM.nodeRes[aId];
      agv.claimedEdge = null;
      agv.currentNode = bId; agv.segIndex++;
      if (agv.segIndex >= agv.route.length - 1) onRouteDone(agv);
    }
    updatePos(agv);
  }

  // ---------- random alarms / ws ----------
  function randomEvents(dt) {
    // ws latency jitter
    SIM.ws.latency = Math.max(8, Math.round(SIM.ws.latency + (Math.random() - 0.5) * 6));
    // occasional reconnect
    if (SIM.ws.connected && Math.random() < 0.0006) {
      SIM.ws.connected = false; emit("err", "WS", "Mất kết nối WebSocket · đang thử lại…");
      setTimeout(() => { SIM.ws.connected = true; SIM.ws.reconnects++; SIM.ws.since = Date.now(); emit("ok", "WS", "WebSocket đã kết nối lại"); }, 2400 + Math.random() * 2000);
    }
    // random transient AGV fault
    if (Math.random() < 0.0008) {
      const cand = SIM.agvs.filter(a => a.status !== "ERROR" && !a.isolated && a.status !== "CHARGING");
      if (cand.length) {
        const a = rnd(cand); a.status = "ERROR"; a.errAt = Date.now(); releaseClaims(a);
        emit("err", "ALARM", `${a.name} báo lỗi cảm biến an toàn`, a.id);
        setTimeout(() => { if (a.status === "ERROR") { a.status = "IDLE"; a.phase = "idle"; emit("ok", "ALARM", `${a.name} đã khôi phục`, a.id); } }, 5000 + Math.random() * 4000);
      }
    }
  }

  // ---------- loop ----------
  let last = performance.now(), acc = 0, taskTimer = 0;
  function loop(now) {
    let dt = (now - last) / 1000; last = now;
    if (dt > 0.1) dt = 0.1;
    if (!SIM.paused) {
      SIM.reserved = {};
      SIM.agvs.forEach(a => step(a, dt));
      randomEvents(dt);
      taskTimer += dt;
      const active = SIM.tasks.filter(t => t.status === "QUEUED" || t.status === "ASSIGNED" || t.status === "RUNNING").length;
      if (taskTimer > 3.2 && active < 7) { taskTimer = 0; if (Math.random() < 0.8) makeTask(); }
    }
    SIM.frame++;
    acc += dt;
    if (acc > 0.05) { acc = 0; SIM.listeners.forEach(fn => fn(SIM.frame)); }
    requestAnimationFrame(loop);
  }

  // ---------- public API ----------
  SIM.api = {
    select: id => { SIM.selected = id; SIM.listeners.forEach(fn => fn(SIM.frame)); },
    emergencyStopAll() { SIM.emergency.stopAll = true; SIM.agvs.forEach(releaseClaims); emit("err", "E-STOP", "DỪNG KHẨN CẤP TOÀN BỘ ĐOÀN XE"); },
    clearStop() { SIM.emergency.stopAll = false; emit("ok", "E-STOP", "Đã giải trừ dừng khẩn cấp"); },
    pauseFleet() { SIM.emergency.paused = true; emit("warn", "FLEET", "Tạm dừng đoàn xe"); },
    resumeFleet() { SIM.emergency.paused = false; SIM.emergency.stopAll = false; emit("ok", "FLEET", "Tiếp tục vận hành đoàn xe"); },
    resetAlarms() { SIM.agvs.forEach(a => { if (a.status === "ERROR") { a.status = "IDLE"; a.phase = "idle"; } }); emit("ok", "ALARM", "Đã reset toàn bộ cảnh báo"); },
    isolate(id) { const a = SIM.agvs.find(x => x.id === id); if (a) { a.isolated = !a.isolated; releaseClaims(a); emit(a.isolated ? "warn" : "ok", "ISOLATE", `${a.name} ${a.isolated ? "đã cô lập" : "đã đưa lại vận hành"}`, id); } },
    callAGV(id, target) { const a = SIM.agvs.find(x => x.id === id); if (a && routeTo(a, target)) { a.phase = "wander"; a.status = "RUNNING"; emit("info", "CALL", `Gọi ${a.name} → ${NI[target].label}`, id); } },
    addTask: makeTask,
    cancelTask(id) { const t = SIM.tasks.find(x => x.id === id); if (t && t.status !== "COMPLETED") { t.status = "FAILED"; const a = SIM.agvs.find(x => x.id === t.agv); if (a) { a.task = null; a.phase = "idle"; a.status = "IDLE"; a.load = false; } emit("warn", "TASK", `${t.id} đã huỷ`); } },
    retryTask(id) { const t = SIM.tasks.find(x => x.id === id); if (t) { t.status = "QUEUED"; t.agv = null; t.retries++; emit("info", "TASK", `${t.id} thử lại (#${t.retries})`); } },
    setSpeedScale(v) { SIM.speedScale = v; },
    togglePause() { SIM.paused = !SIM.paused; },
  };

  // ---------- boot ----------
  spawn(6);
  for (let i = 0; i < 5; i++) makeTask();
  emit("ok", "SYS", "Hệ thống điều phối AGV khởi động · 6 xe online");
  requestAnimationFrame(loop);

  // expose routing for designer/use
  SIM.dijkstra = dijkstra;
  SIM.ek = ek;

