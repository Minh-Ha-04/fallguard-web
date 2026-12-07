// Thu thập dữ liệu chuyển động 100 Hz từ thiết bị: nhập nhãn → Bắt đầu ghi → biểu đồ trực tiếp 10 s →
// Kết thúc → 2 biểu đồ gia tốc và con quay của cả phiên; danh sách phiên cũ (xem, tải CSV, xoá).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AutoComplete, Button, Col, Empty, Flex, Popconfirm, Row, Slider, Spin, Table, Tag, Tooltip, App } from 'antd';
import { DeleteOutlined, DownloadOutlined, EyeOutlined, PlayCircleOutlined, StopOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip as ChartTooltip, XAxis, YAxis } from 'recharts';
import { api, errMsg } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useRealtime } from '../realtime.jsx';
import { AXIS_COLORS, fmtDuration } from '../constants.js';
import { Panel } from './ui.jsx';

const LIVE_POINTS = 500;            // 10 s ở 50 Hz (backend gửi 1/2 số mẫu cho biểu đồ trực tiếp)
const AXES = ['x', 'y', 'z'];

function AxisChart({ data, prefix, unit, title, height = 230 }) {
    return (
        <div>
            <div className="label" style={{ marginBottom: 6 }}>{title}</div>
            <ResponsiveContainer width="100%" height={height}>
                <LineChart data={data} margin={{ top: 4, right: 12, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#eaecf0" />
                    <XAxis dataKey="t" type="number" domain={['dataMin', 'dataMax']} tickFormatter={(v) => `${v.toFixed(1)} s`}
                        allowDataOverflow tick={{ fontSize: 12, fill: '#98a2b3' }} />
                    <YAxis width={52} unit={unit} tick={{ fontSize: 12, fill: '#98a2b3' }} />
                    <ChartTooltip labelFormatter={(v) => `${Number(v).toFixed(2)} s`} formatter={(v) => Number(v).toFixed(prefix === 'a' ? 3 : 1)} />
                    <Legend iconType="plainline" wrapperStyle={{ fontSize: 12 }} />
                    {AXES.map((ax, i) => (
                        <Line key={ax} dataKey={`${prefix}${ax}`} name={ax} stroke={AXIS_COLORS[i]} dot={false}
                            strokeWidth={1.2} isAnimationActive={false} />
                    ))}
                </LineChart>
            </ResponsiveContainer>
        </div>
    );
}

function LabelTag({ label }) {
    return label ? <Tag color="geekblue" style={{ margin: 0 }}>{label}</Tag> : <span className="muted">—</span>;
}

function Metric({ label, value }) {
    return (
        <div>
            <div className="label">{label}</div>
            <div className="mono" style={{ fontSize: 20, fontWeight: 600 }}>{value}</div>
        </div>
    );
}

// Kết quả 1 phiên: 2 biểu đồ a, g cùng khoảng thời gian; kéo thanh trượt để phóng to một đoạn
function RecordingResult({ result }) {
    const rec = result.recording;
    const data = useMemo(() => result.rows.map((r) => ({ t: r[0] / 1000, ax: r[1], ay: r[2], az: r[3], gx: r[4], gy: r[5], gz: r[6] })), [result]);
    const [win, setWin] = useState(null);           // [từ, đến] giây; null = cả phiên
    useEffect(() => setWin(null), [result]);
    let aMax = 0;
    let gMax = 0;
    for (const r of result.rows) {
        aMax = Math.max(aMax, Math.hypot(r[1], r[2], r[3]));
        gMax = Math.max(gMax, Math.hypot(r[4], r[5], r[6]));
    }
    const t0 = data.length ? data[0].t : 0;
    const dur = data.length ? data[data.length - 1].t : 0;
    const view = win ? data.filter((d) => d.t >= win[0] && d.t <= win[1]) : data;
    return (
        <Panel
            title={(
                <Flex gap={10} align="center" wrap>
                    Phiên #{rec.id}<LabelTag label={rec.label} />
                    <span className="sub" style={{ fontWeight: 400 }}>{dayjs(rec.started_at).format('HH:mm:ss DD/MM/YYYY')}</span>
                </Flex>
            )}
            extra={<Button icon={<DownloadOutlined />} href={`/api/recordings/${rec.id}/csv`}>Tải CSV</Button>}
        >
            <Flex gap={40} wrap style={{ marginBottom: 20 }}>
                <Metric label="Thời lượng" value={fmtDuration(dur)} />
                <Metric label="Số mẫu" value={result.total.toLocaleString('vi-VN')} />
                <Metric label="|a| lớn nhất" value={`${aMax.toFixed(2)} g`} />
                <Metric label="|ω| lớn nhất" value={`${gMax.toFixed(0)} °/s`} />
            </Flex>
            {data.length === 0 ? <Empty description="Phiên không có mẫu" /> : (
                <Flex vertical gap={12}>
                    <AxisChart data={view} prefix="a" unit=" g" title="Gia tốc (g)" height={250} />
                    <AxisChart data={view} prefix="g" unit="" title="Con quay (°/s)" height={250} />
                    {dur - t0 > 1 && (
                        <Flex align="center" gap={12}>
                            <span className="label" style={{ whiteSpace: 'nowrap' }}>Phóng to</span>
                            <Slider range min={t0} max={dur} step={0.1} style={{ flex: 1 }} value={win || [t0, dur]}
                                onChange={setWin} tooltip={{ formatter: (v) => `${Number(v).toFixed(1)} s` }} />
                            <Button size="small" onClick={() => setWin(null)} disabled={!win}>Cả phiên</Button>
                        </Flex>
                    )}
                </Flex>
            )}
        </Panel>
    );
}

export default function Collector({ device }) {
    const id = device.device_id;
    const { user } = useAuth();
    const { message } = App.useApp();
    const { subscribe } = useRealtime();
    const [label, setLabel] = useState('');
    const [active, setActive] = useState(null);           // phiên đang ghi
    const [list, setList] = useState([]);
    const [result, setResult] = useState(null);           // { recording, rows, step, total }
    const [loadingResult, setLoadingResult] = useState(false);
    const [busy, setBusy] = useState(false);
    const [, setTick] = useState(0);
    const live = useRef([]);                              // điểm biểu đồ trực tiếp
    const counts = useRef({ samples: 0 });

    const loadList = useCallback(async () => {
        const r = await api.get('/recordings', { params: { device_id: id } });
        setList(r.data.items);
        return r.data;
    }, [id]);

    const showResult = useCallback(async (recId) => {
        setLoadingResult(true);
        try {
            setResult((await api.get(`/recordings/${recId}/data`)).data);
        } catch (err) {
            message.error(errMsg(err));
        } finally {
            setLoadingResult(false);
        }
    }, [message]);

    useEffect(() => {
        loadList().then((d) => {
            if (d.active) {
                setActive(d.active);
                counts.current = { samples: d.active.samples };
            }
        }).catch(() => {});
    }, [loadList]);

    // Dữ liệu trực tiếp + trạng thái phiên (kết thúc do hết giờ / mất kết nối cũng nhận được ở đây)
    useEffect(() => {
        const offRaw = subscribe('raw', (p) => {
            if (p.device_id !== id) {
                return;
            }
            counts.current = { samples: p.samples };
            const pts = live.current;
            p.t.forEach((t, k) => {
                pts.push({ t: t / 1000, ax: p.a[k][0], ay: p.a[k][1], az: p.a[k][2], gx: p.g[k][0], gy: p.g[k][1], gz: p.g[k][2] });
            });
            if (pts.length > LIVE_POINTS) {
                pts.splice(0, pts.length - LIVE_POINTS);
            }
        });
        const offRec = subscribe('recording:update', (p) => {
            if (p.device_id !== id) {
                return;
            }
            if (p.state === 'recording') {
                setActive(p.recording);
            } else {
                setActive(null);
                loadList().catch(() => {});
                showResult(p.recording.id);
                if (p.reason === 'offline') {
                    message.warning('Thiết bị mất kết nối – đã kết thúc phiên ghi');
                } else if (p.reason === 'timeout' || p.reason === 'device') {
                    message.info('Phiên ghi đã tự kết thúc sau 10 phút');
                }
            }
        });
        return () => {
            offRaw();
            offRec();
        };
    }, [subscribe, id, loadList, showResult, message]);

    // Vẽ lại biểu đồ trực tiếp ~3 lần / giây khi đang ghi
    useEffect(() => {
        if (!active) {
            return undefined;
        }
        const t = setInterval(() => setTick((x) => x + 1), 300);
        return () => clearInterval(t);
    }, [active]);

    async function start() {
        setBusy(true);
        try {
            live.current = [];
            counts.current = { samples: 0 };
            setResult(null);
            const r = await api.post(`/devices/${id}/recordings`, { label: label.trim() });
            setActive(r.data);
            loadList().catch(() => {});
        } catch (err) {
            message.error(errMsg(err));
        } finally {
            setBusy(false);
        }
    }

    async function stop() {
        setBusy(true);
        try {
            const r = await api.post(`/recordings/${active.id}/stop`);
            setActive(null);
            await loadList();
            await showResult(r.data.id);
        } catch (err) {
            message.error(errMsg(err));
        } finally {
            setBusy(false);
        }
    }

    async function remove(rec) {
        try {
            await api.delete(`/recordings/${rec.id}`);
            if (result?.recording.id === rec.id) {
                setResult(null);
            }
            loadList();
        } catch (err) {
            message.error(errMsg(err));
        }
    }

    // Gợi ý: các nhãn đã dùng trên thiết bị này, lọc theo chữ đang gõ
    const suggestions = useMemo(() => {
        const q = label.trim().toLowerCase();
        return [...new Set(list.map((r) => r.label).filter(Boolean))]
            .filter((l) => !q || l.toLowerCase().includes(q))
            .map((l) => ({ value: l }));
    }, [list, label]);

    const elapsed = active ? Math.max(0, (Date.now() - new Date(active.started_at).getTime()) / 1000) : 0;
    const columns = [
        { title: 'Phiên', dataIndex: 'id', width: 80, render: (v) => <span className="mono">#{v}</span> },
        { title: 'Bắt đầu', dataIndex: 'started_at', width: 170, render: (v) => dayjs(v).format('HH:mm:ss DD/MM/YYYY') },
        { title: 'Nhãn', dataIndex: 'label', width: 180, render: (v) => <LabelTag label={v} /> },
        { title: 'Người đeo', dataIndex: 'wearer_name', render: (v) => v || <span className="muted">—</span> },
        {
            title: 'Thời lượng', key: 'dur', width: 130,
            render: (_, r) => (r.ended_at ? fmtDuration((new Date(r.ended_at) - new Date(r.started_at)) / 1000) : <Tag color="red">Đang ghi</Tag>),
        },
        { title: 'Số mẫu', dataIndex: 'sample_count', width: 100, align: 'right', render: (v) => v.toLocaleString('vi-VN') },
        {
            title: '', key: 'act', width: 130, align: 'right',
            render: (_, r) => r.ended_at && (
                <Flex gap={2} justify="flex-end">
                    <Tooltip title="Xem"><Button type="text" icon={<EyeOutlined />} onClick={() => showResult(r.id)} /></Tooltip>
                    <Tooltip title="Tải CSV"><Button type="text" icon={<DownloadOutlined />} href={`/api/recordings/${r.id}/csv`} /></Tooltip>
                    {user.role === 'admin' && (
                        <Popconfirm title={`Xoá phiên #${r.id}?`} okText="Xoá" cancelText="Huỷ" okButtonProps={{ danger: true }}
                            onConfirm={() => remove(r)}>
                            <Tooltip title="Xoá"><Button type="text" danger icon={<DeleteOutlined />} /></Tooltip>
                        </Popconfirm>
                    )}
                </Flex>
            ),
        },
    ];

    return (
        <Flex vertical gap={16}>
            <Panel title="Ghi dữ liệu 100 Hz" extra={active && (
                <Flex align="center" gap={8}><span className="rec-dot" /><b>Đang ghi phiên #{active.id}</b></Flex>
            )}>
                <Row gutter={[24, 16]} align="middle">
                    <Col xs={24} lg={9}>
                        {!active ? (
                            <Flex vertical gap={12}>
                                <div className="label">Nhãn</div>
                                <AutoComplete value={label} onChange={setLabel} options={suggestions} maxLength={50}
                                    placeholder="Ví dụ: đi bộ, ngã trước…" style={{ width: '100%' }} size="large" />
                                <Button type="primary" size="large" icon={<PlayCircleOutlined />} loading={busy}
                                    disabled={!device.online || !label.trim()} onClick={start}>
                                    Bắt đầu ghi
                                </Button>
                                {!device.online && <span className="sub">Thiết bị đang ngoại tuyến</span>}
                            </Flex>
                        ) : (
                            <Flex vertical gap={20}>
                                <div><div className="label" style={{ marginBottom: 6 }}>Nhãn</div><LabelTag label={active.label} /></div>
                                <Flex gap={36} wrap>
                                    <Metric label="Thời gian" value={fmtClock(elapsed)} />
                                    <Metric label="Số mẫu" value={counts.current.samples.toLocaleString('vi-VN')} />
                                </Flex>
                                <Button danger type="primary" size="large" icon={<StopOutlined />} loading={busy} onClick={stop} block>
                                    Kết thúc
                                </Button>
                            </Flex>
                        )}
                    </Col>
                    <Col xs={24} lg={15}>
                        {active ? (
                            <Flex vertical gap={8}>
                                <AxisChart data={live.current.slice()} prefix="a" unit=" g" title="Gia tốc (g)" height={150} />
                                <AxisChart data={live.current.slice()} prefix="g" unit="" title="Con quay (°/s)" height={150} />
                            </Flex>
                        ) : (
                            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa ghi" />
                        )}
                    </Col>
                </Row>
            </Panel>

            <Spin spinning={loadingResult}>
                {result && <RecordingResult result={result} />}
            </Spin>

            <Panel title="Các phiên đã ghi" styles={{ body: { padding: 0 } }}>
                <Table rowKey="id" columns={columns} dataSource={list} scroll={{ x: 900 }} locale={{ emptyText: 'Chưa có phiên nào' }}
                    pagination={{ pageSize: 10, showSizeChanger: false, hideOnSinglePage: true, style: { marginInline: 16 } }} />
            </Panel>
        </Flex>
    );
}

function fmtClock(sec) {
    const s = Math.floor(sec);
    return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}
