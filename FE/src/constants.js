// Nhãn tiếng Việt và màu dùng chung

// 5 lớp của mô hình (thứ tự giống firmware / notebook)
export const CLASSES = [
    { key: 'Walk', vi: 'Đi bộ', color: '#1677ff' },
    { key: 'Run', vi: 'Chạy', color: '#722ed1' },
    { key: 'Idle', vi: 'Idle', color: '#52c41a' },
    { key: 'Trans', vi: 'Chuyển tư thế', color: '#fa8c16' },
    { key: 'Fall', vi: 'Ngã', color: '#f5222d' },
];

export function classOf(label) {
    return CLASSES.find((c) => c.key === label) || { key: label, vi: label || '—', color: '#8c8c8c' };
}

export const ALERT_TYPE = {
    fall: { vi: 'Ngã', color: 'red' },
    sos: { vi: 'SOS', color: 'volcano' },
};

export const EVENT_TYPE = {
    online: { vi: 'Trực tuyến', color: 'green' },
    offline: { vi: 'Mất kết nối', color: 'default' },
    boot: { vi: 'Khởi động', color: 'blue' },
    siren_off: { vi: 'Tắt còi', color: 'purple' },
    ota_ok: { vi: 'OTA thành công', color: 'geekblue' },
    ota_fail: { vi: 'OTA lỗi', color: 'magenta' },
};

export const STALE_MS = 3000;   // không có telemetry mới sau 3 s → coi như mất dữ liệu

export function fmtTime(t) {
    if (!t) {
        return '—';
    }
    return new Date(t).toLocaleString('vi-VN');
}

// 3725 giây → "1 giờ 2 phút"; 75 → "1 phút 15 giây"
export function fmtDuration(sec) {
    const s = Math.max(0, Math.round(Number(sec) || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    if (h > 0) {
        return `${h} giờ ${m} phút`;
    }
    if (m > 0) {
        return s % 60 ? `${m} phút ${s % 60} giây` : `${m} phút`;
    }
    return `${s % 60} giây`;
}

// Màu trục x / y / z trên biểu đồ
export const AXIS_COLORS = ['#e03131', '#2f9e44', '#1971c2'];
