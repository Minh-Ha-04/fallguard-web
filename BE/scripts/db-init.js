// Tạo CSDL + bảng (db/schema.sql), bỏ các cột cũ không còn dùng, thêm dữ liệu mẫu (db/seed.sql).
// Chạy lại nhiều lần vẫn an toàn. Dùng: npm run db:init   (đọc DB_* trong .env)
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';
import { config } from '../src/config.js';

const dbDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../db');
const db = config.db.database;

// Cột của các phiên bản CSDL trước, giao diện không còn dùng → xoá nếu còn
const OLD_COLUMNS = {
    wearers: ['height_cm'],
    telemetry_minutes: ['lying_s', 'trans_s', 'fall_s', 'activity', 'tilt_avg', 'tilt_max', 'p_fall_max', 'acc_max',
        'rssi_avg', 'lat_ms_avg', 'missed', 'samples'],
    recordings: ['file_path', 'lost_count'],
};

const conn = await mysql.createConnection({
    host: config.db.host,
    port: config.db.port,
    user: config.db.user,
    password: config.db.password,
    ...(config.db.ssl ? { ssl: config.db.ssl } : {}),
    multipleStatements: true,
});
let sql = await fs.readFile(path.join(dbDir, 'schema.sql'), 'utf8');
let seed = await fs.readFile(path.join(dbDir, 'seed.sql'), 'utf8');
if (db !== 'fallguard') {
    // Tên CSDL khác trong .env → thay tên trong file SQL
    sql = sql.replaceAll('fallguard', db);
    seed = seed.replaceAll('USE fallguard', `USE ${db}`);
}
await conn.query(sql);
console.log(`Đã tạo / kiểm tra bảng trong CSDL "${db}"`);

for (const [table, cols] of Object.entries(OLD_COLUMNS)) {
    const [rows] = await conn.query(
        `SELECT COLUMN_NAME AS c FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME IN (?)`, [db, table, cols]);
    if (rows.length) {
        await conn.query(`ALTER TABLE \`${db}\`.\`${table}\` ${rows.map((r) => `DROP COLUMN \`${r.c}\``).join(', ')}`);
        console.log(`Bỏ cột cũ ${table}: ${rows.map((r) => r.c).join(', ')}`);
    }
}
// Cột pin: bản trước lỡ xoá → thêm lại (giữ để dùng sau)
const [bat] = await conn.query(
    `SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'devices' AND COLUMN_NAME = 'battery_pct'`, [db]);
if (!bat.length) {
    await conn.query(`ALTER TABLE \`${db}\`.devices ADD COLUMN battery_pct TINYINT UNSIGNED NULL
                      COMMENT 'Phần trăm pin (chưa đo, để NULL – dùng sau)' AFTER is_active`);
    console.log('Thêm lại cột devices.battery_pct');
}
// Nhãn phiên ghi: trước là 1 trong 6 lớp (16 ký tự), nay người dùng tự nhập
await conn.query(`ALTER TABLE \`${db}\`.recordings MODIFY label VARCHAR(50) NULL
                  COMMENT 'Nhãn do người ghi tự nhập (vd: đi bộ, ngã trước)'`);
// Bỏ loại sự kiện nghi ngờ ngã / huỷ nghi ngờ (thiết bị chỉ báo khi FSM đã xác nhận ngã)
const [oldEv] = await conn.query(`DELETE FROM \`${db}\`.device_events WHERE event_type IN ('suspect', 'cancel')`);
if (oldEv.affectedRows) {
    console.log(`Xoá ${oldEv.affectedRows} sự kiện nghi ngờ / huỷ nghi ngờ cũ`);
}
await conn.query(`ALTER TABLE \`${db}\`.device_events MODIFY event_type
                  ENUM('online', 'offline', 'boot', 'siren_off', 'ota_ok', 'ota_fail') NOT NULL COMMENT 'Loại sự kiện'`);
await conn.query(`ALTER TABLE \`${db}\`.telemetry_minutes COMMENT = 'Thời gian hoạt động mỗi phút'`);

await conn.query(seed);
const [[{ n }]] = await conn.query(`SELECT COUNT(*) AS n FROM \`${db}\`.users`);
console.log(`Dữ liệu mẫu OK (${n} người dùng). Đăng nhập lần đầu: admin / admin123 – nhớ đổi mật khẩu.`);
await conn.end();
