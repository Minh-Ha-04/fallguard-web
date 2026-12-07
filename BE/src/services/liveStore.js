// Trạng thái "đang sống" của từng thiết bị, chỉ giữ trong RAM (không ghi DB mỗi 0,5 s):
// tin status mới nhất (ip, rssi, mạng...), tin telemetry mới nhất (nhãn, xác suất, tư thế...), lần cuối nhận tin.
const devices = new Map();

export function getLive(id) {
    let d = devices.get(id);
    if (!d) {
        d = { online: false, status: null, telemetry: null, lastSeen: 0, lastDbTouch: 0 };
        devices.set(id, d);
    }
    return d;
}

export function hasLive(id) {
    return devices.has(id);
}

export function forgetLive(id) {
    devices.delete(id);
}

// Dạng gửi cho trình duyệt
export function liveView(id) {
    const d = getLive(id);
    return {
        device_id: id,
        online: d.online,
        last_seen: d.lastSeen || null,
        status: d.status,
        telemetry: d.telemetry,
    };
}

export function allLiveViews() {
    return [...devices.keys()].map(liveView);
}

export function allLiveIds() {
    return [...devices.keys()];
}
