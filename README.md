# FallGuard Web — Hệ thống giám sát té ngã cho viện dưỡng lão

Hệ thống giám sát té ngã thời gian thực dành cho viện dưỡng lão, kết nối thiết bị đeo **ESP32-S3** (hoặc trình giả lập) qua giao thức **MQTT**, lưu trữ dữ liệu trên **MySQL**, và đẩy cảnh báo tức thời lên giao diện web **React** qua **Socket.IO** cùng thông báo đẩy **ntfy.sh**.

> **Mục lục**
> - [1. Kiến trúc tổng thể](#1-kiến-trúc-tổng-thể)
> - [2. Cài đặt và chạy trên máy cá nhân (Local)](#2-cài-đặt-và-chạy-trên-máy-cá-nhân-local)
> - [3. Các màn hình và tính năng trên Web](#3-các-màn-hình-và-tính-năng-trên-web)
> - [4. Cơ sở dữ liệu (MySQL)](#4-cơ-sở-dữ-liệu-mysql)
> - [5. Giao tiếp MQTT](#5-giao-tiếp-mqtt)
> - [6. Đặc tả REST API & Socket.IO](#6-đặc-tả-rest-api--socketio)
> - [7. Cấu trúc mã nguồn & Chi tiết các hàm](#7-cấu-trúc-mã-nguồn--chi-tiết-các-hàm)
> - [8. Bảo mật & Triển khai Cloud (Render + Vercel)](#8-bảo-mật--triển-khai-cloud-render--vercel)

---

## 1. Kiến trúc tổng thể

| Thành phần | Công nghệ chính | Vai trò |
|---|---|---|
| `BE/` | Node.js ≥ 20, Express 5, `mysql2`, `mqtt`, Socket.IO, JWT, `zod` | Nghe MQTT 24/7, lưu MySQL, cung cấp REST API, Socket.IO, ký/phát file OTA, đẩy thông báo `ntfy.sh` |
| `FE/` | React 19, Vite 8, Ant Design 6, Recharts, Axios, `socket.io-client` | Giao diện giám sát trực tiếp, cảnh báo, quản lý người đeo/thiết bị, thu thập dữ liệu 100 Hz, OTA |

```text
ESP32-S3 / sim-device ──(MQTT / MQTTS)──► HiveMQ Broker ◄──(MQTT / MQTTS)── Backend (Node.js) ──(SSL)──► MySQL
                                                                                  │   ▲
                                                         REST /api/* (Vercel)     │   │ Socket.IO (ws-token)
                                                                                  ▼   ▼
                                                                           Trình duyệt (React)
```

* Trình duyệt **không** kết nối thẳng MQTT. Backend nghe broker độc lập và ghi MySQL liên tục, nên cảnh báo vẫn được lưu và gửi thông báo điện thoại ngay cả khi không ai mở web.
* Mọi lệnh điều khiển từ web (tắt còi, kêu thử, khởi động lại, cấu hình FSM, thu thập dữ liệu, OTA) đi qua REST API → Backend phát xuống thiết bị qua topic `cmd`.

---

## 2. Cài đặt và chạy trên máy cá nhân (Local)

Yêu cầu: **Node.js ≥ 20**, **MySQL Server 8** (+ MySQL Workbench nếu muốn xem dữ liệu trực quan).

### 2.1 Cài đặt lần đầu

```powershell
cd Web/BE
npm install
copy .env.example .env        # Điền thông số DB, JWT_SECRET, PUBLIC_URL...
npm run db:init               # Tạo CSDL fallguard, các bảng và tài khoản mẫu
cd ../FE
npm install
```

Các biến quan trọng trong `Web/BE/.env` (xem đầy đủ trong [BE/.env.example](BE/.env.example)):

| Biến | Ý nghĩa |
|---|---|
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | Thông tin kết nối MySQL (`DB_SSL=true` nếu dùng Cloud MySQL) |
| `PUBLIC_URL` | `http://<IP LAN của máy tính>:4000` (hoặc `https://...` trên Render) để thiết bị tải firmware OTA |
| `JWT_SECRET` | Chuỗi bí mật ngẫu nhiên ≥ 16 ký tự để ký JWT đăng nhập |
| `MQTT_URL` | `mqtt://broker.hivemq.com:1883` (demo) hoặc `mqtts://<cluster>.hivemq.cloud:8883` |
| `MQTT_USERNAME`, `MQTT_PASSWORD` | Tài khoản MQTT (để trống nếu dùng broker công cộng không mật khẩu) |
| `MQTT_CLIENT_ID` | Mã client riêng của backend trên broker (không đặt trùng giữa máy local và server) |
| `MQTT_TOPIC_ROOT` | Gốc topic, mặc định `fallguard` (phải khớp với firmware) |
| `NTFY_TOPIC` | Tên chủ đề nhận thông báo đẩy trên app `ntfy.sh` (tùy chọn) |

> Cũng có thể tạo CSDL bằng MySQL Workbench: chạy [BE/db/schema.sql](BE/db/schema.sql) rồi [BE/db/seed.sql](BE/db/seed.sql). Chạy lại `npm run db:init` khi nâng cấp bảng sẽ tự động bổ sung/dọn cột cũ mà **không làm mất dữ liệu**.

### 2.2 Khởi chạy

Mở 2 terminal:

```powershell
cd Web/BE && npm run dev      # Backend: http://localhost:4000
cd Web/FE && npm run dev      # Frontend: http://localhost:5173 (proxy /api, /fw, /socket.io sang :4000)
```

* Mở `http://localhost:5173`, đăng nhập mặc định: **`admin` / `admin123`** *(đổi mật khẩu ngay ở menu tài khoản góc trên bên phải)*.
* Hoặc chạy gọn 1 cổng (không cần Vite dev server): chạy `cd Web/FE && npm run build`, sau đó chỉ chạy `BE` và truy cập `http://localhost:4000`.
* **Windows Firewall**: nếu cho ESP32 tải OTA từ máy tính trong mạng LAN, cần cho phép Node.js nhận kết nối **Private** ở cổng `4000`.

### 2.3 Chạy thiết bị giả lập (khi không có phần cứng)

```powershell
cd Web/BE
npm run sim                   # Chạy thiết bị giả lập "sim-01"
npm run sim -- sim-02         # Chạy thêm thiết bị khác
```

Phím điều khiển trong terminal giả lập:
* `f`: giả lập ngã (FSM xác nhận rồi báo động sau `confirm_ms`, mặc định 4 s; đặt `0` để báo ngay)
* `s`: bấm nút SOS
* `c`: nghi ngờ ngã rồi đứng dậy đi lại (FSM tự hủy, không báo động)
* `w` / `i` / `r`: chuyển hoạt động Đi bộ (`Walk`) / Đứng yên (`Idle`) / Chạy (`Run`)
* `b`: bấm nút tắt còi trên thiết bị
* `x`: ngắt kết nối đột ngột (broker tự phát LWT `offline`)
* `q`: thoát sạch (gửi `{"online": false}`)

Trình giả lập cũng tự động trả lời lệnh **thu thập dữ liệu 100 Hz** (sinh sóng giả lập 6 trục gửi lên topic `raw`).

---

## 3. Các màn hình và tính năng trên Web

Menu điều hướng: **Giám sát · Cảnh báo · Người đeo · Thiết bị · Quản trị** (*Người dùng*, *Firmware* chỉ dành cho `admin`).

| Màn hình | Chức năng chính | Phân quyền |
|---|---|---|
| **Tổng quan** (`/`) | Ô thống kê nhanh (cảnh báo chưa xử lý, người đang đeo, thiết bị trực tuyến); tìm kiếm & lọc; lưới thẻ từng người đeo hiển thị hoạt động, độ tin cậy, dải xác suất 5 lớp, tiến trình FSM, trạng thái còi/sóng. Thẻ có cảnh báo xếp đầu và nhấp nháy đỏ | Mọi nhân viên |
| **Cửa sổ cảnh báo** | Tự bật khi có Ngã / SOS: tên người đeo, độ tin cậy AI, đồng hồ đếm thời gian trôi qua; phát âm thanh WebAudio + thông báo hệ điều hành. Nút **Tắt còi** (chỉ tắt còi) và **Đã xử lý** (đánh dấu xong + tự tắt còi trên thiết bị). Chưa xử lý sau 60 s sẽ nhắc lại | Mọi nhân viên |
| **Cảnh báo** (`/alerts`) | Thống kê toàn bảng (chưa xử lý, ngã, SOS); lọc theo loại, ngày, người đeo, trạng thái; bảng tổng hợp theo người đeo trong 30 ngày gần nhất | Mọi nhân viên |
| **Người đeo** (`/wearers`) | Danh sách người đeo, thiết bị đang gắn, hoạt động hiện tại, số cảnh báo; thêm / sửa / xóa | Mọi nhân viên |
| **Chi tiết người đeo** (`/wearers/:id`) | Tab **Trực tiếp** · **Lịch sử hoạt động** · **Cảnh báo**. Dữ liệu lưu theo `wearer_id` lúc xảy ra nên đổi thiết bị vẫn giữ nguyên lịch sử | Mọi nhân viên |
| **Thiết bị** (`/devices`) | Danh sách thiết bị, trạng thái kết nối, gán nhanh người đeo trong bảng, firmware, sóng | Thêm/xóa: `admin` |
| **Chi tiết thiết bị** (`/devices/:id`) | Tab **Trực tiếp** (xác suất 5 lớp + cảm biến 6 trục) · **Lịch sử hoạt động** · **Thông số** (firmware, mạng, IP, RSSI, uptime, độ trễ suy luận, điều khiển còi/reboot/FSM `0–30 s`/OTA) · **Thu thập dữ liệu** · **Cảnh báo** | Reboot / FSM / OTA: `admin` |
| **Người dùng** (`/users`) | Thêm tài khoản, đổi vai trò (`admin` / `staff`), đặt lại mật khẩu, xóa | `admin` |
| **Firmware** (`/firmware`) | Upload file `.bin` (tự đọc phiên bản ESP-IDF và SHA-256), xem danh sách, xóa | `admin` |

* **Lịch sử hoạt động**: Thanh ngang tô màu theo hoạt động chính (**Đi bộ / Chạy / Idle**), đánh dấu `▼` đỏ tại mốc cảnh báo. Hỗ trợ kéo chuột chọn khung giờ bất kỳ; khung ≤ 6 giờ hiển thị chi tiết từng phút, bên dưới là bảng sự kiện (`online`, `offline`, `boot`, `siren_off`).
* **Thu thập dữ liệu 100 Hz**: Gõ nhãn → **Bắt đầu ghi** → xem biểu đồ trực tiếp 50 Hz → **Kết thúc** → xem biểu đồ gia tốc `a` (`g`) và con quay `g` (`°/s`) có thanh trượt phóng to và nút tải file CSV (tự dừng sau 10 phút hoặc khi thiết bị mất kết nối).
* **Âm báo**: Trình duyệt mở khóa WebAudio ngay ở cú bấm đầu tiên (ví dụ nút Đăng nhập); cho phép quyền *Notification* để nhận thông báo hệ điều hành khi chuyển sang tab khác.

---

## 4. Cơ sở dữ liệu (MySQL)

Schema `fallguard` gồm **7 bảng** (chi tiết tại [BE/db/schema.sql](BE/db/schema.sql)):

| Bảng | Các cột chính | Mô tả |
|---|---|---|
| `users` | `id`, `username`, `password_hash`, `role` (`admin` / `staff`) | Tài khoản nhân viên đăng nhập web (mật khẩu băm `bcrypt`) |
| `wearers` | `id`, `full_name` | Danh sách người cao tuổi đeo thiết bị |
| `devices` | `device_id` (PK), `firmware_version`, `current_wearer_id` (UNIQUE → `wearers`), `is_active`, `battery_pct`, `last_online` | Thiết bị ESP32-S3; tự thêm khi gửi tin lần đầu; mỗi người tối đa 1 thiết bị |
| `alerts` | `id`, `device_id`, `wearer_id`, `alert_type` (`fall` / `sos`), `confidence`, `is_resolved`, `created_at` | Lịch sử cảnh báo ngã / SOS; `confidence` là P(Fall) cao nhất trong pha xác nhận |
| `device_events` | `id`, `device_id`, `wearer_id`, `event_type` (`online`, `offline`, `boot`, `siren_off`, `ota_ok`, `ota_fail`), `description`, `created_at` | Nhật ký sự kiện thiết bị |
| `telemetry_minutes` | `id`, `device_id`, `wearer_id`, `minute`, `walk_s`, `run_s`, `idle_s` | Gom từ gói telemetry 0,5 s thành 1 dòng/phút/thiết bị; tự xóa dòng cũ hơn 90 ngày |
| `recordings` | `id`, `device_id`, `wearer_id`, `label`, `started_at`, `ended_at`, `sample_count` | Phiên thu thập 100 Hz; dữ liệu gốc lưu tại `BE/data/recordings/rec-<id>.csv` |

> `wearer_id` trong `alerts`, `device_events`, `telemetry_minutes`, `recordings` ghi lại người đeo **tại thời điểm xảy ra**, đảm bảo đổi thiết bị không làm sai lịch sử.

---

## 5. Giao tiếp MQTT

Backend đăng ký lắng nghe `fallguard/+/+` với phiên bền (`clean: false`, `MQTT_CLIENT_ID` cố định) để broker giữ lại tin QoS 1 (`alert`, `event`) khi backend tạm ngừng.

| Topic (`fallguard/<device_id>/...`) | Chiều | QoS / Retain | Nội dung & Ghi chú |
|---|---|---|---|
| `status` | Thiết bị → Server | 1 / retain + LWT `{"online":false}` | `online`, `net`, `op`, `ip`, `rssi`, `fw`, `uptime_s`, `heap`, `ai_ok`, `arena` (gửi lại mỗi 60 s) |
| `telemetry` | Thiết bị → Server | 0 / không (mỗi 0,5 s) | `label`, `p` (5 xác suất), `tilt`, `posture`, `acc`, `gyr`, `acc_raw`, `fsm`, `seen`, `siren`, `confirm_ms`, `t_ms`... |
| `alert` | Thiết bị → Server | 1 / không | `{"n","type":"fall"\|"sos","conf","tilt","epoch","up_ms","age_ms"}`. `created_at = rx - age_ms` |
| `event` | Thiết bị → Server | 1 / không | `{"type":"boot"\|"siren_off"\|"ota_ok"\|"ota_fail",...,"age_ms"}` |
| `cmd` | Server → Thiết bị | 1 / không | `siren_off`, `siren_test`, `reboot`, `ota`, `collect_start`, `collect_stop`, `fsm_set` |
| `raw` | Thiết bị → Server | 0 / không *(chỉ lúc ghi)* | `{"id","i0","d":[...]}` (25 mẫu int16/tin, 4 tin/s; `4096 LSB/g`, `65.5 LSB/(°/s)`). Kết thúc: `{"id","end":1,"samples","lost"}` |

* Khử trùng lặp tin `alert` QoS 1 theo khóa `device_id + n + up_ms` trong cửa sổ 10 phút.
* Quá `OFFLINE_AFTER_SEC` (mặc định 90 s) không nhận tin nào → backend tự đánh dấu thiết bị mất kết nối (dự phòng khi LWT không tới).
* Kiểm tra nhanh bằng CLI: `mosquitto_sub -h broker.hivemq.com -t "fallguard/#" -v`.

---

## 6. Đặc tả REST API & Socket.IO

Mọi API `/api/*` (ngoại trừ `/api/health`, `/api/auth/login`, `/api/auth/logout`) yêu cầu cookie đăng nhập `fg_token` hợp lệ (`requireAuth`).

### 6.1 Hệ thống & Firmware tĩnh
| Method & Endpoint | Quyền | Mô tả |
|---|---|---|
| `GET /api/health` | Công khai | Trả `{ ok: true, mqtt: boolean }` kiểm tra server & kết nối MQTT |
| `GET /fw/:file` | Ký URL *(khi bật)* | Thiết bị tải file `.bin` OTA; kiểm tra chữ ký `exp` & `sig` (HMAC-SHA256) khi `OTA_REQUIRE_SIGNATURE=true` |

### 6.2 Xác thực (`/api/auth`)
| Method & Endpoint | Quyền | Mô tả |
|---|---|---|
| `POST /api/auth/login` | Công khai | Đăng nhập (`{ username, password }`), chống dò mật khẩu tối đa 10 lần sai/15 phút theo IP, set cookie JWT `fg_token` |
| `POST /api/auth/logout` | Công khai | Xóa cookie `fg_token` |
| `GET /api/auth/me` | Đã đăng nhập | Lấy thông tin tài khoản hiện tại (`id`, `username`, `role`) |
| `GET /api/auth/ws-token` | Đã đăng nhập | Cấp token JWT ngắn hạn (5 phút) để Frontend kết nối Socket.IO chéo domain |
| `POST /api/auth/change-password` | Đã đăng nhập | Đổi mật khẩu (`{ old_password, new_password }`) |

### 6.3 Người dùng (`/api/users`)
| Method & Endpoint | Quyền | Mô tả |
|---|---|---|
| `GET /api/users` | `admin` | Danh sách tài khoản |
| `POST /api/users` | `admin` | Tạo tài khoản (`username`, `password`, `role`) |
| `PATCH /api/users/:id` | `admin` | Đổi `role` hoặc đặt lại `password` (không tự hạ quyền chính mình) |
| `DELETE /api/users/:id` | `admin` | Xóa tài khoản (không xóa tài khoản đang đăng nhập) |

### 6.4 Người đeo (`/api/wearers`)
| Method & Endpoint | Quyền | Mô tả |
|---|---|---|
| `GET /api/wearers` | `staff` / `admin` | Danh sách người đeo kèm thiết bị đang gắn và số cảnh báo |
| `GET /api/wearers/:id` | `staff` / `admin` | Chi tiết 1 người đeo |
| `GET /api/wearers/:id/activity?date=YYYY-MM-DD` | `staff` / `admin` | Lịch sử hoạt động 1 ngày (`minutes`, `segments`, `events`, `alerts`) |
| `POST /api/wearers` | `staff` / `admin` | Thêm người đeo (`{ full_name }`) |
| `PATCH /api/wearers/:id` | `staff` / `admin` | Cập nhật tên người đeo |
| `DELETE /api/wearers/:id` | `staff` / `admin` | Xóa người đeo (thiết bị tự gỡ gán, lịch sử cũ giữ nguyên) |

### 6.5 Thiết bị (`/api/devices`)
| Method & Endpoint | Quyền | Mô tả |
|---|---|---|
| `GET /api/devices` | `staff` / `admin` | Danh sách thiết bị ghép kèm dữ liệu live trong RAM |
| `GET /api/devices/:id` | `staff` / `admin` | Chi tiết 1 thiết bị |
| `POST /api/devices` | `admin` | Thêm thủ công `device_id` |
| `PATCH /api/devices/:id` | `staff` / `admin` | Gán / đổi / gỡ `current_wearer_id` (transaction đảm bảo 1 người tối đa 1 thiết bị) |
| `DELETE /api/devices/:id` | `admin` | Xóa thiết bị khỏi DB và RAM |
| `POST /api/devices/:id/cmd` | `reboot`: `admin`; còn lại: `staff` | Gửi lệnh `{ op: "siren_off" \| "siren_test" \| "reboot" }` |
| `POST /api/devices/:id/fsm` | `admin` | Đặt `{ confirm_ms }` (0–30.000 ms, bội số 500) |
| `POST /api/devices/:id/ota` | `admin` | Gửi lệnh OTA cho `{ file }` (tạo URL có ký HMAC nếu bật) |
| `GET /api/devices/:id/activity?date=YYYY-MM-DD` | `staff` / `admin` | Lịch sử hoạt động 1 ngày theo thiết bị |
| `POST /api/devices/:id/recordings` | `staff` / `admin` | Bắt đầu phiên thu thập 100 Hz (`{ label }`) |

### 6.6 Cảnh báo (`/api/alerts`)
| Method & Endpoint | Quyền | Mô tả |
|---|---|---|
| `GET /api/alerts` | `staff` / `admin` | Lọc & phân trang (`from`, `to`, `wearer_id`, `device_id`, `type`, `resolved`, `page`, `pageSize`) |
| `GET /api/alerts/summary` | `staff` / `admin` | Tổng số liệu (`total`, `fall`, `sos`, `open`, `today`) và thống kê 30 ngày theo người đeo |
| `GET /api/alerts/active` | `staff` / `admin` | Danh sách cảnh báo chưa xử lý |
| `POST /api/alerts/:id/resolve` | `staff` / `admin` | Đánh dấu đã xử lý và gửi lệnh `siren_off` xuống thiết bị |
| `POST /api/alerts/:id/siren-off` | `staff` / `admin` | Chỉ gửi lệnh tắt còi cho cảnh báo đó |
| `POST /api/alerts/test-notify` | `admin` | Gửi thông báo thử (`ntfy`/log); truyền `{ full: true }` để tạo luôn cảnh báo thử lên DB & Popup Web |

### 6.7 Thu thập dữ liệu (`/api/recordings`) & Firmware (`/api/firmware`)
| Method & Endpoint | Quyền | Mô tả |
|---|---|---|
| `GET /api/recordings?device_id=&wearer_id=` | `staff` / `admin` | 100 phiên gần nhất + phiên đang ghi (`active`) |
| `POST /api/recordings/:id/stop` | `staff` / `admin` | Kết thúc phiên ghi hiện tại |
| `GET /api/recordings/:id/data` | `staff` / `admin` | Dữ liệu vẽ biểu đồ (rút gọn giữ đỉnh min/max khi > 12.000 mẫu) |
| `GET /api/recordings/:id/csv` | `staff` / `admin` | Tải file `.csv` của phiên ghi |
| `DELETE /api/recordings/:id` | `admin` | Xóa phiên ghi và file `.csv` |
| `GET /api/firmware` | `admin` | Danh sách firmware `.bin` |
| `POST /api/firmware` | `admin` | Upload firmware `.bin` (≤ 1,875 MB) |
| `DELETE /api/firmware/:file` | `admin` | Xóa file firmware |

### 6.8 Sự kiện Socket.IO (Server → Client)
* `snapshot`: danh sách trạng thái live của mọi thiết bị ngay khi client vừa kết nối.
* `telemetry`: gói cảm biến & suy luận AI mới nhất mỗi 0,5 s.
* `device:update`: cập nhật online/offline/status của thiết bị.
* `alert:new` / `alert:update` / `alert:remind`: cảnh báo mới / cập nhật trạng thái xử lý / nhắc lại sau 60 s.
* `event:new`: sự kiện thiết bị mới phát sinh.
* `raw` / `recording:update`: dữ liệu sóng 50 Hz trực tiếp và trạng thái phiên thu thập.

---

## 7. Cấu trúc mã nguồn & Chi tiết các hàm

### 7.1 Backend (`BE/`)

```text
BE/
├── db/
│   ├── schema.sql               # Định nghĩa CSDL & 7 bảng MySQL
│   └── seed.sql                 # Tài khoản admin mẫu & người đeo mẫu
├── scripts/
│   ├── db-init.js               # Khởi tạo / cập nhật schema an toàn
│   └── sim-device.js            # Trình giả lập thiết bị ESP32-S3 qua MQTT
└── src/
    ├── config.js                # Đọc biến môi trường (DB SSL, MQTT TLS, JWT, OTA, ntfy)
    ├── server.js                # Khởi tạo Express, security headers, CORS, /fw, Socket.IO, timers
    ├── realtime.js              # initRealtime(), emit() cho Socket.IO
    ├── db/pool.js               # pool & query() dùng mysql2/promise
    ├── middleware/auth.js       # JWT cookie & ws-token
    ├── mqtt/
    │   ├── client.js            # Kết nối MQTT bền & publishJson()
    │   ├── ingest.js            # Nhận/định tuyến tin MQTT & watchdog offline
    │   └── commands.js          # sendCommand() gửi lệnh xuống thiết bị
    ├── notify/
    │   ├── index.js             # notify() điều phối các kênh thông báo
    │   └── ntfy.js              # ntfyChannel.send() đẩy thông báo qua ntfy.sh
    ├── routes/                  # auth, users, wearers, devices, alerts, recordings, firmware, util
    └── services/                # liveStore, deviceService, alertService, telemetryAgg, historyService, recorder, firmwareStore
```

**Tóm tắt các hàm cốt lõi ở Backend:**
* **Xác thực & Tiện ích**: `signToken()`, `verifyToken()`, `signWsToken()`, `verifyWsToken()`, `setTokenCookie()`, `clearTokenCookie()`, `requireAuth()`, `requireRole()` (`middleware/auth.js`); `parseBody()`, `pageOf()`, `idParam` (`routes/util.js`).
* **MQTT**: `connectMqtt()`, `publishJson()`, `topicOf()`, `mqttConnected()` (`mqtt/client.js`); `handleMessage()`, `onStatus()`, `onTelemetry()`, `onEvent()`, `startOfflineWatchdog()` (`mqtt/ingest.js`); `sendCommand()` (`mqtt/commands.js`).
* **RAM & Thiết bị**: `getLive()`, `liveView()`, `allLiveViews()`, `forgetLive()` (`services/liveStore.js`); `loadDevicesIntoLive()`, `ensureDevice()`, `currentWearerId()`, `deviceTime()`, `addEvent()`, `markOnline()`, `markOffline()`, `touchDevice()`, `getAlert()` (`services/deviceService.js`).
* **Cảnh báo & Thông báo**: `createAlertFromDevice()`, `resolveAlert()`, `sirenOffOnResolve()`, `deviceAlertNumber()`, `startReminders()` (`services/alertService.js`); `notify()` (`notify/index.js`), `ntfyChannel.send()` (`notify/ntfy.js`).
* **Lịch sử & Thu thập dữ liệu**: `addTelemetry()`, `accumulate()`, `flush()`, `startTelemetryAggregator()`, `flushAll()` (`services/telemetryAgg.js`); `activityDay()` (`services/historyService.js`); `startRecording()`, `stopRecording()`, `finalize()`, `onDeviceOffline()`, `onRaw()`, `readRecordingData()`, `closeStaleRecordings()` (`services/recorder.js`).
* **Firmware OTA**: `readAppVersion()`, `readImageDigest()`, `saveFirmware()`, `listFirmware()`, `findFirmware()`, `deleteFirmware()`, `verifyFirmwareSignature()`, `firmwareUrl()` (`services/firmwareStore.js`).

### 7.2 Frontend (`FE/src/`)

```text
FE/
├── vercel.json                  # Rewrite /api/* sang Render + SPA fallback
├── vite.config.js               # Proxy /api, /fw, /socket.io khi dev local
└── src/
    ├── main.jsx                 # Khởi tạo React, Ant Design theme tiếng Việt, unlockAudio
    ├── App.jsx                  # AuthProvider, Guarded, RealtimeProvider, Routes
    ├── api.js                   # Axios instance (api) & errMsg()
    ├── auth.jsx                 # AuthProvider & useAuth()
    ├── realtime.jsx             # RealtimeProvider & useRealtime()
    ├── sound.js                 # unlockAudio(), startAlarmSound(), stopAlarmSound(), systemNotify()
    ├── constants.js             # CLASSES, ALERT_TYPE, EVENT_TYPE, classOf(), fmtTime(), fmtDuration()
    ├── components/              # AppLayout, AlertModal, ActivityTimeline, Collector, DeviceMetrics, ImuPanel, live, ui
    └── pages/                   # Login, Monitor, Alerts, Wearers, WearerDetail, Devices, DeviceDetail, Users, Firmware
```

**Tóm tắt các hàm, Hook & Component dùng chung ở Frontend:**
* `useAuth()` (`auth.jsx`), `useRealtime()` (`realtime.jsx` — cung cấp `devices`, `activeAlerts`, `connected`, `subscribe()`).
* [components/live.jsx](FE/src/components/live.jsx): `useNow()`, `isStale()`, `ago()`, `confidenceOf()`, `DeviceState`, `ActivityPill`, `ProbStrip`, `FsmProgress`, `ProbBars`, `LivePanel`.
* [components/ui.jsx](FE/src/components/ui.jsx): `WearerAvatar`, `PageHeader`, `DetailHeader`, `Panel`, `StatTile`, `OnlineBadge`, `SignalBars`, `Battery`.

---

## 8. Bảo mật & Triển khai Cloud (Render + Vercel)

* **Đã tích hợp trong Backend/Frontend**:
  * Bắt buộc `JWT_SECRET` dài ≥ 16 ký tự và không dùng chuỗi mặc định khi `NODE_ENV=production`.
  * Cookie JWT bật `httpOnly`, `sameSite: 'lax'`, tự động bật `secure: true` khi `PUBLIC_URL` là `https://...`, kèm `trust proxy = 1`.
  * Chống dò mật khẩu đăng nhập (rate limit 10 lần sai/15 phút theo IP), tắt `x-powered-by`, gắn security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`).
  * Hỗ trợ Cloud MySQL SSL (`DB_SSL=true`, `DB_SSL_REJECT_UNAUTHORIZED`, `DB_CA_PEM`).
  * Hỗ trợ MQTT có TLS + tài khoản (`MQTT_URL=mqtts://...`, `MQTT_USERNAME`, `MQTT_PASSWORD`) cho HiveMQ Cloud.
  * Ký URL tải OTA `/fw/<file>?exp=...&sig=...` có thời hạn (`OTA_REQUIRE_SIGNATURE=true`).
  * Hỗ trợ triển khai tách Frontend (Vercel) và Backend (Render): [FE/vercel.json](FE/vercel.json) proxy `/api/*` giữ cookie cùng nguồn; Socket.IO nối thẳng tới `VITE_SOCKET_URL` và xác thực qua `/api/auth/ws-token` + `CORS_ORIGIN`.
* **Lưu ý khi vận hành & nâng cấp phần cứng sau**:
  * Khi dùng Render Free: tạo lịch ping `GET https://<render-app>.onrender.com/api/health` mỗi 5–10 phút để backend không bị ngủ sau 15 phút (giữ kết nối MQTT 24/7); lưu ý ổ đĩa tạm của Render sẽ xóa file trong `BE/data/` mỗi lần redeploy.
  * Khi cập nhật firmware ESP32-S3: chuyển broker sang HiveMQ Cloud (`mqtts://:8883` + Root CA + tài khoản riêng phân quyền ACL từng thiết bị) và bật HTTPS cho phần tải OTA.
  * Chỗ mở rộng gửi SMS / gọi điện 4G (khi gắn module 4G): thêm kênh mới vào `BE/src/notify/`.
