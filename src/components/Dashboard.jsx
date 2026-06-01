import React, { useState } from 'react';
import { FACTORY } from '../data/graph.js';
import { SIM } from '../sim/engine.js';
import { useSimTick, statusOf, TASK_STATUS, EVT_COLOR, IC, Battery, StatusPill, fmtClock } from '../lib/ui.jsx';
import { FactoryMap } from './FactoryMap.jsx';
/* ============================================================
   FLEET DASHBOARD — left fleet · center map+control · right telemetry
   ============================================================ */
const NId = FACTORY.nodeIndex;
const spdOf = a => (a.status === "RUNNING" && !a.waiting ? (a.baseSpeed * SIM.speedScale / 60) : 0);

const Arrow = () => <span className="mx-[5px] text-ink-ghost">→</span>;

/* ---------- AGV card ---------- */
function AGVCard({ a, selected }) {
  return (
    <div
      onClick={() => SIM.api.select(selected ? null : a.id)}
      className={"relative cursor-pointer overflow-hidden rounded-md border bg-surface px-3 py-[11px] transition-all hover:-translate-y-px hover:shadow-sm " +
        (selected ? "" : "border-line hover:border-line-strong")}
      style={selected ? { borderColor: a.color, boxShadow: `0 0 0 2px color-mix(in srgb, ${a.color} 22%, transparent), var(--shadow-md)` } : undefined}
    >
      <span className="absolute inset-y-0 left-0" style={{ background: a.color, opacity: selected ? 1 : 0.35, width: selected ? 4 : 3 }} />
      <div className="flex items-center gap-[10px]">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-[9px] shadow-sm" style={{ background: a.color }}>{React.cloneElement(IC.agv, { size: 17, style: { color: "#fff" } })}</span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-[7px] text-[13.5px] font-bold">{a.name}{a.load && <span className="text-[8.5px] font-bold tracking-[.06em] text-charging">● HÀNG</span>}</div>
          <div className="mono mt-px text-[11px] text-ink-faint">{NId[a.currentNode].label}<Arrow />{a.targetNode ? NId[a.targetNode].label : "—"}</div>
        </div>
        <StatusPill a={a} sm />
      </div>
      <div className="mt-[11px] grid grid-cols-[auto_1fr_1fr_1fr] items-center gap-[10px] border-t border-dashed border-line pt-[10px]">
        <Battery v={a.battery} w={48} />
        <div className="flex flex-col gap-[2px]"><span className="eyebrow text-[8.5px]">TỐC ĐỘ</span><b className="mono text-[12.5px] font-bold">{spdOf(a).toFixed(2)}<small className="text-[9px] font-medium text-ink-faint"> m/s</small></b></div>
        <div className="flex flex-col gap-[2px]"><span className="eyebrow text-[8.5px]">NHIỆM VỤ</span><b className="mono text-[12.5px] font-bold">{a.task || "—"}</b></div>
        <div className="flex flex-col gap-[2px]"><span className="eyebrow text-[8.5px]">KẾT NỐI</span>
          <b className="inline-flex items-center gap-1 text-[12.5px] font-bold" style={{ color: a.connected ? "var(--running)" : "var(--error)" }}>
            <span className="dot" style={{ width: 6, height: 6, background: a.connected ? "var(--running)" : "var(--error)" }} />{a.connected ? "OK" : "MẤT"}</b>
        </div>
      </div>
    </div>
  );
}

function FleetSidebar() {
  useSimTick();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState("ALL");
  const counts = {};
  SIM.agvs.forEach(a => { const k = a.isolated ? "ISO" : a.status; counts[k] = (counts[k] || 0) + 1; });
  let list = SIM.agvs;
  if (q) list = list.filter(a => a.name.toLowerCase().includes(q.toLowerCase()));
  if (filter !== "ALL") list = list.filter(a => a.status === filter);

  return (
    <aside className="panel flex min-h-0 flex-col overflow-hidden">
      <div className="flex items-start justify-between border-b border-line-soft px-[14px] py-[13px]">
        <div>
          <div className="eyebrow">ĐOÀN XE</div>
          <h3 className="mt-[2px] text-[15px] font-bold">Fleet · {SIM.agvs.length} AGV</h3>
        </div>
        <span className="chip"><span className="dot live" style={{ background: "var(--running)", "--ring": "var(--running)" }} />LIVE</span>
      </div>
      <div className="mx-3 mb-1 mt-[10px] flex h-[38px] items-center gap-2 rounded-[10px] border border-line bg-surface-2 px-[11px]">
        <span className="text-ink-faint">{IC.search}</span>
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Tìm AGV…" className="w-full border-none bg-transparent text-[13px] text-ink outline-none" />
      </div>
      <div className="flex flex-wrap gap-[5px] px-3 py-2">
        {[["ALL", "Tất cả"], ["RUNNING", "Chạy"], ["IDLE", "Chờ"], ["CHARGING", "Sạc"], ["ERROR", "Lỗi"]].map(([k, l]) => {
          const on = filter === k;
          return (
            <button key={k} onClick={() => setFilter(k)}
              className={"inline-flex cursor-pointer items-center gap-[5px] rounded-lg border px-[10px] py-1 text-[11.5px] font-semibold transition-all " +
                (on ? "border-ink bg-ink text-white" : "border-line bg-surface text-ink-faint hover:border-line-strong hover:text-ink-soft")}>
              {l}{k !== "ALL" && <em className="mono text-[10px] not-italic opacity-70">{counts[k] || 0}</em>}
            </button>
          );
        })}
      </div>
      <div className="scroll-y flex flex-1 flex-col gap-[9px] px-[10px] pb-3 pt-[2px]">
        {list.map(a => <AGVCard key={a.id} a={a} selected={SIM.selected === a.id} />)}
        {!list.length && <div className="px-[10px] py-6 text-center text-[12.5px] text-ink-faint">Không có AGV phù hợp</div>}
      </div>
    </aside>
  );
}

/* ---------- KPI + emergency strip ---------- */
function KpiStrip() {
  useSimTick();
  const c = { RUNNING: 0, IDLE: 0, CHARGING: 0, ERROR: 0 };
  SIM.agvs.forEach(a => { c[a.status] = (c[a.status] || 0) + 1; });
  const tasksActive = SIM.tasks.filter(t => ["QUEUED", "ASSIGNED", "RUNNING"].includes(t.status)).length;
  const occ = Object.keys(SIM.edgeOcc).length;
  const kpis = [
    { l: "ĐANG CHẠY", v: c.RUNNING, c: "var(--running)" },
    { l: "CHỜ LỆNH", v: c.IDLE, c: "var(--idle)" },
    { l: "ĐANG SẠC", v: c.CHARGING, c: "var(--charging)" },
    { l: "LỖI", v: c.ERROR, c: "var(--error)" },
    { l: "NHIỆM VỤ", v: tasksActive, c: "var(--accent)" },
    { l: "CẠNH BẬN", v: occ, c: "var(--warn)" },
  ];
  const stopped = SIM.emergency.stopAll;
  return (
    <div className="flex shrink-0 items-center justify-between gap-[14px] rounded-lg border border-line bg-surface px-[14px] py-[10px] shadow-sm">
      <div className="flex flex-1 gap-[6px]">
        {kpis.map(k => (
          <div key={k.l} className="flex min-w-[64px] flex-col items-center border-r border-line-soft px-4 py-1 last:border-r-0">
            <span className="mono text-[23px] font-bold leading-none" style={{ color: k.c }}>{k.v}</span>
            <span className="mt-1 text-[9px] font-semibold tracking-[.1em] text-ink-faint">{k.l}</span>
          </div>
        ))}
      </div>
      <div className="flex items-center gap-[7px]">
        {!stopped
          ? <button className="btn danger animate-estop-pulse text-[12.5px] tracking-[.02em]" onClick={SIM.api.emergencyStopAll}>{IC.stop} DỪNG KHẨN CẤP</button>
          : <button className="btn primary text-[12.5px] tracking-[.02em]" onClick={SIM.api.clearStop}>{IC.play} GIẢI TRỪ</button>}
        {SIM.emergency.paused
          ? <button className="btn" onClick={SIM.api.resumeFleet}>{IC.play} Tiếp tục</button>
          : <button className="btn" onClick={SIM.api.pauseFleet}>{IC.pause} Tạm dừng</button>}
        <button className="btn" onClick={SIM.api.resetAlarms}>{IC.reset} Reset báo động</button>
      </div>
    </div>
  );
}

/* ---------- task dispatch dock ---------- */
const PRIO_CLS = { HIGH: "bg-error-soft text-error", NORMAL: "bg-accent-soft text-accent", LOW: "bg-idle-soft text-ink-faint" };
function TaskDock() {
  useSimTick();
  const tasks = SIM.tasks.filter(t => t.status !== "COMPLETED" && t.status !== "FAILED").slice(0, 12);
  return (
    <div className="shrink-0 rounded-lg border border-line bg-surface shadow-sm">
      <div className="flex items-center justify-between border-b border-line-soft px-[13px] py-[9px]">
        <div className="eyebrow flex items-center gap-[7px]">{IC.route} ĐIỀU PHỐI NHIỆM VỤ <em className="mono rounded-md bg-accent-soft px-[7px] py-px text-[11px] not-italic text-accent">{tasks.length}</em></div>
        <button className="btn primary sm" onClick={SIM.api.addTask}>{IC.plus} Tạo nhiệm vụ</button>
      </div>
      <div className="flex min-h-[86px] gap-[9px] overflow-x-auto px-[13px] py-[11px]">
        {tasks.map(t => {
          const ts = TASK_STATUS[t.status];
          return (
            <div key={t.id} className="w-[168px] shrink-0 rounded-[9px] border border-l-[3px] border-line bg-surface-2 px-[10px] py-[9px]" style={{ borderLeftColor: ts.color }}>
              <div className="flex items-center justify-between">
                <b className="mono text-[12.5px]">{t.id}</b>
                <span className="tag" style={{ background: ts.color + "22", color: ts.color }}>{ts.vi}</span>
              </div>
              <div className="mono my-[6px] text-[12px] font-semibold text-ink-soft">{NId[t.pickup].label}<Arrow />{NId[t.dropoff].label}</div>
              <div className="flex items-center gap-[6px]">
                <span className={"rounded px-[6px] py-[2px] text-[8.5px] font-bold tracking-[.05em] " + PRIO_CLS[t.priority]}>{t.priority === "HIGH" ? "ƯU TIÊN" : t.priority === "NORMAL" ? "THƯỜNG" : "THẤP"}</span>
                <span className="mono text-[11px] font-semibold text-ink-faint">{t.agv ? t.agv.replace("AGV-", "#") : "—"}</span>
                <div className="ml-auto flex gap-[3px]">
                  <button title="Thử lại" onClick={() => SIM.api.retryTask(t.id)} className="grid cursor-pointer place-items-center rounded-[5px] border-none bg-transparent p-[3px] text-ink-faint hover:bg-surface-3 hover:text-ink">{React.cloneElement(IC.reset, { size: 13 })}</button>
                  <button title="Huỷ" onClick={() => SIM.api.cancelTask(t.id)} className="grid cursor-pointer place-items-center rounded-[5px] border-none bg-transparent p-[3px] text-ink-faint hover:bg-surface-3 hover:text-ink">{React.cloneElement(IC.trash, { size: 13 })}</button>
                </div>
              </div>
            </div>
          );
        })}
        {!tasks.length && <div className="self-center px-[10px] py-6 text-center text-[12.5px] text-ink-faint">Chưa có nhiệm vụ đang hoạt động</div>}
      </div>
    </div>
  );
}

/* ---------- telemetry (right) ---------- */
function TelemetryPanel() {
  useSimTick();
  const ws = SIM.ws;
  const occ = Object.entries(SIM.edgeOcc);
  const res = Object.keys(SIM.reserved).length;
  const waiting = SIM.agvs.filter(a => a.waiting && a.status === "RUNNING").length;
  const cell = "flex flex-col gap-[3px] bg-surface px-[14px] py-[9px]";
  return (
    <aside className="flex min-h-0 flex-col gap-3">
      {/* connection */}
      <div className="panel shrink-0 pb-3">
        <div className="flex items-start justify-between px-[14px] pt-[13px]">
          <div><div className="eyebrow">KẾT NỐI HỆ THỐNG</div><h3 className="mt-[2px] text-[15px] font-bold">Realtime Link</h3></div>
          <span className="chip" style={{ background: ws.connected ? "var(--running-soft)" : "var(--error-soft)", color: ws.connected ? "var(--running)" : "var(--error)", borderColor: "transparent" }}>
            <span className={"dot" + (ws.connected ? " live" : " blink")} style={{ background: ws.connected ? "var(--running)" : "var(--error)", "--ring": "var(--running)" }} />
            {ws.connected ? "ONLINE" : "RECONNECT"}
          </span>
        </div>
        <div className="mt-3 grid grid-cols-3 gap-px border-t border-line-soft" style={{ background: "var(--border-2)" }}>
          <div className={cell}><span className="eyebrow">WEBSOCKET</span><b className="mono text-[14px] font-bold" style={{ color: ws.connected ? "var(--running)" : "var(--error)" }}>{ws.connected ? "OPEN" : "DOWN"}</b></div>
          <div className={cell}><span className="eyebrow">ĐỘ TRỄ</span><b className="mono text-[14px] font-bold">{ws.latency}<small className="text-[9px] font-medium text-ink-faint"> ms</small></b></div>
          <div className={cell}><span className="eyebrow">PLC</span><b className="mono text-[14px] font-bold" style={{ color: "var(--running)" }}>RUN</b></div>
          <div className={cell}><span className="eyebrow">WATCHDOG</span><b className="mono text-[14px] font-bold" style={{ color: "var(--running)" }}>OK</b></div>
          <div className={cell}><span className="eyebrow">RECONNECT</span><b className="mono text-[14px] font-bold">{ws.reconnects}</b></div>
          <div className={cell}><span className="eyebrow">HOÀN TẤT</span><b className="mono text-[14px] font-bold" style={{ color: "var(--running)" }}>{SIM.stats.completed}</b></div>
        </div>
      </div>

      {/* traffic */}
      <div className="panel shrink-0 pb-3">
        <div className="eyebrow flex items-center gap-[7px] px-[13px] pt-[11px]">{IC.layers} ĐIỀU PHỐI LƯU LƯỢNG</div>
        <div className="grid grid-cols-2 gap-2 px-[13px] pt-[11px]">
          <div className="flex flex-col gap-px rounded-[9px] border border-line-soft bg-surface-2 px-[11px] py-[9px]"><b className="mono text-[22px] font-bold leading-none" style={{ color: "var(--accent)" }}>{occ.length}</b><span className="text-[10.5px] text-ink-faint">cạnh đang chiếm</span></div>
          <div className="flex flex-col gap-px rounded-[9px] border border-line-soft bg-surface-2 px-[11px] py-[9px]"><b className="mono text-[22px] font-bold leading-none" style={{ color: "var(--warn)" }}>{res}</b><span className="text-[10.5px] text-ink-faint">đặt trước</span></div>
          <div className="flex flex-col gap-px rounded-[9px] border border-line-soft bg-surface-2 px-[11px] py-[9px]"><b className="mono text-[22px] font-bold leading-none" style={{ color: "var(--warn)" }}>{waiting}</b><span className="text-[10.5px] text-ink-faint">AGV chờ đường</span></div>
          <div className="flex flex-col gap-px rounded-[9px] border border-line-soft bg-surface-2 px-[11px] py-[9px]"><b className="mono text-[22px] font-bold leading-none" style={{ color: "var(--error)" }}>{SIM.stats.conflicts}</b><span className="text-[10.5px] text-ink-faint">xung đột (tổng)</span></div>
        </div>
        {waiting > 0 && <div className="mx-[13px] mt-[10px] flex items-center gap-2 rounded-[9px] border px-[11px] py-2 text-[11.5px] font-semibold" style={{ background: "#fef6ec", borderColor: "#f6dfba", color: "#9a6611" }}><span className="dot blink" style={{ background: "var(--warn)" }} />Phát hiện chờ đường — bộ điều phối đang giải quyết</div>}
      </div>

      {/* event stream */}
      <div className="panel flex min-h-0 flex-1 flex-col overflow-hidden">
        <div className="flex items-start justify-between border-b border-line-soft px-[14px] py-[13px]"><div><div className="eyebrow">LUỒNG SỰ KIỆN</div><h3 className="mt-[2px] text-[15px] font-bold">Event Stream</h3></div>
          <span className="chip"><span className="dot live" style={{ background: "var(--accent)", "--ring": "var(--accent)" }} />STREAM</span></div>
        <div className="scroll-y flex-1 px-[6px] pb-[10px] pt-1">
          {SIM.events.slice(0, 60).map(ev => (
            <div key={ev.id} className="my-[2px] grid animate-slide-in grid-cols-[64px_64px_1fr] items-baseline gap-[7px] rounded-[7px] border-l-2 px-[9px] py-[6px] hover:bg-surface-2" style={{ borderLeftColor: EVT_COLOR[ev.level] }}>
              <span className="mono text-[10px] text-ink-faint">{fmtClock(ev.t)}</span>
              <span className="mono text-[9.5px] font-bold tracking-[.04em]" style={{ color: EVT_COLOR[ev.level] }}>{ev.type}</span>
              <span className="text-[12px] leading-[1.35] text-ink-soft" style={{ textWrap: "pretty" }}>{ev.msg}</span>
            </div>
          ))}
        </div>
      </div>
    </aside>
  );
}

/* ---------- dashboard root ---------- */
function Dashboard() {
  return (
    <div className="grid h-full gap-3 p-3" style={{ gridTemplateColumns: "320px 1fr 348px" }}>
      <FleetSidebar />
      <main className="flex min-w-0 flex-col gap-3">
        <KpiStrip />
        <div className="panel relative min-h-0 flex-1 overflow-hidden"><FactoryMap onPickNode={n => { if (SIM.selected) SIM.api.callAGV(SIM.selected, n.id); }} /></div>
        <TaskDock />
      </main>
      <TelemetryPanel />
    </div>
  );
}

export { Dashboard };
