// Thu thập dữ liệu chuyển động 100 Hz: web bấm Bắt đầu → lệnh collect_start → thiết bị gửi topic raw
// (mỗi tin 25 mẫu 6 trục int16, hệ trục mô hình, đã hiệu chỉnh) → ghi file CSV + đẩy biểu đồ trực tiếp.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { query } from '../db/pool.js';
import { emit } from '../realtime.js';
import { sendCommand } from '../mqtt/commands.js';
import { currentWearerId } from './deviceService.js';
import { getLive } from './liveStore.js';

export const RECORDINGS_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../data/recordings');
export const MAX_SECONDS = 600;           // tự dừng sau 10 phút (firmware cũng tự dừng)
const ACC_LSB = 4096;                     // ±8 g  → 4096 LSB/g   (giống FD_ACC_LSB của firmware)
const GYR_LSB = 65.5;                     // ±500 °/s → 65,5 LSB/(°/s) (FD_GYR_LSB)
const PERIOD_MS = 10;                     // 100 Hz
const CSV_HEADER = 't_ms,ax_g,ay_g,az_g,gx_dps,gy_dps,gz_dps\n';

const active = new Map();                 // device_id → phiên đang ghi

export class RecError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}

export const REC_SELECT = `
    SELECT r.id, r.device_id, r.wearer_id, w.full_name AS wearer_name, r.label, r.started_at, r.ended_at,
           r.sample_count
    FROM recordings r LEFT JOIN wearers w ON w.id = r.wearer_id`;

export async function getRecording(id) {
    const rows = await query(`${REC_SELECT} WHERE r.id = ?`, [id]);
    return rows[0] || null;
}

export function activeRecording(deviceId) {
    const r = active.get(deviceId);
    if (!r) {
        return null;
    }
    return { id: r.id, device_id: deviceId, label: r.label, started_at: r.startedAt, samples: r.samples };
}

// Phiên còn dở do backend tắt giữa chừng → đóng lại
export async function closeStaleRecordings() {
    await query('UPDATE recordings SET ended_at = NOW() WHERE ended_at IS NULL');
}

export async function startRecording(deviceId, label) {
    if (!getLive(deviceId).online) {
        throw new RecError(409, 'Thiết bị đang mất kết nối');
    }
    if (active.has(deviceId)) {
        throw new RecError(409, 'Thiết bị đang có phiên ghi khác');
    }
    fs.mkdirSync(RECORDINGS_DIR, { recursive: true });
    const wearerId = await currentWearerId(deviceId);
    const res = await query('INSERT INTO recordings (device_id, wearer_id, label) VALUES (?, ?, ?)',
        [deviceId, wearerId, label || null]);
    const id = res.insertId;
    const stream = fs.createWriteStream(recordingPath(id));
    stream.write(CSV_HEADER);
    const rec = {
        id, deviceId, label: label || null, stream, startedAt: Date.now(),
        samples: 0, nextIdx: 0, finishing: null, timer: null, waiters: [],
    };
    rec.timer = setTimeout(() => stopRecording(id, 'timeout').catch(() => {}), (MAX_SECONDS + 5) * 1000);
    active.set(deviceId, rec);
    await sendCommand(deviceId, 'collect_start', { id, max_s: MAX_SECONDS });
    emit('recording:update', { device_id: deviceId, state: 'recording', recording: activeRecording(deviceId) });
    return activeRecording(deviceId);
}

async function finalize(rec, reason) {
    if (!active.has(rec.deviceId) || active.get(rec.deviceId) !== rec) {
        return;
    }
    active.delete(rec.deviceId);
    clearTimeout(rec.timer);
    clearTimeout(rec.finishing);
    await new Promise((resolve) => rec.stream.end(resolve));
    await query('UPDATE recordings SET ended_at = NOW(), sample_count = ? WHERE id = ?', [rec.samples, rec.id]);
    const row = await getRecording(rec.id);
    emit('recording:update', { device_id: rec.deviceId, state: 'done', reason, recording: row });
    for (const w of rec.waiters) {
        w(row);
    }
}

// Dừng: gửi collect_stop, chờ thiết bị gửi nốt các mẫu còn lại + tin kết thúc (tối đa 3 s)
export async function stopRecording(id, reason = 'web') {
    const rec = [...active.values()].find((r) => r.id === id);
    if (!rec) {
        return getRecording(id);
    }
    const done = new Promise((resolve) => rec.waiters.push(resolve));
    if (!rec.finishing) {
        rec.finishing = setTimeout(() => finalize(rec, reason).catch((e) => console.error('[rec]', e.message)), 3000);
        if (getLive(rec.deviceId).online) {
            await sendCommand(rec.deviceId, 'collect_stop', { id }).catch(() => {});
        }
    }
    return done;
}

// Thiết bị mất kết nối giữa chừng → kết thúc phiên ngay
export async function onDeviceOffline(deviceId) {
    const rec = active.get(deviceId);
    if (rec) {
        await finalize(rec, 'offline');
    }
}

// Tin trên topic raw: {"id","i0","d":[ax,ay,az,gx,gy,gz,...]}  hoặc kết thúc {"id","end":1,...}
export async function onRaw(deviceId, msg) {
    const rec = active.get(deviceId);
    if (!rec || Number(msg.id) !== rec.id) {
        return;
    }
    if (msg.end) {
        await finalize(rec, rec.finishing ? 'web' : 'device');
        return;
    }
    const d = Array.isArray(msg.d) ? msg.d : [];
    const n = Math.floor(d.length / 6);
    const i0 = Number.isFinite(Number(msg.i0)) ? Number(msg.i0) : rec.nextIdx;
    if (n === 0 || i0 < rec.nextIdx) {
        return;                                  // tin rỗng hoặc lặp lại
    }
    let lines = '';
    const t = [];
    const a = [];
    const g = [];
    for (let k = 0; k < n; k++) {
        const tm = (i0 + k) * PERIOD_MS;
        const s = d.slice(k * 6, k * 6 + 6).map(Number);
        const ax = s[0] / ACC_LSB;
        const ay = s[1] / ACC_LSB;
        const az = s[2] / ACC_LSB;
        const gx = s[3] / GYR_LSB;
        const gy = s[4] / GYR_LSB;
        const gz = s[5] / GYR_LSB;
        lines += `${tm},${ax.toFixed(4)},${ay.toFixed(4)},${az.toFixed(4)},${gx.toFixed(2)},${gy.toFixed(2)},${gz.toFixed(2)}\n`;
        if (k % 2 === 0) {                       // biểu đồ trực tiếp: 50 Hz là đủ
            t.push(tm);
            a.push([+ax.toFixed(3), +ay.toFixed(3), +az.toFixed(3)]);
            g.push([+gx.toFixed(1), +gy.toFixed(1), +gz.toFixed(1)]);
        }
    }
    rec.stream.write(lines);
    rec.samples += n;
    rec.nextIdx = i0 + n;
    emit('raw', { device_id: deviceId, id: rec.id, samples: rec.samples, t, a, g });
}

// Đọc file CSV để vẽ biểu đồ. Quá maxPoints mẫu thì mỗi nhóm giữ min và max của từng trục (giữ đỉnh va chạm).
export function readRecordingData(id, maxPoints = 12000) {
    const full = recordingPath(id);
    if (!fs.existsSync(full)) {
        return null;
    }
    const text = fs.readFileSync(full, 'utf8');
    const rows = [];
    for (const line of text.split('\n').slice(1)) {
        if (!line) {
            continue;
        }
        const v = line.split(',').map(Number);
        if (v.length === 7 && v.every(Number.isFinite)) {
            rows.push(v);
        }
    }
    if (rows.length <= maxPoints) {
        return { rows, step: 1, total: rows.length };
    }
    const groups = Math.floor(maxPoints / 2);
    const size = Math.ceil(rows.length / groups);
    const out = [];
    for (let i = 0; i < rows.length; i += size) {
        const chunk = rows.slice(i, i + size);
        const lo = [chunk[0][0]];
        const hi = [chunk[Math.floor(chunk.length / 2)][0]];
        for (let c = 1; c < 7; c++) {
            let mn = Infinity;
            let mx = -Infinity;
            for (const r of chunk) {
                mn = Math.min(mn, r[c]);
                mx = Math.max(mx, r[c]);
            }
            lo.push(mn);
            hi.push(mx);
        }
        out.push(lo, hi);
    }
    return { rows: out, step: size, total: rows.length };
}

// File dữ liệu của phiên: data/recordings/rec-<id>.csv
export function recordingPath(id) {
    return path.join(RECORDINGS_DIR, `rec-${Number(id)}.csv`);
}
