// Cấu hình đọc từ file .env (xem .env.example)
import 'dotenv/config';
import crypto from 'node:crypto';

function num(name, def) {
    const v = Number(process.env[name]);
    return Number.isFinite(v) && process.env[name] !== '' ? v : def;
}

function buildDbSsl() {
    if (process.env.DB_SSL !== 'true') {
        return undefined;
    }
    const ssl = {
        minVersion: 'TLSv1.2',
        rejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED !== 'false',
    };
    if (process.env.DB_CA_PEM) {
        ssl.ca = process.env.DB_CA_PEM.trim().replace(/^["']|["']$/g, '').replace(/\\n/g, '\n');
    }
    return ssl;
}

const isProd = process.env.NODE_ENV === 'production';
const port = num('PORT', 4000);
const publicUrl = (process.env.PUBLIC_URL || `http://localhost:${port}`).replace(/\/$/, '');
const corsOrigins = (process.env.CORS_ORIGIN || '').split(',').map((s) => s.trim()).filter(Boolean);

const INSECURE_JWT_DEFAULTS = new Set(['dev-secret-doi-trong-env', 'doi-chuoi-nay-thanh-chuoi-ngau-nhien']);
const rawJwtSecret = (process.env.JWT_SECRET || '').trim();
if (isProd && (!rawJwtSecret || INSECURE_JWT_DEFAULTS.has(rawJwtSecret) || rawJwtSecret.length < 16)) {
    throw new Error('[config] JWT_SECRET phải là chuỗi ngẫu nhiên dài ít nhất 16 ký tự khi chạy production');
}
const jwtSecret = rawJwtSecret || 'dev-secret-doi-trong-env';

export const config = {
    isProd,
    port,
    publicUrl,
    jwtSecret,
    corsOrigins,
    cookieSecure: process.env.COOKIE_SECURE ? process.env.COOKIE_SECURE === 'true' : publicUrl.startsWith('https://'),
    db: {
        host: process.env.DB_HOST || '127.0.0.1',
        port: num('DB_PORT', 3306),
        user: process.env.DB_USER || 'root',
        password: process.env.DB_PASSWORD || '',
        database: process.env.DB_NAME || 'fallguard',
        ssl: buildDbSsl(),
    },
    mqtt: {
        url: process.env.MQTT_URL || 'mqtt://broker.hivemq.com:1883',
        username: process.env.MQTT_USERNAME || undefined,
        password: process.env.MQTT_PASSWORD || undefined,
        rejectUnauthorized: process.env.MQTT_TLS_REJECT_UNAUTHORIZED !== 'false',
        root: process.env.MQTT_TOPIC_ROOT || 'fallguard',
        // Thiếu MQTT_CLIENT_ID thì sinh ngẫu nhiên (khi đó broker không giữ phiên giữa các lần chạy)
        clientId: process.env.MQTT_CLIENT_ID || `fallguard-backend-${crypto.randomBytes(4).toString('hex')}`,
    },
    ota: {
        requireSigned: process.env.OTA_REQUIRE_SIGNATURE ? process.env.OTA_REQUIRE_SIGNATURE === 'true' : isProd,
        urlTtlSec: num('OTA_URL_TTL_SEC', 900),
        signSecret: (process.env.OTA_SIGN_SECRET || '').trim() || jwtSecret,
    },
    ntfy: {
        server: (process.env.NTFY_SERVER || 'https://ntfy.sh').trim().replace(/\/$/, ''),
        topic: (process.env.NTFY_TOPIC || '').trim(),
        token: (process.env.NTFY_TOKEN || '').trim(),
        notifyOffline: process.env.NTFY_NOTIFY_OFFLINE !== 'false',
        webUrl: (process.env.WEB_URL || '').trim().replace(/\/$/, '') || corsOrigins[0] || publicUrl,
    },
    alertRemindSec: num('ALERT_REMIND_SEC', 60),
    // Không nhận tin nào trong khoảng này → coi thiết bị mất kết nối (dự phòng nếu LWT không đến)
    offlineAfterSec: num('OFFLINE_AFTER_SEC', 90),
};
