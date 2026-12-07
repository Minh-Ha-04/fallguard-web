// Phiên thu thập dữ liệu 100 Hz: danh sách, dừng, dữ liệu cho biểu đồ, tải CSV, xoá
import fs from 'node:fs';
import { Router } from 'express';
import { query } from '../db/pool.js';
import { requireRole } from '../middleware/auth.js';
import { REC_SELECT, activeRecording, getRecording, readRecordingData, recordingPath, stopRecording } from '../services/recorder.js';
import { idParam } from './util.js';

const router = Router();

// ?device_id=&wearer_id=  → { items, active }
router.get('/', async (req, res) => {
    const where = [];
    const params = [];
    if (req.query.device_id) {
        where.push('r.device_id = ?');
        params.push(String(req.query.device_id));
    }
    if (req.query.wearer_id) {
        where.push('r.wearer_id = ?');
        params.push(Number(req.query.wearer_id));
    }
    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const items = await query(`${REC_SELECT} ${w} ORDER BY r.started_at DESC, r.id DESC LIMIT 100`, params);
    res.json({ items, active: req.query.device_id ? activeRecording(String(req.query.device_id)) : null });
});

router.post('/:id/stop', async (req, res) => {
    const row = await stopRecording(idParam.parse(req.params.id));
    if (!row) {
        return res.status(404).json({ error: 'Không tìm thấy phiên ghi' });
    }
    return res.json(row);
});

// Dữ liệu cho biểu đồ: rows = [[t_ms, ax, ay, az, gx, gy, gz], ...]
router.get('/:id/data', async (req, res) => {
    const rec = await getRecording(idParam.parse(req.params.id));
    if (!rec) {
        return res.status(404).json({ error: 'Không tìm thấy phiên ghi' });
    }
    const data = readRecordingData(rec.id);
    if (!data) {
        return res.status(404).json({ error: 'Không còn file dữ liệu' });
    }
    return res.json({ recording: rec, ...data });
});

router.get('/:id/csv', async (req, res) => {
    const rec = await getRecording(idParam.parse(req.params.id));
    if (!rec || !fs.existsSync(recordingPath(rec.id))) {
        return res.status(404).json({ error: 'Không còn file dữ liệu' });
    }
    // Tên file tải về: nhãn tự nhập → bỏ dấu, chỉ giữ chữ / số / gạch
    const label = (rec.label || 'rec').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D')
        .replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'rec';
    return res.download(recordingPath(rec.id), `${rec.device_id}_${label}_${rec.id}.csv`);
});

router.delete('/:id', requireRole('admin'), async (req, res) => {
    const rec = await getRecording(idParam.parse(req.params.id));
    if (!rec) {
        return res.json({ ok: true });
    }
    if (!rec.ended_at) {
        return res.status(409).json({ error: 'Phiên đang ghi – bấm Kết thúc trước' });
    }
    await query('DELETE FROM recordings WHERE id = ?', [rec.id]);
    fs.rmSync(recordingPath(rec.id), { force: true });
    return res.json({ ok: true });
});

export default router;
