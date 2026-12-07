// Gom telemetry (0,5 s / tin) thành 1 dòng mỗi phút cho mỗi thiết bị → bảng telemetry_minutes
// (số giây Đi bộ / Chạy / Idle, dùng cho Lịch sử hoạt động).
// Thời gian của mỗi tin = khoảng cách tới tin kế tiếp (tối đa 2 s), cộng cho nhãn của tin trước.
import { query } from '../db/pool.js';
import { currentWearerId } from './deviceService.js';

const TRACKED = ['Walk', 'Run', 'Idle'];   // Chuyển tư thế và Ngã không tính (ngã đã có cảnh báo)
const MAX_GAP_MS = 2000;                   // 2 tin cách nhau hơn 2 s → không tính khoảng đó (mất dữ liệu)
const KEEP_DAYS = 90;

const buckets = new Map();                 // device_id → phút đang gom

function newBucket(minute, prev) {
    return {
        minute,
        wearerId: prev?.wearerId ?? null,
        wearerChecked: false,
        secs: { Walk: 0, Run: 0, Idle: 0 },
        samples: 0,
        // tin trước (để cộng thời gian), mang sang phút sau
        lastRx: prev?.lastRx ?? 0,
        lastLabel: prev?.lastLabel ?? null,
    };
}

const sec = (v) => Math.round(Math.min(v, 60) * 10) / 10;

async function flush(deviceId, b) {
    if (!b || b.samples === 0) {
        return;
    }
    try {
        await query(
            `INSERT INTO telemetry_minutes (device_id, wearer_id, minute, walk_s, run_s, idle_s)
             VALUES (?, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE wearer_id = VALUES(wearer_id), walk_s = VALUES(walk_s), run_s = VALUES(run_s),
                 idle_s = VALUES(idle_s)`,
            [deviceId, b.wearerId, new Date(b.minute), sec(b.secs.Walk), sec(b.secs.Run), sec(b.secs.Idle)],
        );
    } catch (err) {
        console.error('[telemetry] Lỗi ghi tóm tắt phút:', err.message);
    }
}

// Cộng khoảng từ tin trước tới bây giờ vào phút b
function accumulate(b, gap) {
    if (gap <= MAX_GAP_MS && b.lastLabel in b.secs) {
        b.secs[b.lastLabel] += gap / 1000;
    }
}

// Gọi cho mỗi tin telemetry
export async function addTelemetry(deviceId, msg, rxMs) {
    const minute = Math.floor(rxMs / 60000) * 60000;
    let b = buckets.get(deviceId);
    const gap = b && b.lastRx ? rxMs - b.lastRx : Infinity;

    if (b && b.minute !== minute) {
        // Khoảng từ tin trước tính cho phút cũ, rồi ghi phút cũ và mở phút mới
        accumulate(b, gap);
        const old = b;
        b = newBucket(minute, old);
        buckets.set(deviceId, b);
        await flush(deviceId, old);
    } else if (!b) {
        b = newBucket(minute, null);
        buckets.set(deviceId, b);
    } else {
        accumulate(b, gap);
    }

    if (!b.wearerChecked) {
        b.wearerChecked = true;
        b.wearerId = await currentWearerId(deviceId);
    }
    b.samples += 1;
    b.lastRx = rxMs;
    b.lastLabel = typeof msg.label === 'string' ? msg.label : null;
}

// Ghi các phút đã qua của thiết bị không còn gửi tin (mất kết nối) và dọn dữ liệu cũ
export function startTelemetryAggregator() {
    setInterval(async () => {
        const now = Date.now();
        const thisMinute = Math.floor(now / 60000) * 60000;
        for (const [id, b] of buckets) {
            if (b.minute < thisMinute && now - b.lastRx > 5000) {
                buckets.delete(id);
                await flush(id, b);
            }
        }
    }, 10000);

    const cleanup = () => query('DELETE FROM telemetry_minutes WHERE minute < NOW() - INTERVAL ? DAY', [KEEP_DAYS])
        .catch((err) => console.error('[telemetry] Lỗi dọn dữ liệu cũ:', err.message));
    cleanup();
    setInterval(cleanup, 24 * 3600 * 1000);
}

// Ghi ngay mọi phút đang gom (khi tắt backend)
export async function flushAll() {
    for (const [id, b] of buckets) {
        await flush(id, b);
    }
    buckets.clear();
}
