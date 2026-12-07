// Thông số thiết bị (firmware, mạng, IP, sóng, pin, thời gian chạy, thời gian suy luận) + điều khiển
// (kêu thử, tắt còi, khởi động lại) + thời gian xác nhận ngã + cập nhật firmware qua mạng (OTA).
import { useCallback, useEffect, useState } from 'react';
import { Button, Col, Descriptions, Divider, Empty, Flex, InputNumber, Popconfirm, Row, Select, Tag, Tooltip, Upload, App } from 'antd';
import {
    CloudUploadOutlined, MutedOutlined, PoweroffOutlined, ReloadOutlined, SoundOutlined, UploadOutlined,
} from '@ant-design/icons';
import { api, errMsg } from '../api.js';
import { useAuth } from '../auth.jsx';
import { fmtDuration, fmtTime } from '../constants.js';
import { Battery, Panel, SignalBars } from './ui.jsx';
import { DeviceState, isStale, useNow } from './live.jsx';

function rssiText(rssi) {
    if (!rssi) {
        return '—';
    }
    const [color, text] = rssi >= -60 ? ['green', 'Mạnh'] : rssi >= -75 ? ['gold', 'Trung bình'] : ['red', 'Yếu'];
    return <Flex gap={8} align="center"><SignalBars rssi={rssi} showText /><Tag color={color} style={{ margin: 0 }}>{text}</Tag></Flex>;
}

// Thời gian xác nhận ngã (FSM): sau khi mô hình báo Ngã, theo dõi bấy nhiêu giây rồi mới báo động; 0 = báo ngay.
// Giá trị đang dùng lấy từ telemetry (confirm_ms) – firmware < 1.3.0 không có trường này.
function FsmConfig({ device, telemetry }) {
    const { message } = App.useApp();
    const current = telemetry?.confirm_ms;
    const supported = current != null;
    const [value, setValue] = useState(null);
    const [busy, setBusy] = useState(false);
    const sec = value ?? (supported ? current / 1000 : 4);
    const changed = supported && Math.round(sec * 1000) !== current;

    async function apply() {
        setBusy(true);
        try {
            await api.post(`/devices/${device.device_id}/fsm`, { confirm_ms: Math.round(sec * 2) * 500 });
            message.success('Đã gửi thời gian xác nhận');
        } catch (err) {
            message.error(errMsg(err));
        } finally {
            setBusy(false);
        }
    }

    const disabled = !device.online || !supported;
    const button = <Button type="primary" disabled={disabled || !changed} loading={busy} onClick={sec === 0 ? undefined : apply}>Áp dụng</Button>;
    return (
        <>
            <Flex justify="space-between" align="center" style={{ marginBottom: 10 }}>
                <span className="label">Xác nhận ngã</span>
                {supported ? (
                    <span className="sub">
                        Đang dùng: <b style={{ color: '#101828' }}>{current / 1000} s</b>
                        {current === 0 && <Tag color="orange" style={{ marginLeft: 8, marginRight: 0 }}>Báo ngay</Tag>}
                    </span>
                ) : (
                    <span className="sub">{device.online ? 'Cần firmware ≥ 1.3.0' : 'Thiết bị ngoại tuyến'}</span>
                )}
            </Flex>
            <Flex gap={8}>
                <InputNumber min={0} max={30} step={0.5} precision={1} value={sec} disabled={disabled}
                    onChange={(v) => setValue(v ?? 0)} suffix="giây" style={{ width: 140 }} />
                {sec === 0 && !disabled && changed ? (
                    <Popconfirm title="Bỏ pha xác nhận?" description="Mô hình báo Ngã là hú còi ngay, dễ báo nhầm hơn."
                        okText="Áp dụng" cancelText="Huỷ" onConfirm={apply}>
                        {button}
                    </Popconfirm>
                ) : button}
            </Flex>
            <div className="sub" style={{ marginTop: 8, fontSize: 12.5 }}>
                Sau khi mô hình phát hiện Ngã, theo dõi bấy nhiêu giây xem người đeo có nằm yên không rồi mới báo động. 0 = báo ngay.
            </div>
        </>
    );
}

function Commands({ device, telemetry }) {
    const { user } = useAuth();
    const { message } = App.useApp();
    const [firmware, setFirmware] = useState([]);
    const [fwFile, setFwFile] = useState();
    const [uploading, setUploading] = useState(false);
    const admin = user.role === 'admin';
    const id = device.device_id;

    const loadFirmware = useCallback(() => api.get('/firmware').then((r) => setFirmware(r.data)).catch(() => {}), []);
    useEffect(() => {
        if (admin) {
            loadFirmware();
        }
    }, [admin, loadFirmware]);

    // Tải file .bin lên máy chủ ngay tại đây rồi chọn luôn bản vừa tải
    async function uploadBin(file) {
        const fd = new FormData();
        fd.append('file', file);
        setUploading(true);
        try {
            const r = await api.post('/firmware', fd);
            message.success(`Đã tải lên bản ${r.data.version}`);
            await loadFirmware();
            setFwFile(r.data.file);
        } catch (err) {
            message.error(errMsg(err));
        } finally {
            setUploading(false);
        }
        return false;               // không để Upload tự gửi
    }

    async function cmd(op) {
        try {
            await api.post(`/devices/${id}/cmd`, { op });
            message.success('Đã gửi lệnh');
        } catch (err) {
            message.error(errMsg(err));
        }
    }

    async function ota() {
        try {
            await api.post(`/devices/${id}/ota`, { file: fwFile });
            message.success('Đã gửi lệnh cập nhật');
        } catch (err) {
            message.error(errMsg(err));
        }
    }

    return (
        <Panel title="Điều khiển" style={{ height: '100%' }}>
            <Flex gap={8} wrap>
                <Button icon={<SoundOutlined />} onClick={() => cmd('siren_test')} disabled={!device.online}>Kêu thử còi</Button>
                <Button icon={<MutedOutlined />} onClick={() => cmd('siren_off')} disabled={!device.online}>Tắt còi</Button>
                {admin && (
                    <Popconfirm title="Khởi động lại thiết bị?" okText="Khởi động lại" cancelText="Huỷ" onConfirm={() => cmd('reboot')}>
                        <Button danger icon={<PoweroffOutlined />} disabled={!device.online}>Khởi động lại</Button>
                    </Popconfirm>
                )}
            </Flex>
            {admin && (
                <>
                    <Divider style={{ margin: '20px 0 16px' }} />
                    <FsmConfig device={device} telemetry={telemetry} />
                    <Divider style={{ margin: '20px 0 16px' }} />
                    <div className="label" style={{ marginBottom: 10 }}>Cập nhật firmware</div>
                    <Select placeholder="Chọn phiên bản" style={{ width: '100%', marginBottom: 10 }} value={fwFile} onChange={setFwFile}
                        notFoundContent="Chưa có bản firmware"
                        options={firmware.map((f) => ({ value: f.file, label: `${f.version} · ${(f.size / 1024).toFixed(0)} KB · ${fmtTime(f.uploaded_at)}` }))} />
                    <Flex gap={8} wrap>
                        <Upload accept=".bin" showUploadList={false} beforeUpload={uploadBin}>
                            <Button icon={<UploadOutlined />} loading={uploading}>Tải file .bin</Button>
                        </Upload>
                        <Popconfirm title="Cập nhật firmware?" description="Thiết bị sẽ khởi động lại sau khi tải xong."
                            okText="Cập nhật" cancelText="Huỷ" onConfirm={ota} disabled={!fwFile}>
                            <Button type="primary" icon={<CloudUploadOutlined />} disabled={!fwFile || !device.online}>Cập nhật</Button>
                        </Popconfirm>
                    </Flex>
                </>
            )}
        </Panel>
    );
}

export default function DeviceMetrics({ device, onRefresh }) {
    const now = useNow(1000);
    if (!device) {
        return <Panel><Empty description="Chưa đeo thiết bị" /></Panel>;
    }
    const t = isStale(device, now) ? null : device.telemetry;
    const st = device.status;
    const net = st ? `${st.net === '4g' ? '4G' : st.net === 'wifi' ? 'WiFi' : st.net || '—'} ${st.op || ''}` : '—';
    return (
        <Row gutter={[16, 16]}>
            <Col xs={24} xl={14}>
                <Panel title="Thông số" style={{ height: '100%' }}
                    extra={(
                        <Flex gap={12} align="center">
                            <DeviceState device={device} now={now} />
                            {onRefresh && <Tooltip title="Tải lại"><Button type="text" size="small" icon={<ReloadOutlined />} onClick={onRefresh} /></Tooltip>}
                        </Flex>
                    )}>
                    <Descriptions column={{ xs: 1, md: 2 }} colon={false} styles={{ label: { color: '#667085', width: 150 } }} items={[
                        { key: 'fw', label: 'Firmware', children: device.firmware_version || st?.fw || '—' },
                        { key: 'net', label: 'Mạng', children: net },
                        { key: 'ip', label: 'Địa chỉ IP', children: <span className="mono">{st?.ip || '—'}</span> },
                        { key: 'rssi', label: 'Sóng', children: rssiText(t?.rssi || st?.rssi) },
                        { key: 'bat', label: 'Pin', children: device.battery_pct != null ? <Battery pct={device.battery_pct} /> : 'Chưa đo' },
                        { key: 'up', label: 'Thời gian chạy', children: st?.uptime_s != null ? fmtDuration(st.uptime_s) : '—' },
                        { key: 'lat', label: 'Thời gian suy luận', children: t ? `${Number(t.lat_ms).toFixed(1)} ms` : '—' },
                        { key: 'last', label: 'Trực tuyến lần cuối', children: fmtTime(device.last_online || device.last_seen) },
                    ]} />
                </Panel>
            </Col>
            <Col xs={24} xl={10}>
                <Commands device={device} telemetry={t} />
            </Col>
        </Row>
    );
}
