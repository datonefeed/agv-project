import React, { useState, useRef, useEffect } from 'react';
import { FACTORY } from '../data/graph.js';
import { IC } from '../lib/ui.jsx';
import { clamp } from './FactoryMap.jsx';
/* ============================================================
   FACTORY TOPOLOGY DESIGNER
   drag-drop palette · move nodes · connect edges · zones ·
   node/edge property panels · export / import / autosave JSON
   ============================================================ */
const DF = FACTORY;
let dStateRef = { nodes: [], edges: [] }; // mirror for quick lookups

const CANVAS_BG = "radial-gradient(700px 500px at 70% 0%, #f4f7fc, transparent), linear-gradient(160deg, #eef2f9, #e7ecf5)";
const PANEL_BLUR = { background: "rgba(255,255,255,.92)" };
const FIN = "rounded-[9px] border border-line bg-surface-2 px-[11px] py-2 text-[13px] text-ink outline-none transition-all focus:border-accent focus:bg-surface focus:shadow-[0_0_0_3px_var(--accent-soft)]";
const RNG = "w-full p-0 accent-[var(--accent)]";

const PALETTE = [
  { type: "path",     label: "Path Node",   icon: IC.grid,    fill: "#5d6e88" },
  { type: "station",  label: "Station",     icon: IC.station, fill: "#2563eb" },
  { type: "charging", label: "Charging",    icon: IC.bolt,    fill: "#11a36b" },
  { type: "pickup",   label: "Pickup",      icon: IC.pickup,  fill: "#11a36b" },
  { type: "dropoff",  label: "Dropoff",     icon: IC.dropoff, fill: "#f59e0b" },
  { type: "traffic",  label: "Traffic Pt",  icon: IC.warn,    fill: "#ef7d22" },
];
const TYPE_VIS = {
  path: { fill: "#5d6e88", soft: "#fff", icon: null },
  station: { fill: "#2563eb", soft: "#e0ebff", icon: IC.station },
  charging: { fill: "#11a36b", soft: "#d6f3e6", icon: IC.bolt },
  pickup: { fill: "#11a36b", soft: "#d6f3e6", icon: IC.pickup },
  dropoff: { fill: "#f59e0b", soft: "#fdedce", icon: IC.dropoff },
  traffic: { fill: "#ef7d22", soft: "#fde6d3", icon: IC.warn },
};

function seedGraph() {
  const saved = localStorage.getItem("agv-topology-v1");
  if (saved) { try { const p = JSON.parse(saved); if (p.nodes?.length) return p; } catch (e) {} }
  return {
    nodes: DF.nodes.map(n => ({
      id: n.id, x: n.x, y: n.y, type: n.type, label: n.label || n.id,
      capacity: 1, dock: n.type === "charging" ? "rear" : "none", waitTimeout: 30,
      charging: n.type === "charging", priority: 1,
    })),
    edges: DF.edges.map(e => ({
      id: e.id, source: e.source, target: e.target, dir: e.dir,
      speedLimit: Math.round((e.speed || 1) * 100) / 100, reservation: true, queue: e.dir !== "one-way", lock: false,
    })),
    zones: DF.zones.map(z => ({ ...z })),
  };
}

function Designer() {
  const [g, setG] = useState(seedGraph);
  const [mode, setMode] = useState("select");        // select | connect | zone
  const [sel, setSel] = useState(null);              // {kind:'node'|'edge'|'zone', id}
  const [view, setView] = useState({ k: 0.58, tx: 50, ty: 24 });
  const [connectFrom, setConnectFrom] = useState(null);
  const [io, setIo] = useState(null);                // 'export' | 'import'
  const [ioText, setIoText] = useState("");
  const wrap = useRef(null);
  const ds = useRef(null);
  let nseq = useRef(900);

  useEffect(() => { dStateRef = g; localStorage.setItem("agv-topology-v1", JSON.stringify(g)); }, [g]);

  const toWorld = (cx, cy) => { const r = wrap.current.getBoundingClientRect(); return { x: (cx - r.left - view.tx) / view.k, y: (cy - r.top - view.ty) / view.k }; };

  // ---- palette drag/drop ----
  const onDrop = e => {
    e.preventDefault();
    const type = e.dataTransfer.getData("agv-type"); if (!type) return;
    const { x, y } = toWorld(e.clientX, e.clientY);
    const id = "n" + (++nseq.current);
    const node = { id, x: Math.round(x), y: Math.round(y), type, label: type === "path" ? id.slice(1) : type.toUpperCase(), capacity: 1, dock: type === "charging" ? "rear" : "none", waitTimeout: 30, charging: type === "charging", priority: 1 };
    setG(s => ({ ...s, nodes: [...s.nodes, node] }));
    setSel({ kind: "node", id }); setMode("select");
  };

  // ---- canvas pointer ----
  const onWheel = e => { e.preventDefault(); const r = wrap.current.getBoundingClientRect(); const mx = e.clientX - r.left, my = e.clientY - r.top; const f = e.deltaY < 0 ? 1.12 : 1 / 1.12; setView(v => { const k = clamp(v.k * f, 0.25, 2.6); return { k, tx: mx - (mx - v.tx) * (k / v.k), ty: my - (my - v.ty) * (k / v.k) }; }); };
  const bgDown = e => {
    if (mode === "zone") { const w = toWorld(e.clientX, e.clientY); ds.current = { mode: "zone", x0: w.x, y0: w.y }; return; }
    ds.current = { mode: "pan", x: e.clientX, y: e.clientY, tx: view.tx, ty: view.ty, moved: false };
    if (mode === "select") { setSel(null); setConnectFrom(null); }
  };
  const nodeDown = (e, n) => {
    e.stopPropagation();
    if (mode === "connect") {
      if (!connectFrom) setConnectFrom(n.id);
      else if (connectFrom !== n.id) {
        const id = "e" + (++nseq.current);
        setG(s => ({ ...s, edges: [...s.edges, { id, source: connectFrom, target: n.id, dir: "one-way", speedLimit: 1.0, reservation: true, queue: false, lock: false }] }));
        setSel({ kind: "edge", id }); setConnectFrom(null);
      }
      return;
    }
    setSel({ kind: "node", id: n.id });
    ds.current = { mode: "node", id: n.id, sx: e.clientX, sy: e.clientY, ox: n.x, oy: n.y };
  };
  const move = e => {
    const d = ds.current; if (!d) return;
    if (d.mode === "pan") { const dx = e.clientX - d.x, dy = e.clientY - d.y; if (Math.abs(dx) + Math.abs(dy) > 2) d.moved = true; setView(v => ({ ...v, tx: d.tx + dx, ty: d.ty + dy })); }
    else if (d.mode === "node") { const dx = (e.clientX - d.sx) / view.k, dy = (e.clientY - d.sy) / view.k; setG(s => ({ ...s, nodes: s.nodes.map(n => n.id === d.id ? { ...n, x: Math.round(d.ox + dx), y: Math.round(d.oy + dy) } : n) })); }
    else if (d.mode === "zone") { const w = toWorld(e.clientX, e.clientY); d.cur = w; setG(s => ({ ...s, _previewZone: { x: Math.min(d.x0, w.x), y: Math.min(d.y0, w.y), w: Math.abs(w.x - d.x0), h: Math.abs(w.y - d.y0) } })); }
  };
  const up = () => {
    const d = ds.current; ds.current = null;
    if (d && d.mode === "zone" && d.cur) {
      const x = Math.min(d.x0, d.cur.x), y = Math.min(d.y0, d.cur.y), w = Math.abs(d.cur.x - d.x0), h = Math.abs(d.cur.y - d.y0);
      setG(s => { const ns = { ...s }; delete ns._previewZone; if (w > 40 && h > 40) { const id = "z" + (++nseq.current); ns.zones = [...s.zones, { id, label: "ZONE", kind: "factory", x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h), accent: "#6366f1" }]; setSel({ kind: "zone", id }); } return ns; });
      setMode("select");
    }
  };

  const zoom = f => setView(v => { const el = wrap.current; const mx = el.clientWidth / 2, my = el.clientHeight / 2; const k = clamp(v.k * f, 0.25, 2.6); return { k, tx: mx - (mx - v.tx) * (k / v.k), ty: my - (my - v.ty) * (k / v.k) }; });
  const fit = () => { const el = wrap.current; const k = clamp(Math.min(el.clientWidth / DF.WORLD_W, el.clientHeight / DF.WORLD_H) * 0.94, 0.2, 2.6); setView({ k, tx: (el.clientWidth - DF.WORLD_W * k) / 2, ty: (el.clientHeight - DF.WORLD_H * k) / 2 }); };

  // ---- mutation helpers ----
  const updNode = patch => setG(s => ({ ...s, nodes: s.nodes.map(n => n.id === sel.id ? { ...n, ...patch } : n) }));
  const updEdge = patch => setG(s => ({ ...s, edges: s.edges.map(e => e.id === sel.id ? { ...e, ...patch } : e) }));
  const updZone = patch => setG(s => ({ ...s, zones: s.zones.map(z => z.id === sel.id ? { ...z, ...patch } : z) }));
  const del = () => {
    if (!sel) return;
    if (sel.kind === "node") setG(s => ({ ...s, nodes: s.nodes.filter(n => n.id !== sel.id), edges: s.edges.filter(e => e.source !== sel.id && e.target !== sel.id) }));
    if (sel.kind === "edge") setG(s => ({ ...s, edges: s.edges.filter(e => e.id !== sel.id) }));
    if (sel.kind === "zone") setG(s => ({ ...s, zones: s.zones.filter(z => z.id !== sel.id) }));
    setSel(null);
  };

  const nodeById = id => g.nodes.find(n => n.id === id);
  const selNode = sel?.kind === "node" ? nodeById(sel.id) : null;
  const selEdge = sel?.kind === "edge" ? g.edges.find(e => e.id === sel.id) : null;
  const selZone = sel?.kind === "zone" ? g.zones.find(z => z.id === sel.id) : null;

  const doExport = () => { setIo("export"); setIoText(JSON.stringify({ nodes: g.nodes, edges: g.edges, zones: g.zones }, null, 2)); };
  const doImport = () => { setIo("import"); setIoText(""); };
  const applyImport = () => { try { const p = JSON.parse(ioText); if (p.nodes) { setG({ nodes: p.nodes, edges: p.edges || [], zones: p.zones || [] }); setIo(null); } } catch (e) { alert("JSON không hợp lệ"); } };
  const download = () => { const blob = new Blob([JSON.stringify({ nodes: g.nodes, edges: g.edges, zones: g.zones }, null, 2)], { type: "application/json" }); const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "factory-topology.json"; a.click(); };
  const resetSeed = () => { localStorage.removeItem("agv-topology-v1"); setG(seedGraph()); setSel(null); };

  const zoomBtn = "grid h-[34px] w-9 place-items-center bg-transparent text-[18px] text-ink-soft hover:bg-surface-2 hover:text-ink";

  return (
    <div className="grid h-full gap-3 p-3" style={{ gridTemplateColumns: "248px 1fr 312px" }}>
      {/* palette */}
      <aside className="panel flex flex-col overflow-hidden">
        <div className="flex items-start justify-between border-b border-line-soft px-[14px] py-[13px]"><div><div className="eyebrow">THƯ VIỆN</div><h3 className="mt-[2px] text-[15px] font-bold">Phần tử</h3></div></div>
        <div className="flex flex-col gap-[7px] p-3">
          {PALETTE.map(p => (
            <div key={p.type} draggable
                 onDragStart={e => { e.dataTransfer.setData("agv-type", p.type); e.dataTransfer.effectAllowed = "copy"; }}
                 className="flex cursor-grab items-center gap-[11px] rounded-[10px] border border-line bg-surface px-[11px] py-[10px] text-[13px] font-semibold transition-all hover:translate-x-[2px] hover:border-accent hover:shadow-sm active:cursor-grabbing">
              <span className="grid h-[30px] w-[30px] shrink-0 place-items-center rounded-[8px]" style={{ background: p.fill + "1a", color: p.fill }}>{React.cloneElement(p.icon, { size: 17 })}</span>
              <span>{p.label}</span>
              <span className="ml-auto text-[14px] text-ink-ghost">⠿</span>
            </div>
          ))}
        </div>
        <div className="mx-3 mt-auto rounded-[10px] border border-dashed border-line-strong bg-surface-2 p-[11px] text-[11.5px] leading-[1.5] text-ink-faint">Kéo phần tử vào canvas để tạo node. Bật <b className="text-accent">Nối</b> rồi click 2 node để tạo path.</div>
        <div className="grid grid-cols-2 gap-[6px] border-t border-line-soft p-3">
          <button className="btn sm justify-center" onClick={doExport}>{React.cloneElement(IC.save, { size: 14 })} Export</button>
          <button className="btn sm justify-center" onClick={doImport}>{React.cloneElement(IC.layers, { size: 14 })} Import</button>
          <button className="btn sm justify-center" onClick={download}>JSON ↓</button>
          <button className="btn sm justify-center" onClick={resetSeed}>{React.cloneElement(IC.reset, { size: 14 })} Mặc định</button>
        </div>
      </aside>

      {/* canvas */}
      <main className="panel flex flex-col overflow-hidden">
        <div className="flex shrink-0 items-center justify-between border-b border-line-soft px-[13px] py-[10px]">
          <div className="seg">
            <button className={mode === "select" ? "on" : ""} onClick={() => { setMode("select"); setConnectFrom(null); }}>Chọn</button>
            <button className={mode === "connect" ? "on" : ""} onClick={() => { setMode("connect"); setSel(null); }}>{React.cloneElement(IC.link, { size: 14 })} Nối</button>
            <button className={mode === "zone" ? "on" : ""} onClick={() => { setMode("zone"); setSel(null); }}>Khu vực</button>
          </div>
          <div className="flex items-center gap-[9px]">
            {mode === "connect" && (connectFrom ? <span className="text-[12px] font-semibold text-accent">Chọn node đích…</span> : <span className="text-[12px] font-semibold text-accent">Chọn node nguồn…</span>)}
            <span className="chip mono">{g.nodes.length} node · {g.edges.length} edge · {g.zones.length} zone</span>
            <button className="btn sm danger" disabled={!sel} onClick={del}>{React.cloneElement(IC.trash, { size: 14 })} Xoá</button>
          </div>
        </div>
        <div className="relative min-h-0 flex-1 select-none overflow-hidden" ref={wrap} onWheel={onWheel} onMouseDown={bgDown} onMouseMove={move} onMouseUp={up} onMouseLeave={up}
             onDragOver={e => e.preventDefault()} onDrop={onDrop}
             style={{ background: CANVAS_BG, cursor: mode === "zone" ? "crosshair" : mode === "connect" ? "cell" : "grab" }}>
          <svg width="100%" height="100%">
            <defs><pattern id="dgrid" width="40" height="40" patternUnits="userSpaceOnUse"><path d="M40 0H0V40" fill="none" stroke="var(--grid)" strokeWidth="1" /></pattern></defs>
            <g transform={`translate(${view.tx},${view.ty}) scale(${view.k})`}>
              <rect x="0" y="0" width={DF.WORLD_W} height={DF.WORLD_H} rx="20" fill="#fbfcfe" stroke="var(--border-strong)" />
              <rect x="0" y="0" width={DF.WORLD_W} height={DF.WORLD_H} rx="20" fill="url(#dgrid)" />
              {/* zones */}
              {g.zones.map(z => (
                <g key={z.id} onMouseDown={e => { if (mode === "select") { e.stopPropagation(); setSel({ kind: "zone", id: z.id }); } }} style={{ cursor: "pointer" }}>
                  <rect x={z.x} y={z.y} width={z.w} height={z.h} rx="12" fill={z.accent} fillOpacity="0.07" stroke={z.accent} strokeOpacity={sel?.id === z.id ? 1 : 0.5} strokeWidth={sel?.id === z.id ? 2.4 : 1.6} strokeDasharray="7 6" />
                  <text x={z.x + 12} y={z.y + 20} fill={z.accent} fontSize="13" fontWeight="700">{z.label}</text>
                </g>
              ))}
              {g._previewZone && <rect x={g._previewZone.x} y={g._previewZone.y} width={g._previewZone.w} height={g._previewZone.h} rx="12" fill="#6366f1" fillOpacity="0.1" stroke="#6366f1" strokeDasharray="6 5" />}
              {/* edges */}
              {g.edges.map(e => { const A = nodeById(e.source), B = nodeById(e.target); if (!A || !B) return null; const mx = (A.x + B.x) / 2, my = (A.y + B.y) / 2; const ang = Math.atan2(B.y - A.y, B.x - A.x) * 180 / Math.PI; const on = sel?.kind === "edge" && sel.id === e.id; return (
                <g key={e.id} onMouseDown={ev => { if (mode === "select") { ev.stopPropagation(); setSel({ kind: "edge", id: e.id }); } }} style={{ cursor: "pointer" }}>
                  <line x1={A.x} y1={A.y} x2={B.x} y2={B.y} stroke="transparent" strokeWidth="14" />
                  <line x1={A.x} y1={A.y} x2={B.x} y2={B.y} stroke={on ? "var(--accent)" : e.lock ? "var(--error)" : "#2b3a52"} strokeWidth={on ? 4 : 3} strokeLinecap="round" />
                  <path d="M-5 -4 L4 0 L-5 4" transform={`translate(${mx},${my}) rotate(${ang})`} fill="none" stroke={on ? "var(--accent)" : "#7c8aa3"} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                  {e.dir === "bidirectional" && <path d="M5 -4 L-4 0 L5 4" transform={`translate(${mx},${my}) rotate(${ang})`} fill="none" stroke={on ? "var(--accent)" : "#7c8aa3"} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />}
                </g>
              ); })}
              {/* nodes */}
              {g.nodes.map(n => { const v = TYPE_VIS[n.type] || TYPE_VIS.path; const on = sel?.kind === "node" && sel.id === n.id; const cf = connectFrom === n.id; return (
                <g key={n.id} transform={`translate(${n.x},${n.y})`} onMouseDown={e => nodeDown(e, n)} style={{ cursor: mode === "connect" ? "cell" : "move" }}>
                  {(on || cf) && <circle r="20" fill="none" stroke={cf ? "var(--warn)" : "var(--accent)"} strokeWidth="2" strokeDasharray={cf ? "4 4" : "0"} />}
                  {n.type === "path"
                    ? <rect x="-11" y="-11" width="22" height="22" rx="4" fill="#fff" stroke="var(--node-stroke)" strokeWidth="1.6" />
                    : <circle r="14" fill={v.soft} stroke={v.fill} strokeWidth="2" />}
                  {v.icon ? <g transform="translate(-8,-8)" style={{ color: v.fill }}>{React.cloneElement(v.icon, { size: 16 })}</g>
                    : <text x="0" y="3.5" textAnchor="middle" fontSize="9.5" fontWeight="700" fill="var(--ink-soft)" fontFamily="var(--mono)">{n.label}</text>}
                  {n.type !== "path" && <text x="0" y="26" textAnchor="middle" fontSize="9" fontWeight="700" fill={v.fill} fontFamily="var(--mono)">{n.label}</text>}
                </g>
              ); })}
            </g>
          </svg>
          <div className="absolute right-3 top-3 z-[5] flex flex-col overflow-hidden rounded-[11px] border border-line shadow-md" style={PANEL_BLUR}>
            <button onClick={() => zoom(1.2)} className={zoomBtn + " border-b border-line-soft"}>+</button>
            <button onClick={() => zoom(1 / 1.2)} className={zoomBtn + " border-b border-line-soft"}>−</button>
            <button onClick={fit} className={zoomBtn}>{IC.expand}</button>
          </div>
        </div>
      </main>

      {/* property panel */}
      <aside className="panel flex flex-col overflow-hidden">
        {!sel && <div className="m-auto px-[26px] py-[30px] text-center text-ink-faint"><div className="mx-auto mb-[14px] grid h-[58px] w-[58px] place-items-center rounded-[16px] bg-surface-2 text-ink-ghost">{React.cloneElement(IC.cog, { size: 30 })}</div><p className="text-[12.5px] leading-[1.5]">Chọn node, edge hoặc khu vực để cấu hình thuộc tính.</p></div>}
        {selNode && <NodeProps n={selNode} upd={updNode} />}
        {selEdge && <EdgeProps e={selEdge} upd={updEdge} a={nodeById(selEdge.source)} b={nodeById(selEdge.target)} />}
        {selZone && <ZoneProps z={selZone} upd={updZone} />}
      </aside>

      {/* IO modal */}
      {io && <div className="fixed inset-0 z-[100] grid place-items-center backdrop-blur-[3px]" style={{ background: "rgba(13,22,38,.42)" }} onClick={() => setIo(null)}>
        <div className="w-[min(620px,92vw)] overflow-hidden rounded-[18px] bg-surface shadow-lg" onClick={e => e.stopPropagation()}>
          <div className="flex items-center justify-between border-b border-line-soft px-[14px] py-[13px]"><h3 className="text-[15px] font-bold">{io === "export" ? "Export Topology JSON" : "Import Topology JSON"}</h3><button className="btn ghost sm" onClick={() => setIo(null)}>✕</button></div>
          <textarea value={ioText} onChange={e => setIoText(e.target.value)} placeholder={io === "import" ? "Dán JSON vào đây…" : ""} spellCheck={false}
            className="mono h-[320px] w-full resize-none border-y border-line-soft bg-surface-2 p-[14px] text-[12px] leading-[1.5] text-ink-soft outline-none" />
          <div className="flex justify-end gap-2 p-[13px]">
            {io === "export" ? <><button className="btn sm" onClick={() => { navigator.clipboard?.writeText(ioText); }}>Copy</button><button className="btn primary sm" onClick={download}>Tải xuống</button></>
              : <button className="btn primary sm" onClick={applyImport}>Nạp topology</button>}
          </div>
        </div>
      </div>}
    </div>
  );
}

/* ---- property field atoms ---- */
const Field = ({ label, children }) => <label className="mb-[13px] flex flex-col gap-[5px]"><span className="eyebrow">{label}</span>{children}</label>;
const Toggle = ({ on, set, label }) => <button className={"ptoggle" + (on ? " on" : "")} onClick={() => set(!on)}><span className="knob" />{label}</button>;
const PropsHead = ({ bg, icon, eyebrow, title }) => (
  <div className="mb-[13px] flex items-center gap-[11px] border-b border-line-soft pb-[13px]">
    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[10px] shadow-sm" style={{ background: bg }}>{icon}</span>
    <div><div className="eyebrow">{eyebrow}</div><h3 className="mono mt-px text-[15px]">{title}</h3></div>
  </div>
);

function NodeProps({ n, upd }) {
  const v = TYPE_VIS[n.type] || TYPE_VIS.path;
  return (
    <div className="overflow-y-auto p-[14px]">
      <PropsHead bg={v.fill} eyebrow={"NODE · " + n.type.toUpperCase()} title={n.id}
        icon={v.icon ? React.cloneElement(v.icon, { size: 16, style: { color: "#fff" } }) : <b className="text-[12px] text-white">N</b>} />
      <Field label="Nhãn"><input className={FIN} value={n.label} onChange={e => upd({ label: e.target.value })} /></Field>
      <Field label="Loại node"><select className={FIN} value={n.type} onChange={e => upd({ type: e.target.value })}>{Object.keys(TYPE_VIS).map(t => <option key={t} value={t}>{t}</option>)}</select></Field>
      <div className="grid grid-cols-2 gap-[10px]">
        <Field label="Sức chứa AGV"><input className={FIN} type="number" min="1" value={n.capacity} onChange={e => upd({ capacity: +e.target.value })} /></Field>
        <Field label="Ưu tiên"><input className={FIN} type="number" min="0" max="10" value={n.priority} onChange={e => upd({ priority: +e.target.value })} /></Field>
      </div>
      <Field label="Chế độ docking"><select className={FIN} value={n.dock} onChange={e => upd({ dock: e.target.value })}><option value="none">Không</option><option value="rear">Lùi vào</option><option value="front">Tiến vào</option><option value="side">Cạnh bên</option></select></Field>
      <Field label="Wait timeout (s)"><input className={FIN} type="number" value={n.waitTimeout} onChange={e => upd({ waitTimeout: +e.target.value })} /></Field>
      <Toggle on={n.charging} set={val => upd({ charging: val })} label="Cho phép sạc tại node" />
      <Field label="Toạ độ"><span className="mono py-[7px] text-[12px] text-ink-soft">x {n.x} · y {n.y}</span></Field>
    </div>
  );
}
function EdgeProps({ e, upd, a, b }) {
  return (
    <div className="overflow-y-auto p-[14px]">
      <PropsHead bg="#2b3a52" eyebrow="EDGE / PATH" title={e.id} icon={React.cloneElement(IC.route, { size: 16, style: { color: "#fff" } })} />
      <Field label="Tuyến"><span className="mono py-[7px] text-[12px] text-ink-soft">{a?.label} → {b?.label} · {a && b ? Math.round(Math.hypot(a.x - b.x, a.y - b.y)) : 0} px</span></Field>
      <Field label="Hướng đi"><div className="seg w-full"><button className={"flex-1 " + (e.dir === "one-way" ? "on" : "")} onClick={() => upd({ dir: "one-way" })}>Một chiều</button><button className={"flex-1 " + (e.dir === "bidirectional" ? "on" : "")} onClick={() => upd({ dir: "bidirectional" })}>Hai chiều</button></div></Field>
      <Field label={`Giới hạn tốc độ · ${e.speedLimit.toFixed(2)} m/s`}><input className={RNG} type="range" min="0.3" max="1.8" step="0.05" value={e.speedLimit} onChange={ev => upd({ speedLimit: +ev.target.value })} /></Field>
      <Toggle on={e.reservation} set={val => upd({ reservation: val })} label="Bật đặt trước (reservation)" />
      <Toggle on={e.queue} set={val => upd({ queue: val })} label="Cho phép xếp hàng (queue)" />
      <Toggle on={e.lock} set={val => upd({ lock: val })} label="Khoá lưu lượng (traffic lock)" />
    </div>
  );
}
function ZoneProps({ z, upd }) {
  const colors = ["#2563eb", "#6366f1", "#0ea5e9", "#11a36b", "#f59e0b", "#e23d3d"];
  return (
    <div className="overflow-y-auto p-[14px]">
      <PropsHead bg={z.accent} eyebrow="KHU VỰC" title={z.id} icon={React.cloneElement(IC.factory, { size: 16, style: { color: "#fff" } })} />
      <Field label="Nhãn"><input className={FIN} value={z.label} onChange={e => upd({ label: e.target.value })} /></Field>
      <Field label="Loại khu"><select className={FIN} value={z.kind} onChange={e => upd({ kind: e.target.value })}><option value="factory">Sản xuất</option><option value="goods">Kho hàng</option><option value="charging">Sạc</option><option value="restricted">Hạn chế</option></select></Field>
      <Field label="Màu"><div className="flex gap-[7px]">{colors.map(c => <button key={c} className={"swatch" + (z.accent === c ? " on" : "")} style={{ background: c }} onClick={() => upd({ accent: c })} />)}</div></Field>
      <div className="grid grid-cols-2 gap-[10px]"><Field label="Rộng"><input className={FIN} type="number" value={z.w} onChange={e => upd({ w: +e.target.value })} /></Field><Field label="Cao"><input className={FIN} type="number" value={z.h} onChange={e => upd({ h: +e.target.value })} /></Field></div>
    </div>
  );
}

export { Designer };
