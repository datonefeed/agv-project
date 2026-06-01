import React, { useState, useEffect, useRef, useMemo, useCallback, useLayoutEffect } from 'react';
import { FACTORY } from '../data/graph.js';
import { SIM } from '../sim/engine.js';
import { useSimTick, statusOf, IC } from '../lib/ui.jsx';
/* ============================================================
   FACTORY MAP — graph topology canvas
   zoom / pan · grid · zones · edges (traffic state) · nodes ·
   AGV markers (interpolated + rotated) · route + heatmap · minimap
   ============================================================ */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const F = FACTORY;
const NI = F.nodeIndex;
const ekey = (a, b) => (a < b ? a + "|" + b : b + "|" + a);

function nodeVisual(n) {
  if (n.type === "charging") return { icon: IC.bolt, fill: "#11a36b", soft: "#d6f3e6", r: 15 };
  if (n.type === "station") return { icon: IC.station, fill: "#2563eb", soft: "#e0ebff", r: 14 };
  if (n.type === "pickup") return { icon: IC.pickup, fill: "#11a36b", soft: "#d6f3e6", r: 13 };
  if (n.type === "dropoff") return { icon: IC.dropoff, fill: "#f59e0b", soft: "#fdedce", r: 13 };
  return { icon: null, fill: "#5d6e88", soft: "#fff", r: 10 };
}

/* AGV robot marker */
function AGVMarker({ a, selected, onSel }) {
  const s = statusOf(a);
  const deg = (a.heading * 180) / Math.PI;
  const dim = a.status === "ERROR" || a.isolated;
  return (
    <g transform={`translate(${a.x},${a.y})`} style={{ cursor: "pointer" }}
       onClick={e => { e.stopPropagation(); onSel(a.id); }}>
      {selected && <circle r="26" fill="none" stroke={a.color} strokeWidth="2" opacity="0.5">
        <animate attributeName="r" values="22;30;22" dur="1.6s" repeatCount="indefinite" />
        <animate attributeName="opacity" values="0.55;0;0.55" dur="1.6s" repeatCount="indefinite" />
      </circle>}
      <g transform={`rotate(${deg})`}>
        {/* glow */}
        <rect x="-16" y="-12" width="32" height="24" rx="7" fill={a.color} opacity={dim ? 0.12 : 0.22}
              style={{ filter: "blur(5px)" }} />
        {/* body */}
        <rect x="-15" y="-11" width="30" height="22" rx="6" fill={dim ? "#9aa6ba" : a.color}
              stroke="#fff" strokeWidth="2.2" />
        {/* nose / direction */}
        <path d="M15 -6 L21 0 L15 6 Z" fill={dim ? "#9aa6ba" : a.color} stroke="#fff" strokeWidth="1.6" />
        {/* window */}
        <rect x="-9" y="-7" width="14" height="14" rx="3" fill="#ffffff" opacity="0.92" />
        {a.load && <rect x="-7" y="-5" width="10" height="10" rx="2" fill="#f59e0b" stroke="#fff" strokeWidth="1.3" />}
        {a.waiting && a.status === "RUNNING" &&
          <circle cx="0" cy="0" r="3.4" fill="var(--warn)" className="blink" />}
      </g>
      {/* label */}
      <g transform="translate(0,22)">
        <rect x="-26" y="-9" width="52" height="17" rx="8" fill="#0d1626" opacity="0.86" />
        <text x="0" y="3" textAnchor="middle" fill="#fff" fontSize="10" fontWeight="700"
              fontFamily="var(--mono)">{a.name.replace("AGV-", "")}</text>
        <circle cx="-18" cy="-0.5" r="3" fill={s.color} />
      </g>
    </g>
  );
}

function FactoryMap({ onPickNode }) {
  useSimTick();
  const wrapRef = useRef(null);
  const [view, setView] = useState({ k: 0.62, tx: 60, ty: 30 });
  const [layers, setLayers] = useState({ grid: true, zones: true, labels: true, traffic: true, arrows: true, heat: false });
  const drag = useRef(null);
  const wasDrag = useRef(false);
  const fitted = useRef(false);

  const fit = useCallback(() => {
    const el = wrapRef.current; if (!el) return;
    const W = el.clientWidth, H = el.clientHeight;
    const k = clamp(Math.min(W / F.WORLD_W, H / F.WORLD_H) * 0.94, 0.2, 2.6);
    setView({ k, tx: (W - F.WORLD_W * k) / 2, ty: (H - F.WORLD_H * k) / 2 });
  }, []);
  useLayoutEffect(() => { if (!fitted.current) { fitted.current = true; fit(); } }, [fit]);
  useEffect(() => { window.addEventListener("resize", fit); return () => window.removeEventListener("resize", fit); }, [fit]);

  const onWheel = e => {
    e.preventDefault();
    const r = wrapRef.current.getBoundingClientRect();
    const mx = e.clientX - r.left, my = e.clientY - r.top;
    const f = e.deltaY < 0 ? 1.13 : 1 / 1.13;
    setView(v => { const k = clamp(v.k * f, 0.22, 2.8); return { k, tx: mx - (mx - v.tx) * (k / v.k), ty: my - (my - v.ty) * (k / v.k) }; });
  };
  const onDown = e => { drag.current = { x: e.clientX, y: e.clientY, tx: view.tx, ty: view.ty, moved: false }; };
  const onMove = e => {
    if (!drag.current) return;
    const dx = e.clientX - drag.current.x, dy = e.clientY - drag.current.y;
    if (Math.abs(dx) + Math.abs(dy) > 3) drag.current.moved = true;
    setView(v => ({ ...v, tx: drag.current.tx + dx, ty: drag.current.ty + dy }));
  };
  const onUp = () => { if (drag.current) wasDrag.current = drag.current.moved; drag.current = null; };
  const zoom = f => setView(v => { const el = wrapRef.current; const mx = el.clientWidth / 2, my = el.clientHeight / 2; const k = clamp(v.k * f, 0.22, 2.8); return { k, tx: mx - (mx - v.tx) * (k / v.k), ty: my - (my - v.ty) * (k / v.k) }; });

  const sel = SIM.agvs.find(a => a.id === SIM.selected);

  // heatmap data
  const heat = useMemo(() => {
    if (!layers.heat) return [];
    return F.nodes.map(n => {
      let c = 0; SIM.agvs.forEach(a => { if (Math.hypot(a.x - n.x, a.y - n.y) < 170) c++; });
      return { x: n.x, y: n.y, c };
    }).filter(h => h.c > 0);
  }, [layers.heat, SIM.frame]);

  const Lt = ({ k, label }) =>
    <button onClick={() => setLayers(s => ({ ...s, [k]: !s[k] }))}
      className={"rounded-[7px] border border-transparent px-[9px] py-1 text-[11px] font-semibold transition-all " +
        (layers[k] ? "bg-accent-soft text-accent" : "text-ink-faint hover:bg-surface-3 hover:text-ink-soft")}>{label}</button>;

  return (
    <div ref={wrapRef}
         className="absolute inset-0 select-none overflow-hidden"
         style={{ background: "radial-gradient(700px 500px at 70% 0%, #f4f7fc, transparent), linear-gradient(160deg, #eef2f9, #e7ecf5)" }}
         onWheel={onWheel} onMouseDown={onDown} onMouseMove={onMove} onMouseUp={onUp} onMouseLeave={onUp}
         onClick={() => { if (wasDrag.current) { wasDrag.current = false; return; } SIM.api.select(null); }}>
      <svg width="100%" height="100%" style={{ display: "block", cursor: drag.current ? "grabbing" : "grab" }}>
        <defs>
          <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
            <path d="M40 0H0V40" fill="none" stroke="var(--grid)" strokeWidth="1" />
          </pattern>
          <pattern id="gridBig" width="200" height="200" patternUnits="userSpaceOnUse">
            <path d="M200 0H0V200" fill="none" stroke="#cdd6e6" strokeWidth="1.3" />
          </pattern>
          <radialGradient id="heatG"><stop offset="0%" stopColor="#e23d3d" stopOpacity="0.45" /><stop offset="100%" stopColor="#e23d3d" stopOpacity="0" /></radialGradient>
        </defs>

        <g transform={`translate(${view.tx},${view.ty}) scale(${view.k})`}>
          {/* board */}
          <rect x="0" y="0" width={F.WORLD_W} height={F.WORLD_H} rx="22" fill="url(#map-bg)" />
          <rect x="0" y="0" width={F.WORLD_W} height={F.WORLD_H} rx="22" fill="#fbfcfe" />
          {layers.grid && <>
            <rect x="0" y="0" width={F.WORLD_W} height={F.WORLD_H} rx="22" fill="url(#grid)" />
            <rect x="0" y="0" width={F.WORLD_W} height={F.WORLD_H} rx="22" fill="url(#gridBig)" />
          </>}
          <rect x="1" y="1" width={F.WORLD_W - 2} height={F.WORLD_H - 2} rx="22" fill="none" stroke="var(--border-strong)" strokeWidth="1.5" />

          {/* heatmap */}
          {layers.heat && heat.map((h, i) => <circle key={i} cx={h.x} cy={h.y} r={80 + h.c * 34} fill="url(#heatG)" />)}

          {/* zones */}
          {layers.zones && F.zones.map(z => <Zone key={z.id} z={z} />)}

          {/* edges */}
          <g>{F.edges.map(e => <EdgePath key={e.id} e={e} layers={layers} />)}</g>

          {/* route of selected agv */}
          {sel && sel.route && sel.segIndex < sel.route.length - 1 &&
            <Route agv={sel} />}

          {/* nodes */}
          {F.nodes.map(n => <NodeMark key={n.id} n={n} layers={layers}
            occupied={SIM.nodeRes[n.id]} sel={sel}
            onClick={() => { if (drag.current?.moved) return; onPickNode && onPickNode(n); }} />)}

          {/* agvs */}
          {SIM.agvs.map(a => <AGVMarker key={a.id} a={a} selected={SIM.selected === a.id} onSel={SIM.api.select} />)}
        </g>
      </svg>

      {/* layer toggles */}
      <div className="absolute left-3 top-3 flex items-center gap-[5px] rounded-[11px] border border-line px-[9px] py-[6px] shadow-md backdrop-blur-md" style={{ background: "rgba(255,255,255,.86)" }}>
        <span className="eyebrow mr-[2px]">LỚP</span>
        <Lt k="zones" label="Khu vực" /><Lt k="traffic" label="Lưu lượng" />
        <Lt k="arrows" label="Hướng" /><Lt k="labels" label="Nhãn" />
        <Lt k="heat" label="Mật độ" /><Lt k="grid" label="Lưới" />
      </div>

      {/* zoom controls */}
      <div className="absolute right-3 top-3 z-[5] flex flex-col overflow-hidden rounded-[11px] border border-line shadow-md" style={{ background: "rgba(255,255,255,.92)" }}>
        <button onClick={() => zoom(1.2)} className="grid h-[34px] w-9 place-items-center border-b border-line-soft bg-transparent text-[18px] text-ink-soft hover:bg-surface-2 hover:text-ink">+</button>
        <button onClick={() => zoom(1 / 1.2)} className="grid h-[34px] w-9 place-items-center border-b border-line-soft bg-transparent text-[18px] text-ink-soft hover:bg-surface-2 hover:text-ink">−</button>
        <button onClick={fit} title="Fit" className="grid h-[34px] w-9 place-items-center bg-transparent text-ink-soft hover:bg-surface-2 hover:text-ink">{IC.expand}</button>
      </div>

      {/* legend */}
      <div className="absolute bottom-3 left-3 flex gap-[14px] rounded-[10px] border border-line px-3 py-[7px] shadow-md backdrop-blur-md" style={{ background: "rgba(255,255,255,.86)" }}>
        <span className="flex items-center gap-[6px] text-[11px] font-semibold text-ink-soft"><i className="inline-block h-1 w-[14px] rounded-[2px]" style={{ background: "var(--track)" }} />Tuyến</span>
        <span className="flex items-center gap-[6px] text-[11px] font-semibold text-ink-soft"><i className="inline-block h-1 w-[14px] rounded-[2px]" style={{ background: "var(--accent)" }} />Đang chiếm</span>
        <span className="flex items-center gap-[6px] text-[11px] font-semibold text-ink-soft"><i className="inline-block h-1 w-[14px] rounded-[2px]" style={{ background: "var(--warn)" }} />Đặt trước</span>
        <span className="flex items-center gap-[6px] text-[11px] font-semibold text-ink-soft"><i className="inline-block h-1 w-[14px] rounded-[2px]" style={{ background: "var(--error)" }} />Chặn</span>
      </div>

      {/* minimap */}
      <Minimap view={view} wrapRef={wrapRef} setView={setView} />
    </div>
  );
}

function Zone({ z }) {
  const a = z.accent;
  return (
    <g>
      <rect x={z.x} y={z.y} width={z.w} height={z.h} rx="14"
            fill={a} fillOpacity="0.06" stroke={a} strokeOpacity="0.5" strokeWidth="1.6" strokeDasharray="7 6" />
      <g transform={`translate(${z.x + 14},${z.y + 14})`}>
        <rect x="0" y="0" width={z.label.length * 9 + 18} height="24" rx="6" fill={a} fillOpacity="0.92" />
        <text x="9" y="16" fill="#fff" fontSize="12.5" fontWeight="700" letterSpacing="0.6"
              fontFamily="var(--sans)">{z.label}</text>
      </g>
      {z.kind === "factory" && [0, 1, 2].map(i =>
        <rect key={i} x={z.x + 34 + i * (z.w - 80) / 3} y={z.y + z.h - 78} width={(z.w - 110) / 3} height="54" rx="5"
              fill={a} fillOpacity="0.1" stroke={a} strokeOpacity="0.35" strokeWidth="1.4" />)}
    </g>
  );
}

function EdgePath({ e, layers }) {
  const A = NI[e.source], B = NI[e.target];
  const key = ekey(e.source, e.target);
  const occ = SIM.edgeOcc[key];
  const res = SIM.reserved[key];
  let col = "var(--track)", flow = false, dash = false, fcol = "var(--accent)";
  if (layers.traffic && occ) { flow = true; fcol = "var(--accent)"; }
  else if (layers.traffic && res) { dash = true; col = "var(--track)"; }

  const mx = (A.x + B.x) / 2, my = (A.y + B.y) / 2;
  const ang = (Math.atan2(B.y - A.y, B.x - A.x) * 180) / Math.PI;
  return (
    <g>
      {/* casing */}
      <line x1={A.x} y1={A.y} x2={B.x} y2={B.y} stroke="#cdd7e6" strokeWidth="11" strokeLinecap="round" />
      <line x1={A.x} y1={A.y} x2={B.x} y2={B.y} stroke="#eef2f9" strokeWidth="7" strokeLinecap="round" />
      {/* core */}
      <line x1={A.x} y1={A.y} x2={B.x} y2={B.y} stroke={col} strokeWidth="3" strokeLinecap="round" opacity="0.9" />
      {res && layers.traffic &&
        <line x1={A.x} y1={A.y} x2={B.x} y2={B.y} stroke="var(--warn)" strokeWidth="3.4" strokeLinecap="round"
              strokeDasharray="6 8" opacity="0.9" />}
      {flow &&
        <line x1={A.x} y1={A.y} x2={B.x} y2={B.y} stroke={fcol} strokeWidth="4" strokeLinecap="round"
              strokeDasharray="2 10" style={{ animation: "dash-flow 14s linear infinite" }} />}
      {/* direction arrow */}
      {layers.arrows && e.dir === "one-way" &&
        <path d="M-5 -4 L4 0 L-5 4" transform={`translate(${mx},${my}) rotate(${ang})`}
              fill="none" stroke="#7c8aa3" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />}
    </g>
  );
}

function Route({ agv }) {
  const pts = agv.route.slice(agv.segIndex).map(id => `${NI[id].x},${NI[id].y}`).join(" ");
  return (
    <g>
      <polyline points={`${agv.x},${agv.y} ${agv.route.slice(agv.segIndex + 1).map(id => `${NI[id].x},${NI[id].y}`).join(" ")}`}
                fill="none" stroke={agv.color} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" opacity="0.28" />
      <polyline points={`${agv.x},${agv.y} ${agv.route.slice(agv.segIndex + 1).map(id => `${NI[id].x},${NI[id].y}`).join(" ")}`}
                fill="none" stroke={agv.color} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"
                strokeDasharray="3 9" style={{ animation: "dash-flow 10s linear infinite" }} />
      {agv.targetNode && <g transform={`translate(${NI[agv.targetNode].x},${NI[agv.targetNode].y})`}>
        <circle r="16" fill="none" stroke={agv.color} strokeWidth="2" strokeDasharray="4 4" />
      </g>}
    </g>
  );
}

function NodeMark({ n, layers, occupied, sel, onClick }) {
  const v = nodeVisual(n);
  const isOcc = occupied && (!sel || occupied !== sel.id);
  const isSel = sel && occupied === sel.id;
  const special = n.type !== "junction";
  const callable = sel && sel.status !== "ERROR";
  return (
    <g transform={`translate(${n.x},${n.y})`} style={{ cursor: callable ? "crosshair" : "pointer" }}
       onClick={e => { e.stopPropagation(); onClick(); }}>
      {(isOcc || isSel) && <circle r={v.r + 7} fill="none" stroke={isSel ? sel.color : "var(--accent)"} strokeWidth="2" opacity="0.55" />}
      {special ? (
        <>
          <circle r={v.r} fill={v.soft} stroke={v.fill} strokeWidth="2" />
          <g transform="translate(-8,-8)" style={{ color: v.fill }}>{React.cloneElement(v.icon, { size: 16 })}</g>
        </>
      ) : (
        <rect x={-v.r} y={-v.r} width={v.r * 2} height={v.r * 2} rx="4"
              fill="#ffffff" stroke="var(--node-stroke)" strokeWidth="1.6" />
      )}
      {layers.labels && !special &&
        <text x="0" y="3.5" textAnchor="middle" fontSize="10" fontWeight="700"
              fill="var(--ink-soft)" fontFamily="var(--mono)">{n.label}</text>}
      {layers.labels && special &&
        <text x="0" y={v.r + 13} textAnchor="middle" fontSize="9.5" fontWeight="700"
              fill={v.fill} fontFamily="var(--mono)">{n.dockNo ? n.dockNo : n.label}</text>}
    </g>
  );
}

function Minimap({ view, wrapRef, setView }) {
  useSimTick();
  const W = 168, H = Math.round((F.WORLD_H / F.WORLD_W) * W);
  const s = W / F.WORLD_W;
  const el = wrapRef.current;
  let vb = null;
  if (el) {
    const cw = el.clientWidth, ch = el.clientHeight;
    vb = { x: (-view.tx / view.k) * s, y: (-view.ty / view.k) * s, w: (cw / view.k) * s, h: (ch / view.k) * s };
  }
  const jump = e => {
    const r = e.currentTarget.getBoundingClientRect();
    const wx = (e.clientX - r.left) / s, wy = (e.clientY - r.top) / s;
    const cw = wrapRef.current.clientWidth, ch = wrapRef.current.clientHeight;
    setView(v => ({ ...v, tx: cw / 2 - wx * v.k, ty: ch / 2 - wy * v.k }));
  };
  return (
    <div className="absolute bottom-3 right-3 rounded-[11px] border border-line p-[5px] shadow-md" style={{ background: "rgba(255,255,255,.92)" }} onMouseDown={e => e.stopPropagation()}>
      <svg width={W} height={H} onClick={jump} style={{ cursor: "pointer", display: "block" }}>
        <rect x="0" y="0" width={W} height={H} rx="6" fill="#f1f4fa" stroke="var(--border)" />
        {F.edges.map(e => { const A = NI[e.source], B = NI[e.target]; return <line key={e.id} x1={A.x * s} y1={A.y * s} x2={B.x * s} y2={B.y * s} stroke="#b9c4d8" strokeWidth="1" />; })}
        {F.zones.filter(z => z.kind === "factory").map(z => <rect key={z.id} x={z.x * s} y={z.y * s} width={z.w * s} height={z.h * s} fill={z.accent} fillOpacity="0.12" />)}
        {SIM.agvs.map(a => <circle key={a.id} cx={a.x * s} cy={a.y * s} r="2.6" fill={a.color} />)}
        {vb && <rect x={vb.x} y={vb.y} width={vb.w} height={vb.h} fill="var(--accent)" fillOpacity="0.1" stroke="var(--accent)" strokeWidth="1.4" rx="3" />}
      </svg>
    </div>
  );
}

export { FactoryMap, clamp, ekey };
