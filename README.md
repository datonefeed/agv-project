# AGV Orchestrator

Hệ thống điều phối đoàn xe AGV cho smart factory — **Fleet Dashboard** (giám sát realtime) + **Topology Designer** (thiết kế sơ đồ kéo-thả). Giao diện HMI sáng, hiện đại theo phong cách trung tâm điều khiển.

Dự án **React 18 + Vite + Tailwind CSS**, không phụ thuộc backend — toàn bộ dữ liệu chạy bằng một **engine mô phỏng realtime** (định tuyến Dijkstra, đặt trước cạnh chống va chạm, mô hình pin/sạc, điều phối nhiệm vụ, cảnh báo & reconnect giả lập).

## Chạy dự án

```bash
npm install
npm run dev      # mở http://localhost:5173
```

```bash
npm run build    # build production vào dist/
npm run preview  # xem thử bản build
```

> Yêu cầu Node.js 18+.

## Cấu trúc

```
src/
├── main.jsx                 # entry — mount React, import CSS
├── App.jsx                  # app shell + TopBar + chuyển màn hình
├── index.css                # @tailwind + design tokens (CSS vars) + atom classes (@apply)
├── data/
│   └── graph.js             # FACTORY — node / edge / zone / dock của sơ đồ
├── sim/
│   └── engine.js            # SIM — engine mô phỏng realtime + API điều khiển
├── lib/
│   └── ui.jsx               # useSimTick, cấu hình trạng thái, icon, atoms
└── components/
    ├── FactoryMap.jsx       # bản đồ SVG: zoom/pan, traffic, AGV, minimap
    ├── Dashboard.jsx        # sidebar đoàn xe, KPI, dispatch, telemetry
    └── Designer.jsx         # trình thiết kế topology kéo-thả + cấu hình

tailwind.config.js           # theme: màu (→ CSS vars), font, radius, shadow, keyframes
postcss.config.js            # tailwindcss + autoprefixer
```

## Tailwind CSS

- **Design tokens** là CSS custom properties trong `:root` (`src/index.css`). Engine mô phỏng phát ra chuỗi màu `var(--…)` cho inline style + SVG, nên token sống ở đây; `tailwind.config.js` ánh xạ tên màu utility (`bg-surface`, `text-ink-faint`, `border-line`, `text-accent`…) vào chính các biến này.
- **Markup/layout** dùng utility classes trực tiếp trong JSX (`flex gap-3 rounded-lg`…).
- **Atom dùng lại nhiều lần / có pseudo-element / bật-tắt theo state** (`.btn`, `.seg`, `.chip`, `.tag`, `.panel`, `.dot`, `.eyebrow`, `.ptoggle`, `.swatch`) được gom trong `@layer components` bằng `@apply` — đúng pattern Tailwind khuyến nghị. Đổi màu chủ đạo chỉ cần sửa `--accent` trong `:root`.

## Engine mô phỏng (`src/sim/engine.js`)

`SIM` là singleton khởi động ngay khi import. UI re-render qua hook `useSimTick()` (đăng ký vào `SIM.listeners`). Điều khiển qua `SIM.api`:

| Hàm | Mô tả |
|-----|-------|
| `select(id)` | Chọn AGV |
| `emergencyStopAll()` / `clearStop()` | Dừng khẩn cấp / giải trừ |
| `pauseFleet()` / `resumeFleet()` | Tạm dừng / tiếp tục đoàn xe |
| `resetAlarms()` | Reset cảnh báo |
| `isolate(id)` | Cô lập / đưa lại vận hành 1 AGV |
| `callAGV(id, nodeId)` | Gọi AGV tới 1 node |
| `addTask()` / `cancelTask(id)` / `retryTask(id)` | Quản lý nhiệm vụ |
| `setSpeedScale(v)` | Tốc độ mô phỏng 0.5×–4× |
| `togglePause()` | Tạm dừng toàn bộ vòng lặp |

## Topology Designer

Sơ đồ vẽ ở Designer được **tự lưu vào `localStorage`** (`agv-topology-v1`) và có thể **Export / Import / tải JSON**. Đây là điểm tích hợp để nối với topology thật của hệ thống AGV.

## Tích hợp dữ liệu thật

Thay thế logic giả lập trong `engine.js` bằng nguồn realtime của bạn (WebSocket / MQTT / REST): cập nhật `SIM.agvs`, `SIM.tasks`, `SIM.events`, `SIM.edgeOcc`… rồi gọi `SIM.listeners.forEach(fn => fn())` để UI cập nhật. Toàn bộ component đã đọc trực tiếp từ `SIM` nên không cần đổi giao diện.
