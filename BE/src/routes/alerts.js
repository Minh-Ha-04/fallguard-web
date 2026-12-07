// Cảnh báo: danh sách có lọc, đang mở, đánh dấu đã xử lý, tắt còi
import { Router } from 'express';
import { query } from '../db/pool.js';
import { ALERT_SELECT, getAlert } from '../services/deviceService.js';
import { resolveAlert, deviceAlertNumber } from '../services/alertService.js';
import { sendCommand } from '../mqtt/commands.js';
import { pageOf, idParam } from './util.js';

const router = Router();

// ?from=YYYY-MM-DD&to=YYYY-MM-DD&wearer_id=&device_id=&type=fall|sos&resolved=0|1&page=&pageSize=
router.get('/', async (req, res) => {
    const where = [];
    const params = [];
    if (req.query.from) {
        where.push('a.created_at >= ?');
        params.push(`${req.query.from} 00:00:00`);
    }
    if (req.query.to) {
        where.push('a.created_at <= ?');
        params.push(`${req.query.to} 23:59:59`);
    }
    if (req.query.wearer_id) {
        where.push('a.wearer_id = ?');
        params.push(Number(req.query.wearer_id));
    }
    if (req.query.device_id) {
        where.push('a.device_id = ?');
        params.push(String(req.query.device_id));
    }
    if (req.query.type === 'fall' || req.query.type === 'sos') {
        where.push('a.alert_type = ?');
        params.push(req.query.type);
    }
    if (req.query.resolved === '0' || req.query.resolved === '1') {
        where.push('a.is_resolved = ?');
        params.push(Number(req.query.resolved));
    }
    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const { pageSize, offset, page } = pageOf(req);
    const [{ total }] = await query(`SELECT COUNT(*) AS total FROM alerts a ${w}`, params);
    const items = await query(`${ALERT_SELECT} ${w} ORDER BY a.created_at DESC, a.id DESC LIMIT ? OFFSET ?`,
        [...params, pageSize, offset]);
    res.json({ items, total, page, pageSize });
});

// Số liệu cho đầu trang Cảnh báo (toàn bộ bảng): chưa xử lý, ngã, SOS, hôm nay (trang Tổng quan); bảng theo người đeo 30 ngày.
router.get('/summary', async (req, res) => {
    const [[a], byWearer] = await Promise.all([
        query(`SELECT COUNT(*) AS total, SUM(alert_type = 'fall') AS fall, SUM(alert_type = 'sos') AS sos,
                      SUM(is_resolved = 0) AS open, SUM(created_at >= CURDATE()) AS today
               FROM alerts`),
        query(`SELECT a.wearer_id, w.full_name AS wearer_name, SUM(a.alert_type = 'fall') AS fall,
                      SUM(a.alert_type = 'sos') AS sos, SUM(a.is_resolved = 0) AS open, MAX(a.created_at) AS last_at
               FROM alerts a JOIN wearers w ON w.id = a.wearer_id
               WHERE a.created_at >= CURDATE() - INTERVAL 29 DAY
               GROUP BY a.wearer_id, w.full_name ORDER BY (SUM(a.alert_type = 'fall') + SUM(a.alert_type = 'sos')) DESC`),
    ]);
    res.json({
        total: Number(a.total) || 0,
        fall: Number(a.fall) || 0,
        sos: Number(a.sos) || 0,
        open: Number(a.open) || 0,
        today: Number(a.today) || 0,
        by_wearer: byWearer.map((r) => ({ ...r, fall: Number(r.fall), sos: Number(r.sos), open: Number(r.open) })),
    });
});

router.get('/active', async (req, res) => {
    res.json(await query(`${ALERT_SELECT} WHERE a.is_resolved = 0 ORDER BY a.created_at DESC`));
});

router.post('/:id/resolve', async (req, res) => {
    const alert = await resolveAlert(idParam.parse(req.params.id));
    if (!alert) {
        return res.status(404).json({ error: 'Không tìm thấy cảnh báo' });
    }
    return res.json(alert);
});

router.post('/:id/siren-off', async (req, res) => {
    const id = idParam.parse(req.params.id);
    const alert = await getAlert(id);
    if (!alert) {
        return res.status(404).json({ error: 'Không tìm thấy cảnh báo' });
    }
    // n = 0: thiết bị tắt còi đang kêu bất kể của cảnh báo nào (khi backend khởi động lại thì không còn biết n)
    await sendCommand(alert.device_id, 'siren_off', { n: deviceAlertNumber(id), by: 'web' });
    return res.json({ ok: true });
});

export default router;
