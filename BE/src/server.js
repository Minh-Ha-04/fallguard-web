// Backend giám sát té ngã: HiveMQ (MQTT) → MySQL → REST API + Socket.IO cho trang web React
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cookieParser from 'cookie-parser';
import { config } from './config.js';
import { pool } from './db/pool.js';
import { initRealtime } from './realtime.js';
import { requireAuth } from './middleware/auth.js';
import { connectMqtt, mqttConnected } from './mqtt/client.js';
import { handleMessage, startOfflineWatchdog } from './mqtt/ingest.js';
import { loadDevicesIntoLive } from './services/deviceService.js';
import { startReminders } from './services/alertService.js';
import { allLiveViews } from './services/liveStore.js';
import { FIRMWARE_DIR, verifyFirmwareSignature } from './services/firmwareStore.js';
import { flushAll, startTelemetryAggregator } from './services/telemetryAgg.js';
import { closeStaleRecordings } from './services/recorder.js';
import authRoutes from './routes/auth.js';
import userRoutes from './routes/users.js';
import wearerRoutes from './routes/wearers.js';
import deviceRoutes from './routes/devices.js';
import alertRoutes from './routes/alerts.js';
import recordingRoutes from './routes/recordings.js';
import firmwareRoutes from './routes/firmware.js';

const here = path.dirname(fileURLToPath(import.meta.url));

async function main() {
    try {
        await pool.query('SELECT 1 FROM users LIMIT 1');
        await pool.query('SELECT 1 FROM telemetry_minutes LIMIT 1');
        await pool.query('SELECT 1 FROM recordings LIMIT 1');
    } catch (err) {
        const detail = [err.code, err.message].filter(Boolean).join(': ');
        console.error(`[db] Không kết nối được MySQL / chưa có bảng (${detail}).`);
        console.error('     Kiểm tra DB_* trong .env, rồi chạy: npm run db:init (chạy lại được, không mất dữ liệu cũ)');
        process.exit(1);
    }
    const n = await loadDevicesIntoLive();
    await closeStaleRecordings();
    console.log(`[db] MySQL OK, ${n} thiết bị`);

    const app = express();
    app.disable('x-powered-by');
    app.set('trust proxy', 1);
    app.use((req, res, next) => {
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('X-Frame-Options', 'DENY');
        res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
        if (config.corsOrigins.length > 0 && req.headers.origin && config.corsOrigins.includes(req.headers.origin)) {
            res.setHeader('Access-Control-Allow-Origin', req.headers.origin);
            res.setHeader('Access-Control-Allow-Credentials', 'true');
            res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,DELETE,OPTIONS');
            res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
            res.setHeader('Vary', 'Origin');
            if (req.method === 'OPTIONS') {
                return res.sendStatus(204);
            }
        }
        return next();
    });
    app.use(express.json({ limit: '100kb' }));
    app.use(cookieParser());

    app.get('/api/health', (req, res) => res.json({ ok: true, mqtt: mqttConnected() }));
    app.use('/api/auth', authRoutes);
    app.use('/api/users', requireAuth, userRoutes);
    app.use('/api/wearers', requireAuth, wearerRoutes);
    app.use('/api/devices', requireAuth, deviceRoutes);
    app.use('/api/alerts', requireAuth, alertRoutes);
    app.use('/api/recordings', requireAuth, recordingRoutes);
    app.use('/api/firmware', requireAuth, firmwareRoutes);
    app.use('/api', (req, res) => res.status(404).json({ error: 'Không có API này' }));

    // Thiết bị tải firmware OTA ở đây (ký URL ngắn hạn khi OTA_REQUIRE_SIGNATURE bật)
    app.use('/fw', (req, res, next) => {
        let file = '';
        try {
            file = decodeURIComponent(req.path.replace(/^\/+/, ''));
        } catch {
            return res.status(400).json({ error: 'Đường dẫn không hợp lệ' });
        }
        if (!file || file.includes('/') || file.includes('\\') || file.includes('..')) {
            return res.status(400).json({ error: 'Đường dẫn không hợp lệ' });
        }
        if (config.ota.requireSigned && !verifyFirmwareSignature(file, req.query.exp, req.query.sig)) {
            return res.status(403).json({ error: 'Link firmware không hợp lệ hoặc đã hết hạn' });
        }
        return next();
    }, express.static(FIRMWARE_DIR, { index: false }));

    // Bản build của frontend (Web/FE/dist) nếu có: chạy cả hệ thống chỉ bằng backend
    const feDist = path.resolve(here, '../../FE/dist');
    if (fs.existsSync(feDist)) {
        app.use(express.static(feDist));
        app.get(/^(?!\/(api|fw|socket\.io)\/).*/, (req, res) => res.sendFile(path.join(feDist, 'index.html')));
    }

    app.use((err, req, res, next) => {
        if (err?.name === 'ZodError') {
            return res.status(400).json({ error: 'Tham số không hợp lệ' });
        }
        if (err?.code === 'LIMIT_FILE_SIZE') {
            return res.status(400).json({ error: 'File quá lớn so với phân vùng OTA (1,875 MB)' });
        }
        console.error('[http]', err);
        return res.status(500).json({ error: config.isProd ? 'Lỗi máy chủ' : (err?.message || 'Lỗi máy chủ') });
    });

    const server = http.createServer(app);
    initRealtime(server, allLiveViews);
    connectMqtt(handleMessage);
    startOfflineWatchdog();
    startReminders();
    startTelemetryAggregator();
    // Tắt backend (Ctrl+C / node --watch khởi động lại) → ghi nốt các phút telemetry đang gom
    for (const sig of ['SIGINT', 'SIGTERM']) {
        process.once(sig, () => {
            flushAll().finally(() => process.exit(0));
            setTimeout(() => process.exit(0), 2000).unref();
        });
    }
    server.listen(config.port, () => {
        console.log(`[http] Backend chạy tại http://localhost:${config.port} (thiết bị tải OTA qua ${config.publicUrl})`);
    });
}

main();
