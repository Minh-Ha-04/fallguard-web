// Thiết bị: danh sách (kèm trạng thái sống), gán người đeo, gửi lệnh, OTA
import { Router } from 'express';
import { z } from 'zod';
import { pool, query } from '../db/pool.js';
import { requireRole } from '../middleware/auth.js';
import { liveView, forgetLive } from '../services/liveStore.js';
import { sendCommand } from '../mqtt/commands.js';
import { findFirmware, firmwareUrl } from '../services/firmwareStore.js';
import { activityDay } from '../services/historyService.js';
import { RecError, startRecording } from '../services/recorder.js';
import { parseBody } from './util.js';

const router = Router();
const deviceIdRe = /^[A-Za-z0-9_-]{1,32}$/;

const SELECT = `
    SELECT d.device_id, d.firmware_version, d.current_wearer_id, w.full_name AS wearer_name, d.is_active,
           d.battery_pct, d.last_online
    FROM devices d LEFT JOIN wearers w ON w.id = d.current_wearer_id`;

function withLive(row) {
    const live = liveView(row.device_id);
    return { ...row, online: live.online, status: live.status, telemetry: live.telemetry };
}

async function getDevice(id) {
    const rows = await query(`${SELECT} WHERE d.device_id = ?`, [id]);
    return rows[0] ? withLive(rows[0]) : null;
}

router.get('/', async (req, res) => {
    const rows = await query(`${SELECT} ORDER BY d.device_id`);
    res.json(rows.map(withLive));
});

router.get('/:id', async (req, res) => {
    const d = await getDevice(req.params.id);
    if (!d) {
        return res.status(404).json({ error: 'Không tìm thấy thiết bị' });
    }
    return res.json(d);
});

// Thêm tay (thiết bị cũng tự được thêm khi gửi tin lần đầu)
router.post('/', requireRole('admin'), async (req, res) => {
    const body = parseBody(z.object({ device_id: z.string().trim().regex(deviceIdRe, 'mã thiết bị không hợp lệ') }), req, res);
    if (!body) {
        return;
    }
    await query('INSERT IGNORE INTO devices (device_id) VALUES (?)', [body.device_id]);
    res.status(201).json(await getDevice(body.device_id));
});

// Gán / đổi / bỏ người đeo. Mỗi người chỉ đeo 1 thiết bị: gán cho thiết bị này thì gỡ khỏi thiết bị cũ.
router.patch('/:id', async (req, res) => {
    const body = parseBody(z.object({ current_wearer_id: z.coerce.number().int().positive().nullable() }), req, res);
    if (!body) {
        return;
    }
    const conn = await pool.getConnection();
    try {
        await conn.beginTransaction();
        if (body.current_wearer_id !== null) {
            await conn.query('UPDATE devices SET current_wearer_id = NULL WHERE current_wearer_id = ? AND device_id <> ?',
                [body.current_wearer_id, req.params.id]);
        }
        const [r] = await conn.query('UPDATE devices SET current_wearer_id = ? WHERE device_id = ?',
            [body.current_wearer_id, req.params.id]);
        await conn.commit();
        if (r.affectedRows === 0) {
            return res.status(404).json({ error: 'Không tìm thấy thiết bị' });
        }
    } catch (err) {
        await conn.rollback();
        if (err.code === 'ER_NO_REFERENCED_ROW_2') {
            return res.status(400).json({ error: 'Người đeo không tồn tại' });
        }
        throw err;
    } finally {
        conn.release();
    }
    return res.json(await getDevice(req.params.id));
});

router.delete('/:id', requireRole('admin'), async (req, res) => {
    await query('DELETE FROM devices WHERE device_id = ?', [req.params.id]);
    forgetLive(req.params.id);
    res.json({ ok: true });
});

// Lệnh: siren_off, siren_test (mọi nhân viên); reboot (admin)
router.post('/:id/cmd', async (req, res) => {
    const body = parseBody(z.object({ op: z.enum(['siren_off', 'siren_test', 'reboot']) }), req, res);
    if (!body) {
        return;
    }
    if (body.op === 'reboot' && req.user.role !== 'admin') {
        return res.status(403).json({ error: 'Chỉ admin được khởi động lại thiết bị' });
    }
    await sendCommand(req.params.id, body.op, body.op === 'siren_off' ? { n: 0, by: 'web' } : {});
    return res.json({ ok: true });
});

// Thời gian xác nhận ngã của FSM (ms, bội số 500, 0 = báo ngay). Thiết bị lưu NVS và báo lại trong telemetry (confirm_ms)
router.post('/:id/fsm', requireRole('admin'), async (req, res) => {
    const body = parseBody(z.object({ confirm_ms: z.number().int().min(0).max(30000).multipleOf(500) }), req, res);
    if (!body) {
        return;
    }
    await sendCommand(req.params.id, 'fsm_set', { confirm_ms: body.confirm_ms });
    return res.json({ ok: true });
});

// OTA: gửi lệnh tải bản firmware đã tải lên
router.post('/:id/ota', requireRole('admin'), async (req, res) => {
    const body = parseBody(z.object({ file: z.string().min(1) }), req, res);
    if (!body) {
        return;
    }
    const fw = await findFirmware(body.file);
    if (!fw) {
        return res.status(404).json({ error: 'Không tìm thấy file firmware' });
    }
    // sha256 = mã băm ảnh gắn cuối file (firmware tự kiểm); rỗng = không kiểm
    await sendCommand(req.params.id, 'ota', { url: firmwareUrl(fw.file), sha256: fw.image_sha256 || '', version: fw.version });
    return res.json({ ok: true, url: firmwareUrl(fw.file) });
});

// Lịch sử hoạt động 1 ngày: ?date=YYYY-MM-DD (mặc định hôm nay)
router.get('/:id/activity', async (req, res) => {
    res.json(await activityDay({ device_id: req.params.id }, req.query.date));
});

// Bắt đầu thu thập dữ liệu 100 Hz; label = nhãn người ghi tự nhập
router.post('/:id/recordings', async (req, res) => {
    const body = parseBody(z.object({ label: z.string().trim().max(50).nullable().optional() }), req, res);
    if (!body) {
        return;
    }
    try {
        return res.status(201).json(await startRecording(req.params.id, body.label || null));
    } catch (err) {
        if (err instanceof RecError) {
            return res.status(err.status).json({ error: err.message });
        }
        throw err;
    }
});

export default router;
