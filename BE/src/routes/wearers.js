// Người đeo thiết bị
import { Router } from 'express';
import { z } from 'zod';
import { query } from '../db/pool.js';
import { activityDay } from '../services/historyService.js';
import { parseBody, idParam } from './util.js';

const router = Router();

const wearerBody = z.object({
    full_name: z.string().trim().min(1).max(100),
});

const SELECT = `
    SELECT w.id, w.full_name, d.device_id,
           (SELECT COUNT(*) FROM alerts a WHERE a.wearer_id = w.id) AS alert_count,
           (SELECT COUNT(*) FROM alerts a WHERE a.wearer_id = w.id AND a.is_resolved = 0) AS open_alerts
    FROM wearers w LEFT JOIN devices d ON d.current_wearer_id = w.id`;

router.get('/', async (req, res) => {
    res.json(await query(`${SELECT} ORDER BY w.full_name`));
});

router.get('/:id', async (req, res) => {
    const rows = await query(`${SELECT} WHERE w.id = ?`, [idParam.parse(req.params.id)]);
    if (!rows[0]) {
        return res.status(404).json({ error: 'Không tìm thấy người đeo' });
    }
    return res.json(rows[0]);
});

router.get('/:id/activity', async (req, res) => {
    res.json(await activityDay({ wearer_id: idParam.parse(req.params.id) }, req.query.date));
});

router.post('/', async (req, res) => {
    const body = parseBody(wearerBody, req, res);
    if (!body) {
        return;
    }
    const r = await query('INSERT INTO wearers (full_name) VALUES (?)', [body.full_name]);
    res.status(201).json({ id: r.insertId, ...body });
});

router.patch('/:id', async (req, res) => {
    const body = parseBody(wearerBody, req, res);
    if (!body) {
        return;
    }
    await query('UPDATE wearers SET full_name = ? WHERE id = ?', [body.full_name, idParam.parse(req.params.id)]);
    res.json({ ok: true });
});

router.delete('/:id', async (req, res) => {
    // Thiết bị đang đeo tự về "chưa gán"; cảnh báo / sự kiện cũ giữ lại (wearer_id = NULL)
    await query('DELETE FROM wearers WHERE id = ?', [idParam.parse(req.params.id)]);
    res.json({ ok: true });
});

export default router;
