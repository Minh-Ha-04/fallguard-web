// Đăng nhập / đăng xuất / thông tin người dùng hiện tại / đổi mật khẩu
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { query } from '../db/pool.js';
import { requireAuth, signToken, signWsToken, setTokenCookie, clearTokenCookie } from '../middleware/auth.js';
import { parseBody } from './util.js';

const router = Router();

// Giới hạn số lần đăng nhập sai theo IP (chống dò mật khẩu khi mở ra Internet)
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_FAILS = 10;
const loginFails = new Map();

function getFailEntry(ip) {
    const now = Date.now();
    const cur = loginFails.get(ip);
    if (!cur || cur.resetAt <= now) {
        if (cur) loginFails.delete(ip);
        return null;
    }
    return cur;
}

function recordLoginFail(ip) {
    const now = Date.now();
    if (loginFails.size > 5000) {
        for (const [k, v] of loginFails) {
            if (v.resetAt <= now) loginFails.delete(k);
        }
    }
    const cur = getFailEntry(ip);
    if (cur) {
        cur.count += 1;
    } else {
        loginFails.set(ip, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
    }
}

router.post('/login', async (req, res) => {
    const ip = req.ip || 'unknown';
    const fail = getFailEntry(ip);
    if (fail && fail.count >= LOGIN_MAX_FAILS) {
        return res.status(429).json({ error: 'Thử đăng nhập quá nhiều lần, vui lòng đợi vài phút' });
    }
    const body = parseBody(z.object({ username: z.string().min(1), password: z.string().min(1) }), req, res);
    if (!body) {
        return;
    }
    const rows = await query('SELECT id, username, password_hash, role FROM users WHERE username = ?', [body.username]);
    const user = rows[0];
    if (!user || !(await bcrypt.compare(body.password, user.password_hash))) {
        recordLoginFail(ip);
        return res.status(401).json({ error: 'Sai tên đăng nhập hoặc mật khẩu' });
    }
    loginFails.delete(ip);
    setTokenCookie(res, signToken(user));
    return res.json({ id: user.id, username: user.username, role: user.role });
});

router.post('/logout', (req, res) => {
    clearTokenCookie(res);
    res.json({ ok: true });
});

router.get('/me', requireAuth, (req, res) => {
    res.json({ id: req.user.id, username: req.user.username, role: req.user.role });
});

// Token ngắn hạn (5 phút) để Frontend kết nối Socket.IO trực tiếp sang backend (khác domain Vercel ↔ Render)
router.get('/ws-token', requireAuth, (req, res) => {
    res.json({ token: signWsToken(req.user) });
});

router.post('/change-password', requireAuth, async (req, res) => {
    const body = parseBody(z.object({ old_password: z.string().min(1), new_password: z.string().min(6) }), req, res);
    if (!body) {
        return;
    }
    const rows = await query('SELECT password_hash FROM users WHERE id = ?', [req.user.id]);
    if (!rows[0] || !(await bcrypt.compare(body.old_password, rows[0].password_hash))) {
        return res.status(400).json({ error: 'Mật khẩu cũ không đúng' });
    }
    await query('UPDATE users SET password_hash = ? WHERE id = ?', [await bcrypt.hash(body.new_password, 10), req.user.id]);
    return res.json({ ok: true });
});

export default router;
