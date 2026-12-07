// Quản lý người dùng (chỉ admin)
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { query } from '../db/pool.js';
import { requireRole } from '../middleware/auth.js';
import { parseBody, idParam } from './util.js';

const router = Router();
router.use(requireRole('admin'));

const role = z.enum(['admin', 'staff']);

router.get('/', async (req, res) => {
    res.json(await query('SELECT id, username, role FROM users ORDER BY id'));
});

router.post('/', async (req, res) => {
    const body = parseBody(z.object({
        username: z.string().trim().min(3).max(50).regex(/^[A-Za-z0-9_.-]+$/, 'chỉ chữ không dấu, số, _ . -'),
        password: z.string().min(6),
        role,
    }), req, res);
    if (!body) {
        return;
    }
    try {
        const r = await query('INSERT INTO users (username, password_hash, role) VALUES (?, ?, ?)',
            [body.username, await bcrypt.hash(body.password, 10), body.role]);
        return res.status(201).json({ id: r.insertId, username: body.username, role: body.role });
    } catch (err) {
        if (err.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({ error: 'Tên đăng nhập đã tồn tại' });
        }
        throw err;
    }
});

router.patch('/:id', async (req, res) => {
    const id = idParam.parse(req.params.id);
    const body = parseBody(z.object({ password: z.string().min(6).optional(), role: role.optional() }), req, res);
    if (!body) {
        return;
    }
    if (body.role && id === req.user.id && body.role !== 'admin') {
        return res.status(400).json({ error: 'Không tự hạ quyền của chính mình' });
    }
    if (body.role) {
        await query('UPDATE users SET role = ? WHERE id = ?', [body.role, id]);
    }
    if (body.password) {
        await query('UPDATE users SET password_hash = ? WHERE id = ?', [await bcrypt.hash(body.password, 10), id]);
    }
    return res.json({ ok: true });
});

router.delete('/:id', async (req, res) => {
    const id = idParam.parse(req.params.id);
    if (id === req.user.id) {
        return res.status(400).json({ error: 'Không xoá được tài khoản đang đăng nhập' });
    }
    await query('DELETE FROM users WHERE id = ?', [id]);
    return res.json({ ok: true });
});

export default router;
