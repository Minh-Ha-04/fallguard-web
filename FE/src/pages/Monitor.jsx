// Trang Tổng quan: số liệu nhanh + lưới thẻ mỗi thiết bị / người đeo, cập nhật thời gian thực.
// Thẻ có cảnh báo chưa xử lý xếp đầu, viền đỏ nhấp nháy. Bấm thẻ → chi tiết người đeo (thẻ chưa gán → chi tiết thiết bị).
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Col, Empty, Flex, Input, Row, Segmented, Tag } from 'antd';
import { BellOutlined, SearchOutlined, TeamOutlined, WifiOutlined } from '@ant-design/icons';
import { useRealtime } from '../realtime.jsx';
import { api } from '../api.js';
import { ALERT_TYPE, classOf } from '../constants.js';
import { ActivityPill, DeviceState, FsmProgress, ProbStrip, ago, confidenceOf, isStale, useNow } from '../components/live.jsx';
import { Battery, PageHeader, Panel, SignalBars, StatTile, WearerAvatar } from '../components/ui.jsx';

function PersonCard({ wearerId, name, device, alert, now, onClick }) {
    const stale = isStale(device, now);
    const t = stale ? null : device?.telemetry;
    const conf = confidenceOf(t);
    const accent = alert ? '#f04438' : !device.online ? '#d0d5dd' : stale ? '#f79009' : classOf(t?.label).color;
    const flags = t?.fsm === 'CONFIRMING' || t?.siren > 0 || t?.rec > 0;
    return (
        <Panel className={`person-card panel-hover ${alert ? 'card-alert blink-red' : ''}`} onClick={onClick}
            style={{ height: '100%' }} styles={{ body: { padding: 0, height: '100%', display: 'flex', flexDirection: 'column' } }}>
            <span className="accent" style={{ background: accent }} />
            <Flex vertical gap={14} style={{ padding: '18px 18px 16px 22px', flex: 1 }}>
                <Flex align="center" gap={12}>
                    <WearerAvatar id={wearerId || 0} name={name || '?'} size={44} />
                    <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontSize: 15.5, fontWeight: 650, color: '#101828', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {name || <span className="muted">Chưa gán người đeo</span>}
                        </div>
                        <div className="sub mono" style={{ fontSize: 12 }}>{device.device_id}</div>
                    </div>
                    <DeviceState device={device} now={now} />
                </Flex>
                {alert && (
                    <Tag color="red" icon={<BellOutlined />} style={{ fontSize: 14, padding: '4px 10px', margin: 0, alignSelf: 'flex-start', fontWeight: 600 }}>
                        {ALERT_TYPE[alert.alert_type]?.vi} · chưa xử lý
                    </Tag>
                )}
                <Flex align="center" justify="space-between" gap={8} wrap>
                    <ActivityPill label={t?.label} size={15} />
                    {conf != null && <span className="sub">{conf}%</span>}
                </Flex>
                <ProbStrip p={t?.p} />
                {flags && (
                    <Flex gap={6} wrap align="center">
                        <FsmProgress telemetry={t} />
                        {t?.siren > 0 && <Tag color="red" style={{ margin: 0 }}>Còi đang kêu</Tag>}
                        {t?.rec > 0 && <Tag color="magenta" style={{ margin: 0 }}>Đang ghi dữ liệu</Tag>}
                    </Flex>
                )}
            </Flex>
            <div className="person-foot">
                <span>{ago(device.telemetry?.rx_ms || device.last_seen || (device.last_online && new Date(device.last_online).getTime()), now)}</span>
                <Flex align="center" gap={12}>
                    {device.battery_pct != null && <Battery pct={device.battery_pct} />}
                    <SignalBars rssi={device.online ? device.telemetry?.rssi || device.status?.rssi : null} />
                </Flex>
            </div>
        </Panel>
    );
}

export default function Monitor() {
    const { devices, activeAlerts, setAlarmOpen } = useRealtime();
    const navigate = useNavigate();
    const now = useNow(1000);
    const [wearerCount, setWearerCount] = useState(0);
    const [today, setToday] = useState(null);
    const [filter, setFilter] = useState('all');
    const [search, setSearch] = useState('');

    // Chỉ tải lại số người đeo khi việc gán thiết bị thay đổi (không phải mỗi tin telemetry 0,5 s)
    const assignKey = Object.values(devices).map((d) => `${d.device_id}:${d.current_wearer_id ?? ''}`).sort().join(',');
    useEffect(() => {
        api.get('/wearers').then((r) => setWearerCount(r.data.length)).catch(() => {});
    }, [assignKey]);
    useEffect(() => {
        api.get('/alerts/summary').then((r) => setToday(r.data.today)).catch(() => {});
    }, [activeAlerts.length]);

    const list = Object.values(devices);
    const alertOf = (id) => activeAlerts.find((a) => a.device_id === id);
    const online = list.filter((d) => d.online).length;
    const wearing = list.filter((d) => d.current_wearer_id).length;
    const q = search.trim().toLowerCase();

    const cards = list
        .map((d) => ({ d, alert: alertOf(d.device_id), name: d.wearer_name || '' }))
        .filter(({ d, alert, name }) => {
            if (q && !name.toLowerCase().includes(q) && !d.device_id.toLowerCase().includes(q)) {
                return false;
            }
            if (filter === 'alert') return Boolean(alert);
            if (filter === 'offline') return !d.online || isStale(d, now);
            return true;
        })
        .sort((a, b) => Number(Boolean(b.alert)) - Number(Boolean(a.alert))
            || Number(Boolean(b.d.current_wearer_id)) - Number(Boolean(a.d.current_wearer_id))
            || Number(b.d.online) - Number(a.d.online)
            || a.name.localeCompare(b.name));

    return (
        <>
            <PageHeader title="Tổng quan" />
            <Row gutter={[16, 16]} style={{ marginBottom: 24 }}>
                <Col xs={24} md={8}>
                    <StatTile icon={<BellOutlined />} color="#f04438" danger title="Cảnh báo chưa xử lý" value={activeAlerts.length}
                        foot={today == null ? '—' : `${today} cảnh báo hôm nay`}
                        onClick={activeAlerts.length ? () => setAlarmOpen(true) : () => navigate('/alerts')} />
                </Col>
                <Col xs={24} md={8}>
                    <StatTile icon={<TeamOutlined />} title="Đang đeo thiết bị" value={wearing} suffix={`/ ${wearerCount}`}
                        foot={wearerCount > wearing ? `${wearerCount - wearing} người chưa đeo` : 'Tất cả đã đeo'}
                        onClick={() => navigate('/wearers')} />
                </Col>
                <Col xs={24} md={8}>
                    <StatTile icon={<WifiOutlined />} color="#12b76a" title="Thiết bị trực tuyến" value={online} suffix={`/ ${list.length}`}
                        foot={list.length > online ? `${list.length - online} ngoại tuyến` : 'Tất cả trực tuyến'}
                        onClick={() => navigate('/devices')} />
                </Col>
            </Row>

            <Flex justify="space-between" align="center" wrap gap={12} style={{ marginBottom: 16 }}>
                <Segmented value={filter} onChange={setFilter} options={[
                    { label: `Tất cả (${list.length})`, value: 'all' },
                    { label: `Cảnh báo (${activeAlerts.length})`, value: 'alert' },
                    { label: 'Ngoại tuyến', value: 'offline' },
                ]} />
                <Input allowClear prefix={<SearchOutlined className="muted" />} placeholder="Tìm tên hoặc mã thiết bị" style={{ width: 260 }}
                    value={search} onChange={(e) => setSearch(e.target.value)} />
            </Flex>

            {cards.length === 0 ? (
                <Panel><Empty description={list.length ? 'Không có kết quả' : 'Chưa có thiết bị'} /></Panel>
            ) : (
                <Row gutter={[16, 16]}>
                    {cards.map(({ d, alert, name }) => (
                        <Col key={d.device_id} xs={24} sm={12} lg={8} xxl={6}>
                            <PersonCard wearerId={d.current_wearer_id} name={name} device={d} alert={alert} now={now}
                                onClick={() => navigate(d.current_wearer_id ? `/wearers/${d.current_wearer_id}` : `/devices/${d.device_id}`)} />
                        </Col>
                    ))}
                </Row>
            )}
        </>
    );
}
