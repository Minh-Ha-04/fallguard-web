# Web: hệ thống giám sát té ngã cho viện dưỡng lão

Gồm 2 phần:

| Thư mục | Nội dung |
|---|---|
| `BE/` | Backend **Node.js + Express**: nghe MQTT (HiveMQ), lưu **MySQL**, REST API, Socket.IO (đẩy thời gian thực), file OTA |
| `FE/` | Trang web **React + Ant Design** (Vite): giám sát, cảnh báo, người đeo, thiết bị (lịch sử hoạt động, chỉ số, thu thập dữ liệu 100 Hz), người dùng, OTA |
| `FE/legacy/index.html` | Trang cũ (nối thẳng broker, topic `fd/...`). **Không còn chạy** với firmware mới; giữ lại để tham khảo, có thể xoá |

```
ESP32-S3 ──mqtt:1883──► broker.hivemq.com ◄──mqtt── Backend (localhost:4000) ──► MySQL
                                                       │  REST /api + Socket.IO
Trình duyệt (React, localhost:5173) ◄──────────────────┘
```

Trình duyệt không nối MQTT. Chỉ backend nghe broker và ghi CSDL, nên cảnh báo vẫn được lưu khi không ai mở web.
Lệnh từ web (tắt còi, kêu thử, khởi động lại, OTA) đi qua REST rồi backend gửi xuống thiết bị.

## 1. Cài đặt lần đầu

Cần: Node.js ≥ 20, MySQL Server 8 (+ MySQL Workbench để xem dữ liệu).

```
cd Web/BE
npm install
copy .env.example .env        # rồi sửa .env (xem bên dưới)
npm run db:init               # tạo CSDL fallguard + bảng + dữ liệu mẫu
cd ../FE
npm install
```

Các dòng cần sửa trong `Web/BE/.env`:

| Biến | Ý nghĩa |
|---|---|
| `DB_USER`, `DB_PASSWORD` | Tài khoản MySQL (vd `root` + mật khẩu đặt lúc cài MySQL) |
| `PUBLIC_URL` | `http://<IP LAN của máy tính>:4000` – thiết bị tải firmware OTA ở địa chỉ này (không dùng `localhost`) |
| `JWT_SECRET` | Chuỗi ngẫu nhiên dài (khoá ký phiên đăng nhập) |
| `MQTT_CLIENT_ID` | Mã client riêng của backend trên broker (đổi đuôi thành chuỗi riêng) |
| `MQTT_TOPIC_ROOT` | Gốc topic, phải giống `MQTT_TOPIC_ROOT` trong `Firmware/main/app_config.h` (mặc định `fallguard`) |

Cũng có thể tạo CSDL bằng Workbench: mở và chạy `BE/db/schema.sql` rồi `BE/db/seed.sql`.

## 2. Chạy

Hai cửa sổ terminal:

```
cd Web/BE && npm run dev      # backend http://localhost:4000 (tự khởi động lại khi sửa code)
cd Web/FE && npm run dev      # trang web http://localhost:5173
```

Mở http://localhost:5173, đăng nhập **admin / admin123** (đổi mật khẩu ngay: menu tài khoản → Đổi mật khẩu).

Chạy gọn 1 cổng (không cần Vite): `cd Web/FE && npm run build`, rồi chỉ chạy backend và mở http://localhost:4000.

**Windows Firewall:** để thiết bị tải OTA từ máy tính, cho phép Node.js nhận kết nối mạng **Private** ở cổng 4000.

### Thử không cần phần cứng: thiết bị giả lập

```
cd Web/BE
npm run sim                   # thiết bị "sim-01"
npm run sim -- sim-02         # thêm thiết bị khác
```

Gõ lệnh rồi Enter: `f` ngã (cảnh báo sau thời gian xác nhận, mặc định 4 s; đặt 0 thì báo ngay), `s` SOS, `c` FSM xác nhận rồi huỷ (không cảnh báo), `w`/`i`/`r` đi / đứng yên
/ chạy, `b` bấm nút tắt còi trên thiết bị, `x` mất kết nối đột ngột (broker gửi LWT), `q` thoát.
Thiết bị giả lập cũng trả lời lệnh **thu thập dữ liệu** (sinh sóng 100 Hz giả theo hoạt động hiện tại).

## 3. Trang web

Menu: **Giám sát · Cảnh báo · Người đeo · Thiết bị · Quản trị** (Người dùng, Firmware – chỉ admin).

| Trang | Nội dung | Quyền |
|---|---|---|
| **Tổng quan** | Ô số liệu (cảnh báo chưa xử lý, người đang đeo, thiết bị trực tuyến); lọc / tìm; thẻ mỗi người đeo: hoạt động + độ tin cậy, xác suất 5 lớp, FSM, còi, sóng, cập nhật lần cuối. Thẻ có cảnh báo xếp đầu, đỏ nhấp nháy. Bấm thẻ → chi tiết người đeo | Mọi người |
| Cửa sổ cảnh báo | Tự bật khi có ngã / SOS: người đeo, độ tin cậy, thời gian đã trôi; âm báo + thông báo hệ điều hành. Nút **Tắt còi** (chỉ tắt còi), **Đã xử lý** (đánh dấu xử lý và tự tắt còi trên thiết bị). Chưa xử lý sau 60 s thì nhắc lại. Mở lại bằng chuông trên thanh trên | Mọi người |
| **Cảnh báo** | (gộp trang Thống kê cũ, không biểu đồ) Số liệu (toàn bộ bảng cảnh báo): chưa xử lý, ngã, SOS. Tab Tất cả / Ngã / SOS, lọc ngày / người đeo / trạng thái. Bảng theo người đeo 30 ngày | Mọi người |
| **Người đeo** | Danh sách: thiết bị, trạng thái, hoạt động hiện tại, số cảnh báo; thêm / sửa / xoá. Bấm 1 dòng → chi tiết | Mọi người |
| Chi tiết người đeo | Tab **Trực tiếp** (thiết bị đang đeo) · **Lịch sử hoạt động** · **Cảnh báo**. Lịch sử / cảnh báo theo người đeo (mỗi phút ghi kèm người đang đeo lúc đó), đổi thiết bị vẫn giữ | Mọi người |
| **Thiết bị** | Danh sách: trạng thái, người đeo (gán ngay trong bảng), hoạt động, firmware, sóng. Bấm 1 dòng → chi tiết | Xoá / thêm: admin |
| Chi tiết thiết bị | Tab **Trực tiếp** (hoạt động + độ tin cậy, xác suất 5 lớp, FSM, cảm biến 6 trục) · **Lịch sử hoạt động** · **Thông số** (firmware, mạng, IP, sóng, thời gian chạy, thời gian suy luận; kêu thử / tắt còi / khởi động lại; **Xác nhận ngã**: thời gian FSM theo dõi sau khi mô hình báo Ngã, 0–30 s, 0 = báo ngay (cần firmware ≥ 1.3.0); OTA – chọn bản đã có hoặc **Tải file .bin** ngay tại đây) · **Thu thập dữ liệu** · **Cảnh báo** | Khởi động lại / Xác nhận ngã / OTA: admin |
| Người dùng | Thêm / sửa vai trò / đặt lại mật khẩu / xoá | admin |
| Firmware | Tải `Firmware/build/fall_detector.bin` lên (phiên bản tự đọc từ file) | admin |

- **Lịch sử hoạt động**: chọn ngày → 1 thanh ngang tô màu theo hoạt động chính (**Đi bộ / Chạy / Idle**; Idle gồm cả
  đứng, ngồi, nằm yên), ▼ đỏ = cảnh báo. Chọn **khung giờ bất kỳ** theo giờ tròn (vd 20h → 22h):
  **kéo chuột** trên thanh, hoặc chọn giờ bắt đầu → kết thúc; bấm 1 lần lên thanh = khung 1 giờ đó; ‹ › dời khung;
  **Cả ngày** để quay lại. Khung ≤ 6 giờ hiện chi tiết từng phút. Bên dưới là bảng **Sự kiện** trong khung đang xem (trực
  tuyến, mất kết nối, khởi động, tắt còi, cảnh báo ngã / SOS). Trang web không hiện tư thế / góc nghiêng.
- **Thu thập dữ liệu**: gõ nhãn (tự do, gợi ý các nhãn đã dùng) → **Bắt đầu ghi** → đồng hồ, số mẫu, biểu đồ trực
  tiếp 10 s → **Kết thúc** → 2 biểu đồ **a** (ax, ay, az – g) và **g** (gx, gy, gz – °/s) của cả phiên, thanh trượt
  để phóng to một đoạn; tải CSV. Dữ liệu 100 Hz, đã hiệu chỉnh, hệ trục mô hình (giống SisFall đã đổi trục), dùng
  được để train lại. Phát hiện ngã vẫn chạy trong lúc ghi; tự dừng sau 10 phút hoặc khi thiết bị mất kết nối.

Âm báo: trình duyệt chỉ cho phát âm thanh sau khi người dùng đã bấm vào trang (cú bấm Đăng nhập là đủ). Khi được hỏi,
chọn **Cho phép thông báo** để có thông báo của hệ điều hành cả khi đang ở tab khác.

## 4. Cơ sở dữ liệu (MySQL, CSDL `fallguard`)

| Bảng | Cột | Ghi chú |
|---|---|---|
| `users` | id, username, password_hash, role (`admin` / `staff`) | Mật khẩu băm bcrypt |
| `wearers` | id, full_name | Người đeo (người cao tuổi) |
| `devices` | device_id (PK), firmware_version, current_wearer_id → wearers, is_active, battery_pct, last_online | Tự thêm khi thiết bị gửi tin lần đầu. Mỗi người đeo tối đa 1 thiết bị. `battery_pct` chưa đo (NULL), giữ để dùng sau |
| `alerts` | id, device_id, wearer_id, alert_type (`fall` / `sos`), confidence, is_resolved, created_at | `confidence` = P(Fall) lớn nhất của mô hình trong lúc FSM xác nhận; SOS = NULL |
| `device_events` | id, device_id, wearer_id, event_type, description, created_at | `event_type`: online, offline, boot, siren_off, ota_ok, ota_fail |
| `telemetry_minutes` | id, device_id, wearer_id, minute, walk_s, run_s, idle_s | Backend gom telemetry 0,5 s thành **1 dòng / phút / thiết bị**: số giây Đi bộ / Chạy / Idle (cho Lịch sử hoạt động). Tự xoá dòng cũ hơn 90 ngày |
| `recordings` | id, device_id, wearer_id, label, started_at, ended_at, sample_count | Phiên thu thập 100 Hz; `label` do người ghi tự nhập (≤ 50 ký tự); dữ liệu ở `BE/data/recordings/rec-<id>.csv` (`t_ms,ax_g,ay_g,az_g,gx_dps,gy_dps,gz_dps`) |

`wearer_id` trong `alerts` / `device_events` / `telemetry_minutes` / `recordings` là người đang đeo thiết bị **lúc xảy
ra**, nên đổi người đeo không làm sai lịch sử.

CSDL cũ: chạy lại `npm run db:init` – tạo bảng còn thiếu và bỏ các cột cũ không còn dùng (height_cm, các cột thống kê thừa
của `telemetry_minutes`, file_path); dữ liệu khác giữ nguyên.
Backend không khởi động nếu thiếu bảng và sẽ nhắc lệnh này. Sơ đồ ER: Workbench → Database → Reverse Engineer → chọn `fallguard`.

## 5. Giao tiếp MQTT

Topic `fallguard/<mã thiết bị>/…` (backend nghe `fallguard/+/+`):

| Topic | Chiều | QoS / retain | Nội dung |
|---|---|---|---|
| `status` | thiết bị → server | 1 / retain, LWT `{"online":false}` | online, net, op, ip, rssi, `fw`, `uptime_s`, `heap`, `ai_ok`, `arena`. Gửi lại mỗi 60 s |
| `telemetry` | thiết bị → server | 0 / không, mỗi 0,5 s | label, `p` (5 xác suất), tilt, posture, acc, gyr, acc_raw, fsm, seen, siren, `t_ms`… |
| `alert` | thiết bị → server | 1 / không | `{"n","type":"fall"\|"sos","conf","tilt","epoch","up_ms","age_ms"}`. `created_at` = giờ nhận − `age_ms` (đúng giờ xảy ra dù gửi muộn sau khi mất mạng) |
| `event` | thiết bị → server | 1 / không | `{"type":"boot"\|"siren_off"\|"ota_ok"\|"ota_fail", ...,"age_ms"}` |
| `cmd` | server → thiết bị | 1 / không | `{"op":"siren_off","n","by"}`, `{"op":"siren_test"}`, `{"op":"reboot"}`, `{"op":"ota","url","sha256","version"}`, `{"op":"collect_start","id","max_s"}`, `{"op":"collect_stop","id"}`, `{"op":"fsm_set","confirm_ms"}` |
| `raw` | thiết bị → server | 0 / không, **chỉ khi đang thu thập** | `{"id","i0","d":[ax,ay,az,gx,gy,gz,…]}`: 25 mẫu int16 / tin, 4 tin/s (gia tốc 4096 LSB/g, con quay 65,5 LSB/(°/s)); `i0` = số thứ tự mẫu đầu (nhảy cóc = mất mẫu). Kết thúc: `{"id","end":1,"samples","lost"}` |

Backend dùng phiên MQTT bền (`clean: false` + `MQTT_CLIENT_ID` cố định): tắt backend một lúc thì broker giữ lại
`alert` / `event` QoS 1 và giao khi backend chạy lại. Tin trùng (QoS 1 giao lại) được bỏ theo thiết bị + `n` + `up_ms`.
Không nhận tin nào từ thiết bị quá 90 s thì backend tự coi là mất kết nối (dự phòng khi LWT không tới).

Xem nhanh bằng dòng lệnh: `mosquitto_sub -h broker.hivemq.com -t "fallguard/#" -v`.

## 6. REST API (tóm tắt)

Đăng nhập bằng cookie httpOnly (`POST /api/auth/login`). Mọi API khác cần đã đăng nhập.

| API | Mô tả |
|---|---|
| `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`, `POST /api/auth/change-password` | Đăng nhập |
| `GET/POST /api/users`, `PATCH/DELETE /api/users/:id` | Người dùng (admin) |
| `GET/POST /api/wearers`, `GET/PATCH/DELETE /api/wearers/:id` | Người đeo |
| `GET /api/wearers/:id/activity?date=YYYY-MM-DD`, `GET /api/devices/:id/activity?date=` | Lịch sử hoạt động 1 ngày: số giây Walk / Run / Idle từng phút (`minutes`), các đoạn, sự kiện, cảnh báo |
| `GET/POST /api/devices`, `GET/PATCH/DELETE /api/devices/:id` | Thiết bị; `PATCH {current_wearer_id}` để gán người đeo |
| `POST /api/devices/:id/cmd {op}` | `siren_off`, `siren_test`, `reboot` (admin) |
| `POST /api/devices/:id/fsm {confirm_ms}` | Đặt thời gian xác nhận ngã: 0…30000 ms, bội số 500, 0 = báo ngay (admin) |
| `POST /api/devices/:id/ota {file}` | Gửi lệnh OTA (admin) |
| `POST /api/devices/:id/recordings {label}` | Bắt đầu thu thập dữ liệu (`label`: nhãn tự nhập, ≤ 50 ký tự) |
| `GET /api/recordings?device_id=`, `POST /api/recordings/:id/stop` | Danh sách phiên (+ phiên đang ghi), kết thúc phiên |
| `GET /api/recordings/:id/data`, `GET /api/recordings/:id/csv`, `DELETE /api/recordings/:id` | Dữ liệu cho biểu đồ (rút gọn giữ đỉnh khi > 12 000 mẫu), tải CSV, xoá (admin) |
| `GET /api/alerts?from&to&wearer_id&device_id&type&resolved&page&pageSize`, `GET /api/alerts/active` | Cảnh báo |
| `GET /api/alerts/summary` | Số liệu toàn bộ bảng: chưa xử lý, ngã, SOS, hôm nay; bảng theo người đeo 30 ngày |
| `POST /api/alerts/:id/resolve`, `POST /api/alerts/:id/siren-off` | Xử lý cảnh báo |
| `GET/POST /api/firmware`, `DELETE /api/firmware/:file` | File firmware OTA (admin) |
| `GET /fw/<file>` | Thiết bị tải firmware (không cần đăng nhập) |

Socket.IO phát: `snapshot`, `telemetry`, `device:update`, `alert:new`, `alert:update`, `alert:remind`, `event:new`,
`raw` (dữ liệu thu thập, 50 Hz cho biểu đồ trực tiếp), `recording:update` (bắt đầu / kết thúc phiên).

## 7. Bảo mật & Triển khai (Render + Vercel + HiveMQ Cloud)

- Backend hỗ trợ kết nối MQTT có TLS + tài khoản (`MQTT_URL=mqtts://...`, `MQTT_USERNAME`, `MQTT_PASSWORD`), MySQL SSL (`DB_SSL=true`), ký URL tải OTA có thời hạn (`OTA_REQUIRE_SIGNATURE`), giới hạn thử đăng nhập sai, cookie `Secure`, và xác thực Socket.IO chéo domain qua `GET /api/auth/ws-token` + `CORS_ORIGIN`.
- Khi deploy Frontend lên **Vercel**, cấu hình domain Render trong `FE/vercel.json` và biến `VITE_SOCKET_URL`.
- Nếu chưa cập nhật firmware trên ESP32-S3, vẫn có thể tạm giữ `MQTT_URL=mqtt://broker.hivemq.com:1883` (để trống `MQTT_USERNAME`) trên Render, rồi chuyển sang HiveMQ Cloud sau mà không cần sửa code.
- Chưa gửi SMS / gọi người thân (cần module 4G). Chỗ cắm sẵn: `BE/src/notify/index.js`.
