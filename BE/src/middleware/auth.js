// Đăng nhập bằng JWT lưu trong cookie httpOnly
import jwt from 'jsonwebtoken';
import { config } from '../config.js';

export const TOKEN_COOKIE = 'fg_token';
const TOKEN_TTL_SEC = 7 * 24 * 3600;
const WS_TOKEN_TTL_SEC = 300;

export function signToken(user) {
    return jwt.sign({ id: user.id, username: user.username, role: user.role }, config.jwtSecret, {
        expiresIn: TOKEN_TTL_SEC,
    });
}

export function signWsToken(user) {
    return jwt.sign({ id: user.id, username: user.username, role: user.role, purpose: 'ws' }, config.jwtSecret, {
        expiresIn: WS_TOKEN_TTL_SEC,
    });
}

export function verifyToken(token) {
    if (!token) {
        return null;
    }
    try {
        const payload = jwt.verify(token, config.jwtSecret);
        return payload?.purpose ? null : payload;
    } catch {
        return null;
    }
}

export function verifyWsToken(token) {
    if (!token) {
        return null;
    }
    try {
        const payload = jwt.verify(token, config.jwtSecret);
        return payload?.purpose === 'ws' ? payload : null;
    } catch {
        return null;
    }
}

function cookieBaseOptions() {
    return { httpOnly: true, sameSite: 'lax', secure: config.cookieSecure };
}

export function setTokenCookie(res, token) {
    res.cookie(TOKEN_COOKIE, token, { ...cookieBaseOptions(), maxAge: TOKEN_TTL_SEC * 1000 });
}

export function clearTokenCookie(res) {
    res.clearCookie(TOKEN_COOKIE, cookieBaseOptions());
}

export function requireAuth(req, res, next) {
    const user = verifyToken(req.cookies?.[TOKEN_COOKIE]);
    if (!user) {
        return res.status(401).json({ error: 'Chưa đăng nhập' });
    }
    req.user = user;
    return next();
}

export function requireRole(...roles) {
    return (req, res, next) => {
        if (!req.user || !roles.includes(req.user.role)) {
            return res.status(403).json({ error: 'Không có quyền' });
        }
        return next();
    };
}
