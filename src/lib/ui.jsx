import React, { useState, useEffect, useRef, useMemo, useCallback, useLayoutEffect } from 'react';
import { SIM } from '../sim/engine.js';
/* ============================================================
   SHARED UI — hooks, status config, icons, atoms
   ============================================================ */


/* re-render on each sim notify */
function useSimTick() {
  const [, set] = useState(0);
  useEffect(() => {
    const fn = () => set(f => (f + 1) & 0xffff);
    SIM.listeners.add(fn);
    return () => SIM.listeners.delete(fn);
  }, []);
  return SIM.frame;
}

const STATUS = {
  RUNNING:  { vi: "ĐANG CHẠY", color: "var(--running)",  soft: "var(--running-soft)" },
  IDLE:     { vi: "CHỜ LỆNH",  color: "var(--idle)",     soft: "var(--idle-soft)" },
  CHARGING: { vi: "ĐANG SẠC",  color: "var(--charging)", soft: "var(--charging-soft)" },
  ERROR:    { vi: "LỖI",       color: "var(--error)",    soft: "var(--error-soft)" },
  DOCKING:  { vi: "VỀ DOCK",   color: "var(--docking)",  soft: "var(--docking-soft)" },
};
const statusOf = a => (a.isolated ? { vi: "CÔ LẬP", color: "#94a3b8", soft: "#eef0f4" }
  : a.waiting && a.status === "RUNNING" ? { vi: "CHỜ ĐƯỜNG", color: "var(--warn)", soft: "#fde6d3" }
  : STATUS[a.status]);

const TASK_STATUS = {
  QUEUED:    { vi: "Hàng đợi",  color: "#8696ad" },
  ASSIGNED:  { vi: "Đã giao",   color: "#2563eb" },
  RUNNING:   { vi: "Đang chạy", color: "#11a36b" },
  WAITING:   { vi: "Chờ",       color: "#f59e0b" },
  COMPLETED: { vi: "Hoàn tất",  color: "#11a36b" },
  FAILED:    { vi: "Thất bại",  color: "#e23d3d" },
};

const EVT_COLOR = { ok: "var(--running)", info: "var(--accent)", warn: "var(--warn)", err: "var(--error)" };

/* ---------- icons ---------- */
const Icon = ({ d, size = 16, sw = 1.7, fill = "none", style }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill={fill} stroke="currentColor"
       strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" style={style}>
    {d}
  </svg>
);
const IC = {
  agv: <Icon d={<><rect x="3" y="7" width="14" height="10" rx="2"/><path d="M17 10h2.5l1.5 3v4H17"/><circle cx="7" cy="19" r="1.6"/><circle cx="16" cy="19" r="1.6"/></>} />,
  grid: <Icon d={<><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></>} />,
  map: <Icon d={<><path d="M9 3 3 5v16l6-2 6 2 6-2V3l-6 2-6-2Z"/><path d="M9 3v16M15 5v16"/></>} />,
  bolt: <Icon d={<path d="M13 2 4 14h6l-1 8 9-12h-6l1-8Z"/>} fill="currentColor" sw={0}/>,
  battery: <Icon d={<><rect x="2" y="7" width="16" height="10" rx="2"/><path d="M20 10v4"/></>} />,
  station: <Icon d={<><rect x="4" y="9" width="16" height="11" rx="1.5"/><path d="M4 9 12 3l8 6M9 20v-5h6v5"/></>} />,
  factory: <Icon d={<><path d="M3 21V9l6 4V9l6 4V5l6 16H3Z"/></>} />,
  pickup: <Icon d={<><path d="M3 8 12 3l9 5-9 5-9-5Z"/><path d="M3 12l9 5 9-5M3 16l9 5 9-5"/></>} />,
  dropoff: <Icon d={<><path d="M21 16V8l-9-5-9 5v8l9 5 9-5Z"/><path d="M12 3v18"/></>} />,
  warn: <Icon d={<><path d="M12 3 2 20h20L12 3Z"/><path d="M12 10v4M12 17h.01"/></>} />,
  stop: <Icon d={<rect x="5" y="5" width="14" height="14" rx="2"/>} fill="currentColor" sw={0}/>,
  pause: <Icon d={<><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></>} fill="currentColor" sw={0}/>,
  play: <Icon d={<path d="M7 4v16l13-8L7 4Z"/>} fill="currentColor" sw={0}/>,
  reset: <Icon d={<><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></>} />,
  plus: <Icon d={<><path d="M12 5v14M5 12h14"/></>} />,
  link: <Icon d={<><path d="M9 15 15 9"/><path d="M11 6l1-1a4 4 0 0 1 6 6l-1 1M13 18l-1 1a4 4 0 0 1-6-6l1-1"/></>} />,
  wifi: <Icon d={<><path d="M5 12.5a10 10 0 0 1 14 0M8 16a5 5 0 0 1 8 0"/><circle cx="12" cy="19.5" r="1" fill="currentColor"/></>} />,
  chev: <Icon d={<path d="M9 6l6 6-6 6"/>} />,
  search: <Icon d={<><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></>} />,
  layers: <Icon d={<><path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3 13 9 5 9-5"/></>} />,
  route: <Icon d={<><circle cx="6" cy="19" r="2.4"/><circle cx="18" cy="5" r="2.4"/><path d="M8 19h6a4 4 0 0 0 4-4V8"/></>} />,
  dock: <Icon d={<><rect x="4" y="4" width="16" height="16" rx="2"/><path d="M9 9h6v6H9z"/></>} />,
  cog: <Icon d={<><circle cx="12" cy="12" r="3.2"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/></>} />,
  save: <Icon d={<><path d="M5 3h11l3 3v15H5V3Z"/><path d="M8 3v6h7M8 14h8v7H8z"/></>} />,
  trash: <Icon d={<><path d="M4 7h16M9 7V5h6v2M6 7l1 13h10l1-13"/></>} />,
  expand: <Icon d={<><path d="M9 3H3v6M21 9V3h-6M15 21h6v-6M3 15v6h6"/></>} />,
  flag: <Icon d={<><path d="M5 21V4M5 4h11l-2 4 2 4H5"/></>} />,
  clock: <Icon d={<><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>} />,
};

/* ---------- atoms ---------- */
function Battery({ v, w = 56 }) {
  const col = v < 18 ? "var(--error)" : v < 38 ? "var(--charging)" : "var(--running)";
  return (
    <div className="flex items-center gap-[7px]">
      <div className="bat" style={{ width: w }}><i style={{ width: v + "%", background: col }} /></div>
      <span className="mono tnum text-right text-[11px] font-semibold" style={{ color: col, minWidth: 30 }}>{v | 0}%</span>
    </div>
  );
}

function StatusPill({ a, sm }) {
  const s = statusOf(a);
  const live = a.status === "RUNNING" || a.status === "CHARGING";
  return (
    <span className="tag inline-flex items-center gap-[5px]" style={{ background: s.soft, color: s.color, fontSize: sm ? 9.5 : 10.5 }}>
      <span className={"dot" + (live ? " live" : "")} style={{ width: 6, height: 6, background: s.color, "--ring": s.color }} />
      {s.vi}
    </span>
  );
}

function fmtClock(ts) {
  const d = new Date(ts);
  return d.toLocaleTimeString("vi-VN", { hour12: false });
}
function ago(ts) {
  const s = Math.floor((Date.now() - ts) / 1000);
  if (s < 60) return s + "s";
  if (s < 3600) return Math.floor(s / 60) + "m";
  return Math.floor(s / 3600) + "h";
}

export {
  useSimTick, STATUS, statusOf, TASK_STATUS, EVT_COLOR, Icon, IC,
  Battery, StatusPill, fmtClock, ago,
};
