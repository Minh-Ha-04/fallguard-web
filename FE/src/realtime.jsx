// Dữ liệu thời gian thực qua Socket.IO: trạng thái thiết bị, cảnh báo đang mở, sự kiện mới.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { api } from './api.js';
import { startAlarmSound, systemNotify } from './sound.js';

const SOCKET_URL = (import.meta.env.VITE_SOCKET_URL || '').replace(/\/$/, '');
const RealtimeContext = createContext(null);

export function RealtimeProvider({ children }) {
    const [devices, setDevices] = useState({});          // device_id → bản ghi DB + online/status/telemetry
    const [activeAlerts, setActiveAlerts] = useState([]); // cảnh báo chưa xử lý, mới nhất trước
    const [connected, setConnected] = useState(false);
    const [alarmOpen, setAlarmOpen] = useState(false);    // modal cảnh báo đang mở
    const [muted, setMuted] = useState(false);            // đã bấm "Tắt âm báo" cho các cảnh báo hiện có
    const devicesRef = useRef(devices);
    devicesRef.current = devices;
    const socketRef = useRef(null);
    const extraRef = useRef(new Map());          // tên sự kiện → các hàm nghe thêm (subscribe)

    const reloadDevices = useCallback(async () => {
        const r = await api.get('/devices');
        setDevices((old) => {
            const next = {};
            for (const d of r.data) {
                // giữ telemetry mới nhất từ socket nếu REST trả về bản cũ hơn
                const prev = old[d.device_id];
                next[d.device_id] = { ...d, telemetry: prev?.telemetry || d.telemetry };
            }
            return next;
        });
    }, []);

    const reloadAlerts = useCallback(async () => {
        const r = await api.get('/alerts/active');
        setActiveAlerts(r.data);
        if (r.data.length) {
            setAlarmOpen(true);
        }
    }, []);

    const raise = useCallback((alert, title) => {
        setMuted(false);
        setAlarmOpen(true);
        startAlarmSound();
        const who = alert.wearer_name || `thiết bị ${alert.device_id}`;
        systemNotify(title, `${who} – ${alert.alert_type === 'sos' ? 'bấm SOS' : 'phát hiện ngã'}`);
    }, []);

    useEffect(() => {
        reloadDevices().catch(() => {});
        reloadAlerts().catch(() => {});
        const socketOpts = { withCredentials: true };
        if (SOCKET_URL) {
            socketOpts.auth = (cb) => {
                api.get('/auth/ws-token').then((r) => cb({ token: r.data.token })).catch(() => cb({}));
            };
        }
        const socket = SOCKET_URL ? io(SOCKET_URL, socketOpts) : io(socketOpts);
        socketRef.current = socket;
        socket.onAny((name, payload) => extraRef.current.get(name)?.forEach((h) => h(payload)));
        socket.on('connect', () => setConnected(true));
        socket.on('disconnect', () => setConnected(false));
        socket.on('snapshot', (list) => {
            setDevices((old) => {
                const next = { ...old };
                for (const v of list) {
                    next[v.device_id] = { ...(old[v.device_id] || { device_id: v.device_id }), ...v };
                }
                return next;
            });
        });
        socket.on('telemetry', (t) => {
            setDevices((old) => {
                const prev = old[t.device_id] || { device_id: t.device_id };
                return { ...old, [t.device_id]: { ...prev, online: true, telemetry: t } };
            });
        });
        socket.on('device:update', (v) => {
            if (!devicesRef.current[v.device_id]) {
                reloadDevices().catch(() => {});            // thiết bị mới → lấy bản ghi DB đầy đủ
            }
            setDevices((old) => ({ ...old, [v.device_id]: { ...(old[v.device_id] || {}), ...v } }));
        });
        socket.on('alert:new', (a) => {
            setActiveAlerts((old) => [a, ...old.filter((x) => x.id !== a.id)]);
            raise(a, a.alert_type === 'sos' ? 'SOS – CẦN HỖ TRỢ' : 'PHÁT HIỆN NGÃ');
        });
        socket.on('alert:remind', (a) => {
            setActiveAlerts((old) => (old.some((x) => x.id === a.id) ? old : [a, ...old]));
            raise(a, 'Cảnh báo CHƯA ĐƯỢC XỬ LÝ');
        });
        socket.on('alert:update', (a) => {
            setActiveAlerts((old) => (a.is_resolved ? old.filter((x) => x.id !== a.id)
                : old.map((x) => (x.id === a.id ? a : x))));
        });
        return () => {
            socketRef.current = null;
            socket.disconnect();
        };
    }, [reloadDevices, reloadAlerts, raise]);

    // Nghe thêm 1 sự kiện socket (vd "raw" khi đang mở tab Thu thập dữ liệu); trả hàm huỷ.
    // Đăng ký vào bảng riêng (không gắn thẳng vào socket) để gọi được cả trước khi socket tạo xong.
    const subscribe = useCallback((name, handler) => {
        const map = extraRef.current;
        if (!map.has(name)) {
            map.set(name, new Set());
        }
        map.get(name).add(handler);
        return () => map.get(name)?.delete(handler);
    }, []);

    const value = useMemo(() => ({
        devices, activeAlerts, connected, reloadDevices, reloadAlerts,
        alarmOpen, setAlarmOpen, muted, setMuted, subscribe,
    }), [devices, activeAlerts, connected, reloadDevices, reloadAlerts, alarmOpen, muted, subscribe]);

    return <RealtimeContext.Provider value={value}>{children}</RealtimeContext.Provider>;
}

export function useRealtime() {
    return useContext(RealtimeContext);
}
