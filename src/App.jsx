import React, { useState, useEffect } from 'react';
import { SIM } from './sim/engine.js';
import { useSimTick, IC } from './lib/ui.jsx';
import { Dashboard } from './components/Dashboard.jsx';
import { Designer } from './components/Designer.jsx';
/* ============================================================
   APP SHELL — top bar, navigation, screen switching
   ============================================================ */
function TopBar({ screen, setScreen }) {
  useSimTick();
  const [clock, setClock] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setClock(Date.now()), 1000); return () => clearInterval(t); }, []);
  const online = SIM.agvs.filter(a => a.connected && !a.isolated).length;
  const speeds = [0.5, 1, 2, 4];
  return (
    <header
      className="flex h-[60px] shrink-0 items-center gap-[22px] border-b border-line px-[18px] z-30"
      style={{ background: 'linear-gradient(180deg,#ffffff,#f7f9fc)', boxShadow: '0 1px 0 rgba(16,32,64,.03), 0 6px 18px rgba(16,32,64,.04)' }}
    >
      <div className="flex min-w-[240px] items-center gap-3">
        <span
          className="grid h-10 w-10 shrink-0 place-items-center rounded-[11px]"
          style={{ background: 'linear-gradient(150deg,#2563eb,#1d4ed8)', boxShadow: '0 4px 12px var(--accent-glow), inset 0 1px 0 rgba(255,255,255,.3)' }}
        >
          <svg width="26" height="26" viewBox="0 0 24 24"><rect x="3" y="6" width="13" height="12" rx="2.5" fill="#fff" /><path d="M16 9h3l2 3v6h-5" fill="none" stroke="#fff" strokeWidth="2" strokeLinejoin="round" /><circle cx="8" cy="20" r="1.8" fill="#fff" /><circle cx="17" cy="20" r="1.8" fill="#fff" /><circle cx="9.5" cy="12" r="2" fill="#2563eb" /></svg>
        </span>
        <div className="flex flex-col leading-tight">
          <b className="text-[15px] font-bold tracking-[.02em]">AGV ORCHESTRATOR</b>
          <span className="text-[11px] font-medium text-ink-faint">Hệ thống điều phối đoàn xe · Smart Factory</span>
        </div>
      </div>

      <nav className="seg mx-auto">
        <button className={screen === "dash" ? "on" : ""} onClick={() => setScreen("dash")}>{React.cloneElement(IC.map, { size: 16 })} Bảng điều khiển</button>
        <button className={screen === "design" ? "on" : ""} onClick={() => setScreen("design")}>{React.cloneElement(IC.grid, { size: 16 })} Thiết kế sơ đồ</button>
      </nav>

      <div className="flex items-center gap-4">
        <div className="flex flex-col items-end gap-[3px]">
          <span className="eyebrow">TỐC ĐỘ MÔ PHỎNG</span>
          <div className="seg">
            {speeds.map(s => <button key={s} className={SIM.speedScale === s ? "on" : ""} onClick={() => SIM.api.setSpeedScale(s)}>{s}×</button>)}
          </div>
        </div>
        <button className="btn ghost text-ink-soft" style={{ padding: 9 }} title={SIM.paused ? "Chạy" : "Tạm dừng"} onClick={() => SIM.api.togglePause()}>
          {SIM.paused ? IC.play : IC.pause}
        </button>
        <div className="flex items-center gap-[9px] rounded-[10px] border border-line bg-surface-2 py-[6px] pl-[11px] pr-[13px]">
          <span className="dot live" style={{ background: SIM.ws.connected ? "var(--running)" : "var(--error)", "--ring": "var(--running)" }} />
          <div className="flex flex-col leading-[1.1]">
            <b className="mono text-[13px]">{online}/{SIM.agvs.length}</b>
            <span className="text-[9px] font-semibold tracking-[.12em] text-ink-faint">ONLINE</span>
          </div>
        </div>
        <div className="mono min-w-[78px] text-right text-[14px] font-semibold text-ink-soft">{new Date(clock).toLocaleTimeString("vi-VN", { hour12: false })}</div>
      </div>
    </header>
  );
}

function App() {
  const [screen, setScreen] = useState("dash");
  return (
    <div className="flex h-full flex-col">
      <TopBar screen={screen} setScreen={setScreen} />
      <div className="min-h-0 flex-1">
        {screen === "dash" ? <Dashboard /> : <Designer />}
      </div>
    </div>
  );
}

export default App;
