// Tạo cảnh báo từ tin MQTT + nhắc lại cảnh báo chưa xử lý
import { query } from '../db/pool.js';
import { emit } from '../realtime.js';
import { config } from '../config.js';
import { notify } from '../notify/index.js';
import { sendCommand } from '../mqtt/commands.js';
import { ensureDevice, currentWearerId, deviceTime, getAlert, ALERT_SELECT } from './deviceService.js';

// Tin QoS 1 có thể được giao lại → bỏ tin trùng (cùng thiết bị + số cảnh báo + thời điểm trên thiết bị)
const recentKeys = new Map();
const DEDUP_MS = 10 * 60 * 1000;
// alert id → số thứ tự cảnh báo trên thiết bị (để lệnh tắt còi tắt đúng cảnh báo)
const sirenNumber = new Map();
const lastRemind = new Map();

export function deviceAlertNumber(alertId) {
    return sirenNumber.get(Number(alertId)) || 0;
}

export async function createAlertFromDevice(deviceId, msg) {
    const key = `${deviceId}:${msg.n}:${msg.up_ms ?? msg.epoch ?? ''}`;
    const now = Date.now();
    for (const [k, t] of recentKeys) {
        if (now - t > DEDUP_MS) {
            recentKeys.delete(k);
        }
    }
    if (recentKeys.has(key)) {
        return null;
    }
    recentKeys.set(key, now);

    const type = msg.type === 'sos' ? 'sos' : 'fall';
    let conf = null;
    if (type === 'fall' && Number.isFinite(Number(msg.conf))) {
        conf = Math.min(1, Math.max(0, Number(msg.conf)));
    }
    await ensureDevice(deviceId);
    const wearerId = await currentWearerId(deviceId);
    // created_at = lúc xảy ra trên thiết bị (tin gửi muộn sau khi mất mạng vẫn đúng giờ)
    const res = await query(
        `INSERT INTO alerts (device_id, wearer_id, alert_type, confidence, created_at)
         VALUES (?, ?, ?, ?, COALESCE(?, NOW()))`,
        [deviceId, wearerId, type, conf, deviceTime(msg)],
    );
    if (Number.isFinite(Number(msg.n))) {
        sirenNumber.set(res.insertId, Number(msg.n));
    }
    const alert = await getAlert(res.insertId);
    emit('alert:new', alert);
    await notify('alert', alert);
    return alert;
}

// Đánh dấu đã xử lý và tắt còi trên thiết bị của cảnh báo đó
export async function resolveAlert(id) {
    const res = await query('UPDATE alerts SET is_resolved = 1 WHERE id = ? AND is_resolved = 0', [id]);
    lastRemind.delete(Number(id));
    const alert = await getAlert(id);
    if (alert) {
        emit('alert:update', alert);
        if (res.affectedRows > 0) {
            await sirenOffOnResolve(alert);
        }
    }
    return alert;
}

// Biết số cảnh báo trên thiết bị → chỉ tắt còi nếu nó đang kêu cho đúng cảnh báo này.
// Không biết (backend vừa khởi động lại) → tắt còi bất kể, trừ khi thiết bị còn cảnh báo khác chưa xử lý.
async function sirenOffOnResolve(alert) {
    let n = deviceAlertNumber(alert.id);
    if (n === 0) {
        const [{ open }] = await query(
            'SELECT COUNT(*) AS open FROM alerts WHERE device_id = ? AND is_resolved = 0', [alert.device_id]);
        if (Number(open) > 0) {
            return;
        }
    }
    sirenNumber.delete(Number(alert.id));
    try {
        await sendCommand(alert.device_id, 'siren_off', { n, by: 'resolve' });
    } catch (err) {
        console.error('[alert] Gửi lệnh tắt còi lỗi:', err.message);
    }
}

// Mỗi 10 s: cảnh báo chưa xử lý quá ALERT_REMIND_SEC → phát "alert:remind" (lặp lại mỗi ALERT_REMIND_SEC)
export function startReminders() {
    const periodMs = config.alertRemindSec * 1000;
    setInterval(async () => {
        try {
            const rows = await query(
                `${ALERT_SELECT} WHERE a.is_resolved = 0 AND a.created_at <= NOW() - INTERVAL ? SECOND`,
                [config.alertRemindSec],
            );
            const now = Date.now();
            for (const a of rows) {
                if (now - (lastRemind.get(a.id) || 0) >= periodMs) {
                    lastRemind.set(a.id, now);
                    emit('alert:remind', a);
                    await notify('remind', a);
                }
            }
        } catch (err) {
            console.error('[alert] Nhắc lại lỗi:', err.message);
        }
    }, 10000);
}
