// Thao tác DB dùng chung cho thiết bị, sự kiện, cảnh báo
import { query } from '../db/pool.js';
import { emit } from '../realtime.js';
import { getLive, liveView } from './liveStore.js';
import { notify } from '../notify/index.js';

export const EVENT_TYPES = ['online', 'offline', 'boot', 'siren_off', 'ota_ok', 'ota_fail'];

export const ALERT_SELECT = `
    SELECT a.id, a.device_id, a.wearer_id, w.full_name AS wearer_name, a.alert_type, a.confidence,
           a.is_resolved, a.created_at
    FROM alerts a LEFT JOIN wearers w ON w.id = a.wearer_id`;

export const EVENT_SELECT = `
    SELECT e.id, e.device_id, e.wearer_id, w.full_name AS wearer_name, e.event_type, e.description, e.created_at
    FROM device_events e LEFT JOIN wearers w ON w.id = e.wearer_id`;

// Nạp danh sách thiết bị từ DB vào bộ nhớ lúc khởi động
export async function loadDevicesIntoLive() {
    const rows = await query('SELECT device_id, is_active, last_online FROM devices');
    for (const r of rows) {
        const d = getLive(r.device_id);
        d.online = Boolean(r.is_active);
        d.lastSeen = r.last_online ? new Date(r.last_online).getTime() : 0;
    }
    return rows.length;
}

// Thiết bị mới gửi tin lần đầu → tự thêm vào bảng devices (chưa gán người đeo)
export async function ensureDevice(deviceId) {
    const res = await query('INSERT IGNORE INTO devices (device_id) VALUES (?)', [deviceId]);
    if (res.affectedRows > 0) {
        console.log(`[device] Thiết bị mới: ${deviceId}`);
    }
}

export async function currentWearerId(deviceId) {
    const rows = await query('SELECT current_wearer_id FROM devices WHERE device_id = ?', [deviceId]);
    return rows.length ? rows[0].current_wearer_id : null;
}

// Thời điểm xảy ra theo thiết bị: tin alert / event mang "age_ms" = đã chờ bao lâu trên thiết bị trước khi gửi
// (mất mạng thì chờ tới khi có lại). Không có / không hợp lệ → null (dùng giờ nhận).
const MAX_AGE_MS = 7 * 24 * 3600 * 1000;
export function deviceTime(msg, rxMs = Date.now()) {
    const age = Number(msg?.age_ms);
    if (!Number.isFinite(age) || age < 0 || age > MAX_AGE_MS) {
        return null;
    }
    return new Date(rxMs - age);
}

// at = thời điểm xảy ra (Date) nếu biết, mặc định là lúc ghi
export async function addEvent(deviceId, type, description = null, at = null) {
    await ensureDevice(deviceId);
    const wearerId = await currentWearerId(deviceId);
    const res = await query(
        `INSERT INTO device_events (device_id, wearer_id, event_type, description, created_at)
         VALUES (?, ?, ?, ?, COALESCE(?, NOW()))`,
        [deviceId, wearerId, type, description ? String(description).slice(0, 255) : null, at],
    );
    const rows = await query(`${EVENT_SELECT} WHERE e.id = ?`, [res.insertId]);
    emit('event:new', rows[0]);
    return rows[0];
}

export async function markOnline(deviceId, fw = null) {
    const d = getLive(deviceId);
    const wasOnline = d.online;
    d.online = true;
    d.lastSeen = Date.now();
    d.lastDbTouch = Date.now();
    await query(
        `INSERT INTO devices (device_id, is_active, last_online, firmware_version) VALUES (?, 1, NOW(), ?)
         ON DUPLICATE KEY UPDATE is_active = 1, last_online = NOW(), firmware_version = COALESCE(?, firmware_version)`,
        [deviceId, fw, fw],
    );
    if (!wasOnline) {
        await addEvent(deviceId, 'online', 'Thiết bị trực tuyến');
    }
    emit('device:update', liveView(deviceId));
}

export async function markOffline(deviceId, reason = 'Mất kết nối (LWT từ broker)') {
    const d = getLive(deviceId);
    if (!d.online) {
        return;
    }
    d.online = false;
    d.telemetry = null;
    await query('UPDATE devices SET is_active = 0 WHERE device_id = ?', [deviceId]);
    await addEvent(deviceId, 'offline', reason);
    emit('device:update', liveView(deviceId));
    await notify('offline', { device_id: deviceId });
}

// Cập nhật last_online khi đang nhận telemetry, tối đa 1 lần / 30 s để không ghi DB mỗi 0,5 s
export async function touchDevice(deviceId) {
    const d = getLive(deviceId);
    d.lastSeen = Date.now();
    if (!d.online) {
        await markOnline(deviceId);
        return;
    }
    if (Date.now() - d.lastDbTouch > 30000) {
        d.lastDbTouch = Date.now();
        await query('UPDATE devices SET last_online = NOW(), is_active = 1 WHERE device_id = ?', [deviceId]);
    }
}

export async function getAlert(id) {
    const rows = await query(`${ALERT_SELECT} WHERE a.id = ?`, [id]);
    return rows[0] || null;
}
