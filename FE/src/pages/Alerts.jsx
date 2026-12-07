// Cảnh báo: số liệu (toàn bộ bảng), lịch sử cảnh báo có lọc (Tất cả / Ngã / SOS), thống kê theo người đeo 30 ngày.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Col, DatePicker, Flex, Row, Select, Table, Tabs, Tag, Tooltip, App } from 'antd';
import {
    AlertOutlined, CheckCircleOutlined, ExclamationCircleOutlined, ReloadOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import { api, errMsg } from '../api.js';
import { ALERT_TYPE } from '../constants.js';
import { useRealtime } from '../realtime.jsx';
import { PageHeader, Panel, StatTile, WearerAvatar } from '../components/ui.jsx';

export function alertColumns({ onResolve, showWearer = true, showDevice = true } = {}) {
    return [
        {
            title: 'Thời gian', dataIndex: 'created_at', width: 170,
            render: (v) => <span>{dayjs(v).format('HH:mm:ss')} <span className="muted">{dayjs(v).format('DD/MM/YYYY')}</span></span>,
        },
        ...(showWearer ? [{
            title: 'Người đeo', dataIndex: 'wearer_name',
            render: (v, r) => (v ? <Link to={`/wearers/${r.wearer_id}`}>{v}</Link> : <span className="muted">—</span>),
        }] : []),
        ...(showDevice ? [{
            title: 'Thiết bị', dataIndex: 'device_id', width: 150,
            render: (v) => <Link to={`/devices/${v}`} className="mono">{v}</Link>,
        }] : []),
        {
            title: 'Loại', dataIndex: 'alert_type', width: 90,
            render: (v) => <Tag color={ALERT_TYPE[v]?.color}>{ALERT_TYPE[v]?.vi || v}</Tag>,
        },
        {
            title: 'Độ tin cậy', dataIndex: 'confidence', width: 110, align: 'right',
            render: (v) => (v == null ? <span className="muted">—</span> : `${(v * 100).toFixed(0)} %`),
        },
        {
            title: 'Trạng thái', dataIndex: 'is_resolved', width: 180,
            render: (v, r) => (v ? <Tag icon={<CheckCircleOutlined />} color="success">Đã xử lý</Tag>
                : (onResolve ? <Button size="small" danger onClick={() => onResolve(r)}>Đánh dấu đã xử lý</Button>
                    : <Tag icon={<ExclamationCircleOutlined />} color="error">Chưa xử lý</Tag>)),
        },
    ];
}

// Bảng lịch sử cảnh báo có phân trang; params cố định (vd { wearer_id }) + bộ lọc
export function AlertsTable({ params, showWearer = true, showDevice = true, refreshKey, pageSize = 15 }) {
    const { message } = App.useApp();
    const [data, setData] = useState({ items: [], total: 0 });
    const [page, setPage] = useState({ page: 1, pageSize });
    const [loading, setLoading] = useState(false);
    const key = JSON.stringify(params);
    const lastKey = useRef(key);

    // Đổi bộ lọc → về trang 1
    useEffect(() => {
        if (lastKey.current !== key) {
            lastKey.current = key;
            setPage((p) => ({ ...p, page: 1 }));
        }
    }, [key]);

    const load = useCallback(async () => {
        setLoading(true);
        try {
            setData((await api.get('/alerts', { params: { ...JSON.parse(key), ...page } })).data);
        } catch (err) {
            message.error(errMsg(err));
        } finally {
            setLoading(false);
        }
    }, [key, page, message]);

    useEffect(() => { load(); }, [load, refreshKey]);

    async function resolve(r) {
        await api.post(`/alerts/${r.id}/resolve`).catch((err) => message.error(errMsg(err)));
        load();
    }

    return (
        <Table rowKey="id" loading={loading} dataSource={data.items} scroll={{ x: 760 }}
            columns={alertColumns({ onResolve: resolve, showWearer, showDevice })}
            locale={{ emptyText: 'Không có cảnh báo' }}
            pagination={{
                current: page.page, pageSize: page.pageSize, total: data.total, showSizeChanger: true, hideOnSinglePage: true,
                showTotal: (t) => `${t} cảnh báo`, onChange: (p, s) => setPage({ page: p, pageSize: s }),
                style: { marginInline: 16 },
            }} />
    );
}

// 3 ô số liệu (toàn bộ bảng cảnh báo): chưa xử lý, ngã, SOS. summary = kết quả /alerts/summary
export function AlertStats({ summary: s }) {
    return (
        <Row gutter={[16, 16]} style={{ marginBottom: 24 }}>
            <Col xs={24} md={8}>
                <StatTile icon={<ExclamationCircleOutlined />} color="#d92d20" danger title="Chưa xử lý" value={s?.open ?? '–'} />
            </Col>
            <Col xs={12} md={8}>
                <StatTile icon={<AlertOutlined />} color="#d92d20" title="Ngã" value={s?.fall ?? '–'} />
            </Col>
            <Col xs={12} md={8}>
                <StatTile icon={<AlertOutlined />} color="#dc6803" title="SOS" value={s?.sos ?? '–'} />
            </Col>
        </Row>
    );
}

export default function Alerts() {
    const { activeAlerts } = useRealtime();
    const [summary, setSummary] = useState(null);
    const [wearers, setWearers] = useState([]);
    const [tab, setTab] = useState('all');
    const [filters, setFilters] = useState({});
    const [reload, setReload] = useState(0);

    const loadSummary = useCallback(() => {
        api.get('/alerts/summary').then((r) => setSummary(r.data)).catch(() => {});
    }, []);

    useEffect(() => { loadSummary(); }, [loadSummary, activeAlerts.length, reload]);
    useEffect(() => { api.get('/wearers').then((r) => setWearers(r.data)).catch(() => {}); }, []);

    function setF(k, v) {
        setFilters((f) => ({ ...f, [k]: v ?? undefined }));
    }

    const s = summary;
    const params = { ...filters, type: tab === 'all' ? undefined : tab };
    const byWearerCols = [
        {
            title: 'Người đeo', dataIndex: 'wearer_name',
            render: (v, r) => <Flex align="center" gap={10}><WearerAvatar id={r.wearer_id} name={v} size={28} /><Link to={`/wearers/${r.wearer_id}`}>{v}</Link></Flex>,
        },
        { title: 'Ngã', dataIndex: 'fall', width: 90, align: 'right', render: (v) => (v ? <b style={{ color: '#d92d20' }}>{v}</b> : 0) },
        { title: 'SOS', dataIndex: 'sos', width: 90, align: 'right', render: (v) => (v ? <b style={{ color: '#dc6803' }}>{v}</b> : 0) },
        { title: 'Chưa xử lý', dataIndex: 'open', width: 110, align: 'right', render: (v) => (v ? <Tag color="error" style={{ margin: 0 }}>{v}</Tag> : 0) },
        { title: 'Gần nhất', dataIndex: 'last_at', width: 160, render: (v) => dayjs(v).format('HH:mm DD/MM/YYYY') },
    ];

    return (
        <>
            <PageHeader title="Cảnh báo"
                extra={<Tooltip title="Tải lại"><Button icon={<ReloadOutlined />} onClick={() => setReload((x) => x + 1)} /></Tooltip>} />
            <AlertStats summary={s} />

            <Panel style={{ marginBottom: 16 }} styles={{ body: { padding: 0 } }}>
                <div style={{ padding: '4px 16px 0' }}>
                    <Tabs activeKey={tab} onChange={setTab} items={[
                        { key: 'all', label: 'Tất cả' },
                        { key: 'fall', label: 'Ngã' },
                        { key: 'sos', label: 'SOS' },
                    ]} tabBarExtraContent={(
                        <Flex gap={8} wrap>
                            <DatePicker.RangePicker format="DD/MM/YYYY" onChange={(v) => {
                                setF('from', v?.[0]?.format('YYYY-MM-DD'));
                                setF('to', v?.[1]?.format('YYYY-MM-DD'));
                            }} />
                            <Select allowClear placeholder="Người đeo" style={{ width: 190 }} onChange={(v) => setF('wearer_id', v)}
                                options={wearers.map((w) => ({ value: w.id, label: w.full_name }))} showSearch={{ optionFilterProp: 'label' }} />
                            <Select allowClear placeholder="Trạng thái" style={{ width: 140 }} onChange={(v) => setF('resolved', v)}
                                options={[{ value: '0', label: 'Chưa xử lý' }, { value: '1', label: 'Đã xử lý' }]} />
                        </Flex>
                    )} />
                </div>
                <AlertsTable params={params} refreshKey={`${activeAlerts.length}-${reload}`} />
            </Panel>

            <Panel title="Theo người đeo · 30 ngày" styles={{ body: { padding: 0 } }}>
                <Table rowKey="wearer_id" dataSource={s?.by_wearer || []} columns={byWearerCols} pagination={false}
                    locale={{ emptyText: 'Không có cảnh báo' }} />
            </Panel>
        </>
    );
}
