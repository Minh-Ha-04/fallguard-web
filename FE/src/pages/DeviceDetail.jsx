// Chi tiết 1 thiết bị: Trực tiếp · Lịch sử hoạt động · Thông số · Thu thập dữ liệu · Cảnh báo.
// Tab đang mở ghi trên URL (?tab=...) để mở lại đúng chỗ.
import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Avatar, Empty, Tag } from 'antd';
import { MobileOutlined } from '@ant-design/icons';
import { api } from '../api.js';
import { useRealtime } from '../realtime.jsx';
import { ActivityPill, DeviceState, LivePanel, isStale, useNow } from '../components/live.jsx';
import ActivityTimeline from '../components/ActivityTimeline.jsx';
import DeviceMetrics from '../components/DeviceMetrics.jsx';
import Collector from '../components/Collector.jsx';
import { Battery, DetailHeader, Panel, SignalBars } from '../components/ui.jsx';
import { WearerSelect } from './Devices.jsx';
import { AlertsTable } from './Alerts.jsx';

export default function DeviceDetail() {
    const { id } = useParams();
    const [params, setParams] = useSearchParams();
    const { devices, reloadDevices } = useRealtime();
    const now = useNow(1000);
    const [wearers, setWearers] = useState([]);
    const device = devices[id];
    const tab = params.get('tab') || 'live';

    useEffect(() => { api.get('/wearers').then((r) => setWearers(r.data)).catch(() => {}); }, [device?.current_wearer_id]);

    if (!device) {
        return <Panel><Empty description={`Không tìm thấy thiết bị ${id}`} /></Panel>;
    }

    const t = isStale(device, now) ? null : device.telemetry;
    const content = {
        live: <LivePanel device={device} />,
        activity: <ActivityTimeline url={`/devices/${id}/activity`} />,
        metrics: <DeviceMetrics device={device} onRefresh={reloadDevices} />,
        collect: <Collector device={device} />,
        alerts: <Panel styles={{ body: { padding: 0 } }}><AlertsTable params={{ device_id: id }} showDevice={false} /></Panel>,
    };

    return (
        <>
            <DetailHeader
                crumbs={[{ title: 'Thiết bị', to: '/devices' }, { title: id }]}
                avatar={<Avatar size={60} shape="square" icon={<MobileOutlined />}
                    style={{ background: 'linear-gradient(135deg, #e7f3f5, #cfe8ec)', color: '#0b7285', borderRadius: 14 }} />}
                title={<span className="mono">{id}</span>}
                tags={(
                    <>
                        {device.telemetry?.rec > 0 && <Tag color="magenta">Đang ghi dữ liệu</Tag>}
                        {device.telemetry?.siren > 0 && <Tag color="red">Còi đang kêu</Tag>}
                    </>
                )}
                extra={<WearerSelect device={device} wearers={wearers} onChanged={reloadDevices} width={240} />}
                stats={[
                    { label: 'Kết nối', value: <DeviceState device={device} now={now} /> },
                    {
                        label: 'Người đeo',
                        value: device.current_wearer_id
                            ? <Link to={`/wearers/${device.current_wearer_id}`}>{device.wearer_name}</Link>
                            : <span className="muted">Chưa gán</span>,
                    },
                    { label: 'Hoạt động', value: <ActivityPill label={t?.label} /> },
                    { label: 'Sóng', value: <SignalBars rssi={device.online ? device.telemetry?.rssi || device.status?.rssi : null} showText /> },
                    { label: 'Pin', value: <Battery pct={device.battery_pct} /> },
                    { label: 'Firmware', value: device.firmware_version || device.status?.fw || '—' },
                ]}
                tab={tab}
                onTab={(k) => setParams(k === 'live' ? {} : { tab: k }, { replace: true })}
                tabs={[
                    { key: 'live', label: 'Trực tiếp' },
                    { key: 'activity', label: 'Lịch sử hoạt động' },
                    { key: 'metrics', label: 'Thông số' },
                    { key: 'collect', label: 'Thu thập dữ liệu' },
                    { key: 'alerts', label: 'Cảnh báo' },
                ]}
            />
            {content[tab] || content.live}
        </>
    );
}
