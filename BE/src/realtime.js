// Socket.IO: đẩy dữ liệu thời gian thực xuống trình duyệt. Chỉ người đã đăng nhập (cookie JWT) mới kết nối được.
// Viện dưỡng lão: mọi nhân viên đều xem được mọi thiết bị, nên phát chung cho tất cả.
import { Server } from 'socket.io';
import { config } from './config.js';
import { verifyToken, verifyWsToken, TOKEN_COOKIE } from './middleware/auth.js';

let io = null;

function readCookie(header, name) {
    for (const part of (header || '').split(';')) {
        const [k, ...v] = part.trim().split('=');
        if (k === name) {
            return decodeURIComponent(v.join('='));
        }
    }
    return null;
}

export function initRealtime(httpServer, getSnapshot) {
    const opts = {};
    if (config.corsOrigins.length > 0) {
        opts.cors = { origin: config.corsOrigins, credentials: true };
    }
    io = new Server(httpServer, opts);
    io.use((socket, next) => {
        const wsUser = verifyWsToken(socket.handshake.auth?.token);
        const cookieUser = verifyToken(readCookie(socket.handshake.headers.cookie, TOKEN_COOKIE));
        const user = wsUser || cookieUser;
        if (!user) {
            return next(new Error('unauthorized'));
        }
        socket.data.user = user;
        return next();
    });
    io.on('connection', (socket) => {
        // Gửi ngay trạng thái mới nhất của mọi thiết bị để trang không phải chờ 0,5 s
        socket.emit('snapshot', getSnapshot());
    });
    return io;
}

// Các sự kiện phát: telemetry, device:update, alert:new, alert:update, alert:remind, event:new
export function emit(name, payload) {
    if (io) {
        io.emit(name, payload);
    }
}
