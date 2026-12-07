// Đọc lịch sử hoạt động từ telemetry_minutes cho trang chi tiết thiết bị / người đeo.
// filter = { device_id } hoặc { wearer_id }
// Chỉ tính Đi bộ / Chạy / Idle: chuyển tư thế không quan trọng, ngã đã có mốc cảnh báo.
import { query } from '../db/pool.js';
import { ALERT_SELECT, EVENT_SELECT } from './deviceService.js';

const SHOWN = { Walk: 'walk_s', Run: 'run_s', Idle: 'idle_s' };
const MERGE_GAP_MS = 2 * 60000;     // 2 phút liền nhau cùng hoạt động, hở ≤ 2 phút → cùng 1 đoạn
const TIMELINE_EVENTS = ['offline', 'online', 'boot', 'siren_off'];

function where(filter, alias) {
    if (filter.device_id) {
        return { sql: `${alias}.device_id = ?`, param: filter.device_id };
    }
    return { sql: `${alias}.wearer_id = ?`, param: filter.wearer_id };
}

function dayRange(date) {
    const d = /^\d{4}-\d{2}-\d{2}$/.test(date || '') ? new Date(`${date}T00:00:00`) : new Date();
    d.setHours(0, 0, 0, 0);
    const end = new Date(d);
    end.setDate(end.getDate() + 1);
    return [d, end];
}

// Lịch sử hoạt động trong 1 ngày:
//   minutes  = [[đầu phút (ms), giây Walk, giây Run, giây Idle], ...] – chi tiết từng phút khi xem khung 1 giờ
//   segments = các đoạn liên tục theo hoạt động chính của từng phút – thanh cả ngày
//   events, alerts
export async function activityDay(filter, date) {
    const [from, to] = dayRange(date);
    const w = where(filter, 't');
    const rows = await query(
        `SELECT t.minute, SUM(t.walk_s) AS walk_s, SUM(t.run_s) AS run_s, SUM(t.idle_s) AS idle_s
         FROM telemetry_minutes t WHERE ${w.sql} AND t.minute >= ? AND t.minute < ?
         GROUP BY t.minute ORDER BY t.minute`,
        [w.param, from, to],
    );

    const minutes = [];
    const segments = [];
    let cur = null;
    for (const r of rows) {
        const t = new Date(r.minute).getTime();
        const v = Object.values(SHOWN).map((col) => Math.min(60, Number(r[col]) || 0));
        minutes.push([t, ...v]);
        // Hoạt động chính của phút
        let activity = null;
        let best = 0;
        Object.keys(SHOWN).forEach((a, i) => {
            if (v[i] > best) {
                best = v[i];
                activity = a;
            }
        });
        if (!activity) {
            continue;
        }
        if (cur && cur.activity === activity && t - cur.end <= MERGE_GAP_MS) {
            cur.end = t + 60000;
        } else {
            cur = { activity, start: t, end: t + 60000 };
            segments.push(cur);
        }
    }

    const e = where(filter, 'e');
    const a = where(filter, 'a');
    const [events, alerts] = await Promise.all([
        query(`${EVENT_SELECT} WHERE ${e.sql} AND e.created_at >= ? AND e.created_at < ?
               AND e.event_type IN (${TIMELINE_EVENTS.map(() => '?').join(',')}) ORDER BY e.created_at`,
        [e.param, from, to, ...TIMELINE_EVENTS]),
        query(`${ALERT_SELECT} WHERE ${a.sql} AND a.created_at >= ? AND a.created_at < ? ORDER BY a.created_at`,
            [a.param, from, to]),
    ]);

    return {
        from: from.getTime(),
        to: to.getTime(),
        minutes_with_data: rows.length,
        minutes,
        segments,
        events,
        alerts,
    };
}
