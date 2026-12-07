// Kênh thông báo đẩy lên điện thoại qua ntfy (https://ntfy.sh). Chỉ gửi khi có NTFY_TOPIC.
import { config } from '../config.js';

const TIMEOUT_MS = 8000;

function fmtTime(v) {
    const d = v ? new Date(v) : new Date();
    if (Number.isNaN(d.getTime())) {
        return '';
    }
    return d.toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour12: false });
}

function buildPayload(kind, data) {
    const { topic, webUrl, notifyOffline } = config.ntfy;
    const click = webUrl && /^https?:\/\//i.test(webUrl) ? webUrl : undefined;
    const who = data.wearer_name || 'Chưa gán người đeo';

    if (kind === 'alert') {
        const isSos = data.alert_type === 'sos';
        const conf = !isSos && data.confidence != null ? ` (${Math.round(Number(data.confidence) * 100)}%)` : '';
        return {
            topic,
            title: isSos ? `KHẨN CẤP SOS: ${who}` : `PHÁT HIỆN TÉ NGÃ: ${who}`,
            message: `Thiết bị ${data.device_id}${conf} lúc ${fmtTime(data.created_at)}`,
            priority: 5,
            tags: isSos ? ['rotating_light', 'sos'] : ['rotating_light', 'warning'],
            ...(click ? { click } : {}),
        };
    }

    if (kind === 'remind') {
        const kindText = data.alert_type === 'sos' ? 'SOS' : 'Té ngã';
        return {
            topic,
            title: `NHẮC LẠI #${data.id}: ${who} chưa xử lý`,
            message: `Cảnh báo ${kindText} trên thiết bị ${data.device_id} lúc ${fmtTime(data.created_at)}`,
            priority: 4,
            tags: ['alarm_clock', 'warning'],
            ...(click ? { click } : {}),
        };
    }

    if (kind === 'offline') {
        if (!notifyOffline) {
            return null;
        }
        return {
            topic,
            title: `Mất kết nối: ${data.device_id}`,
            message: `Thiết bị ${data.device_id} ngoại tuyến lúc ${fmtTime()}`,
            priority: 3,
            tags: ['electric_plug'],
            ...(click ? { click } : {}),
        };
    }

    return null;
}

export const ntfyChannel = {
    name: 'ntfy',
    async send(kind, data) {
        const { server, topic, token } = config.ntfy;
        if (!topic) {
            return;
        }
        const payload = buildPayload(kind, data);
        if (!payload) {
            return;
        }
        const headers = { 'Content-Type': 'application/json' };
        if (token) {
            headers.Authorization = `Bearer ${token}`;
        }
        const res = await fetch(server, {
            method: 'POST',
            headers,
            body: JSON.stringify(payload),
            signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        if (!res.ok) {
            const body = await res.text().catch(() => '');
            throw new Error(`HTTP ${res.status}${body ? `: ${body.slice(0, 200)}` : ''}`);
        }
    },
};
