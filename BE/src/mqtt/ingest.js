// Nhận tin từ thiết bị: <root>/<device_id>/{status,telemetry,alert,event,raw}
import { config } from '../config.js';
import { emit } from '../realtime.js';
import { getLive, allLiveIds } from '../services/liveStore.js';
import { addEvent, deviceTime, markOnline, markOffline, touchDevice, EVENT_TYPES } from '../services/deviceService.js';
import { createAlertFromDevice } from '../services/alertService.js';
import { query } from '../db/pool.js';
import { addTelemetry } from '../services/telemetryAgg.js';
import { onDeviceOffline, onRaw } from '../services/recorder.js';

const DEVICE_ID_RE = /^[A-Za-z0-9_-]{1,32}$/;

function parseJson(buf) {
    try {
        const v = JSON.parse(buf.toString('utf8'));
        return v && typeof v === 'object' ? v : null;
    } catch {
        return null;
    }
}

const EVENT_TEXT = {
    boot: (m) => `Khởi động${m.fw ? `, firmware ${m.fw}` : ''}${m.reason ? ` (${m.reason})` : ''}`,
    siren_off: (m) => {
        const by = { web: 'trên web', resolve: 'khi xử lý cảnh báo trên web', device: 'bằng nút trên thiết bị', timeout: 'tự động (hết giờ)' }[m.by] || m.by || '';
        return `Tắt còi ${by}${m.n ? ` – cảnh báo #${m.n}` : ''}`.trim();
    },
    ota_ok: (m) => `Cập nhật firmware thành công${m.fw ? `: ${m.fw}` : ''}`,
    ota_fail: (m) => `Cập nhật firmware lỗi${m.err ? `: ${m.err}` : ''}`,
};

async function onStatus(deviceId, msg) {
    if (msg.online === false) {
        await markOffline(deviceId);
        await onDeviceOffline(deviceId);
        return;
    }
    getLive(deviceId).status = msg;
    await markOnline(deviceId, typeof msg.fw === 'string' ? msg.fw.slice(0, 32) : null);
}

async function onTelemetry(deviceId, msg) {
    const d = getLive(deviceId);
    const rx = Date.now();
    d.telemetry = { ...msg, rx_ms: rx };
    emit('telemetry', { device_id: deviceId, ...d.telemetry });
    await touchDevice(deviceId);
    await addTelemetry(deviceId, msg, rx);
}

async function onEvent(deviceId, msg) {
    const type = msg.type;
    if (!EVENT_TYPES.includes(type) || type === 'online' || type === 'offline') {
        return;
    }
    await touchDevice(deviceId);
    const desc = msg.desc || (EVENT_TEXT[type] ? EVENT_TEXT[type](msg) : null);
    await addEvent(deviceId, type, desc, deviceTime(msg));
    if (type === 'ota_ok' && typeof msg.fw === 'string') {
        await query('UPDATE devices SET firmware_version = ? WHERE device_id = ?', [msg.fw.slice(0, 32), deviceId]);
    }
}

export async function handleMessage(topic, payload, packet) {
    const parts = topic.split('/');
    if (parts.length !== 3 || parts[0] !== config.mqtt.root) {
        return;
    }
    const [, deviceId, kind] = parts;
    if (!DEVICE_ID_RE.test(deviceId) || kind === 'cmd') {
        return;
    }
    const msg = parseJson(payload);
    if (!msg) {
        return;
    }
    if (kind === 'status') {
        await onStatus(deviceId, msg);
    } else if (kind === 'telemetry') {
        await onTelemetry(deviceId, msg);
    } else if (kind === 'alert') {
        if (packet.retain) {
            return;                         // cảnh báo không được retain; tin retain là tin cũ còn sót
        }
        await touchDevice(deviceId);
        await createAlertFromDevice(deviceId, msg);
    } else if (kind === 'event') {
        await onEvent(deviceId, msg);
    } else if (kind === 'raw') {
        await onRaw(deviceId, msg);
    }
}

// Dự phòng khi LWT không tới: quá OFFLINE_AFTER_SEC không nhận tin nào → coi là mất kết nối
export function startOfflineWatchdog() {
    setInterval(async () => {
        const now = Date.now();
        for (const id of allLiveIds()) {
            const d = getLive(id);
            if (d.online && d.lastSeen && now - d.lastSeen > config.offlineAfterSec * 1000) {
                try {
                    await markOffline(id, `Không nhận dữ liệu quá ${config.offlineAfterSec} s`);
                    await onDeviceOffline(id);
                } catch (err) {
                    console.error('[watchdog]', err.message);
                }
            }
        }
    }, 15000);
}
