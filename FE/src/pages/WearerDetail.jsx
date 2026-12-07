// Chi tiết 1 người đeo: Trực tiếp · Lịch sử hoạt động · Cảnh báo. Trực tiếp dùng thiết bị người đó đang đeo.
// Lịch sử và cảnh báo lọc theo người đeo (wearer_id lúc ghi), nên vẫn đúng khi người đó đổi sang thiết bị khác.
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Button, Empty, Spin, Tag } from 'antd';
import { EditOutlined } from '@ant-design/icons';
import { api } from '../api.js';
import { useRealtime } from '../realtime.jsx';
import { ActivityPill, DeviceState, LivePanel, isStale, useNow } from '../components/live.jsx';
import ActivityTimeline from '../components/ActivityTimeline.jsx';
import { Battery, DetailHeader, Panel, SignalBars, WearerAvatar } from '../components/ui.jsx';
import { AlertsTable } from './Alerts.jsx';
import { WearerModal } from './Wearers.jsx';

export default function WearerDetail() {
    const { id } = useParams();
    const navigate = useNavigate();
    const [params, setParams] = useSearchParams();
    const { devices, activeAlerts, reloadDevices } = useRealtime();
    const now = useNow(1000);
    const [wearer, setWearer] = useState(undefined);
    const [editing, setEditing] = useState(null);
    const tab = params.get('tab') || 'live';

    // Thiết bị đang đeo: lấy theo trạng thái thời gian thực (đổi gán ở trang khác cũng cập nhật)
    const device = Object.values(devices).find((d) => String(d.current_wearer_id) === String(id));

    const load = useCallback(async () => {
        try {
            setWearer((await api.get(`/wearers/${id}`)).data);
        } catch {
            setWearer(null);
        }
    }, [id]);

    useEffect(() => { load(); }, [load, device?.device_id, activeAlerts.length]);

    if (wearer === undefined) {
        return <Spin size="large" style={{ display: 'block', margin: 80 }} />;
    }
    if (wearer === null) {
        return (
            <Panel>
                <Empty description="Không tìm thấy người đeo">
                    <Button onClick={() => navigate('/wearers')}>Về danh sách</Button>
                </Empty>
            </Panel>
        );
    }

    const open = activeAlerts.filter((a) => String(a.wearer_id) === String(id));
    const t = device && !isStale(device, now) ? device.telemetry : null;
    const noDevice = <Panel><Empty description="Chưa đeo thiết bị" /></Panel>;
    const content = {
        live: device ? <LivePanel device={device} /> : noDevice,
        activity: <ActivityTimeline url={`/wearers/${id}/activity`} />,
        alerts: <Panel styles={{ body: { padding: 0 } }}><AlertsTable params={{ wearer_id: id }} showWearer={false} /></Panel>,
    };

    return (
        <>
            <DetailHeader
                crumbs={[{ title: 'Người đeo', to: '/wearers' }, { title: wearer.full_name }]}
                avatar={<WearerAvatar id={wearer.id} name={wearer.full_name} size={60} />}
                title={wearer.full_name}
                tags={(
                    <>
                        {open.length > 0 && <Tag color="red" className="blink-red">{open.length} cảnh báo chưa xử lý</Tag>}
                        {device?.telemetry?.rec > 0 && <Tag color="magenta">Đang ghi dữ liệu</Tag>}
                        {device?.telemetry?.siren > 0 && <Tag color="red">Còi đang kêu</Tag>}
                    </>
                )}
                extra={<Button icon={<EditOutlined />} onClick={() => setEditing(wearer)}>Sửa</Button>}
                stats={[
                    {
                        label: 'Thiết bị',
                        value: device ? <Link to={`/devices/${device.device_id}`} className="mono">{device.device_id}</Link> : <span className="muted">Chưa đeo</span>,
                    },
                    { label: 'Kết nối', value: device ? <DeviceState device={device} now={now} /> : '—' },
                    { label: 'Hoạt động', value: <ActivityPill label={t?.label} /> },
                    { label: 'Sóng', value: <SignalBars rssi={device?.online ? device.telemetry?.rssi || device.status?.rssi : null} showText /> },
                    { label: 'Pin', value: device ? <Battery pct={device.battery_pct} /> : '—' },
                    {
                        label: 'Cảnh báo',
                        value: <span>{wearer.alert_count}{wearer.open_alerts > 0 && <Tag color="error" style={{ marginLeft: 8 }}>{wearer.open_alerts} chưa xử lý</Tag>}</span>,
                    },
                ]}
                tab={tab}
                onTab={(k) => setParams(k === 'live' ? {} : { tab: k }, { replace: true })}
                tabs={[
                    { key: 'live', label: 'Trực tiếp' },
                    { key: 'activity', label: 'Lịch sử hoạt động' },
                    { key: 'alerts', label: 'Cảnh báo' },
                ]}
            />
            {content[tab] || content.live}
            <WearerModal wearer={editing} onClose={() => setEditing(null)} onSaved={() => { load(); reloadDevices(); }} />
        </>
    );
}
