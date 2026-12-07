// Thành phần hiển thị dữ liệu thời gian thực dùng lại ở Tổng quan, Chi tiết người đeo, Chi tiết thiết bị
import { useEffect, useState } from 'react';
import { Col, Empty, Flex, Progress, Row, Tag, Tooltip } from 'antd';
import { CLASSES, STALE_MS, classOf } from '../constants.js';
import { OnlineBadge, Panel } from './ui.jsx';
import { ImuPanel } from './ImuPanel.jsx';

// Re-render định kỳ để cập nhật "mất dữ liệu", "x giây trước"
export function useNow(periodMs = 500) {
    const [now, setNow] = useState(Date.now());
    useEffect(() => {
        const t = setInterval(() => setNow(Date.now()), periodMs);
        return () => clearInterval(t);
    }, [periodMs]);
    return now;
}

export function isStale(device, now) {
    const t = device?.telemetry;
    return !device?.online || !t || now - (t.rx_ms || 0) > STALE_MS;
}

export function ago(ms, now = Date.now()) {
    if (!ms) {
        return '—';
    }
    const s = Math.max(0, Math.round((now - ms) / 1000));
    if (s < 60) {
        return `${s} giây trước`;
    }
    if (s < 3600) {
        return `${Math.floor(s / 60)} phút trước`;
    }
    if (s < 86400) {
        return `${Math.floor(s / 3600)} giờ trước`;
    }
    return `${Math.floor(s / 86400)} ngày trước`;
}

export function DeviceState({ device, now }) {
    return <OnlineBadge online={device?.online} stale={device?.online && isStale(device, now)} />;
}

// Nhãn hoạt động dạng viên màu (nền nhạt, chữ đậm)
export function ActivityPill({ label, size = 14 }) {
    if (!label) {
        return <span className="activity-pill" style={{ background: '#f2f4f7', color: '#98a2b3', fontSize: size }}>Không có dữ liệu</span>;
    }
    const c = classOf(label);
    return (
        <span className="activity-pill" style={{ background: `${c.color}14`, color: c.color, fontSize: size }}>
            <span style={{ width: 7, height: 7, borderRadius: 4, background: c.color }} />{c.vi}
        </span>
    );
}

// Xác suất (%) của lớp mô hình đang báo
export function confidenceOf(telemetry) {
    const i = CLASSES.findIndex((c) => c.key === telemetry?.label);
    return i >= 0 && Array.isArray(telemetry.p) ? Math.round(telemetry.p[i] * 100) : null;
}

// Dải màu mảnh thể hiện xác suất 5 lớp
export function ProbStrip({ p }) {
    return (
        <div className="prob-strip">
            {p && CLASSES.map((c, i) => (
                <Tooltip key={c.key} title={`${c.vi} ${(p[i] * 100).toFixed(0)}%`}>
                    <span style={{ width: `${p[i] * 100}%`, background: c.color }} />
                </Tooltip>
            ))}
        </div>
    );
}

// Chỉ hiện khi FSM đang xác nhận ngã
export function FsmProgress({ telemetry }) {
    if (!telemetry || telemetry.fsm !== 'CONFIRMING') {
        return null;
    }
    return (
        <div style={{ minWidth: 180 }}>
            <Tag color="orange" style={{ margin: 0 }}>Đang xác nhận ngã {telemetry.seen}/{telemetry.n_confirm}</Tag>
            <Progress percent={telemetry.n_confirm > 0 ? (100 * telemetry.seen) / telemetry.n_confirm : 100} showInfo={false} strokeColor="#f79009" size="small" />
        </div>
    );
}

export function ProbBars({ p }) {
    return (
        <Flex vertical gap={10}>
            {CLASSES.map((c, i) => (
                <div key={c.key} style={{ display: 'grid', gridTemplateColumns: '130px 1fr 48px', alignItems: 'center', gap: 12 }}>
                    <Flex align="center" gap={8}><span className="legend-dot" style={{ background: c.color }} />{c.vi}</Flex>
                    <Progress percent={p ? p[i] * 100 : 0} showInfo={false} strokeColor={c.color} railColor="#f2f4f7" size={['100%', 10]} />
                    <span className="mono" style={{ textAlign: 'right', fontWeight: 600 }}>{p ? `${(p[i] * 100).toFixed(0)}%` : '—'}</span>
                </div>
            ))}
        </Flex>
    );
}

// Tab "Trực tiếp" / "Hiện tại": hoạt động + độ tin cậy, FSM, xác suất 5 lớp, cảm biến 6 trục
export function LivePanel({ device }) {
    const now = useNow();
    if (!device) {
        return <Panel><Empty description="Chưa đeo thiết bị" /></Panel>;
    }
    const stale = isStale(device, now);
    const t = stale ? null : device.telemetry;
    const conf = confidenceOf(t);
    const color = t ? classOf(t.label).color : '#d0d5dd';
    return (
        <Row gutter={[16, 16]}>
            <Col xs={24} lg={10}>
                <Panel title="Hoạt động" className={stale ? 'stale' : ''} style={{ height: '100%' }}
                    extra={<span className="sub">Cập nhật {ago(device.telemetry?.rx_ms, now)}</span>}>
                    <Flex align="center" gap={28} wrap>
                        <Progress type="circle" percent={conf ?? 0} size={124} strokeWidth={9} strokeColor={color} railColor="#f2f4f7"
                            format={() => (
                                <div>
                                    <div style={{ fontSize: 26, fontWeight: 700, color: '#101828' }}>{conf != null ? `${conf}%` : '—'}</div>
                                    <div className="sub" style={{ fontSize: 12 }}>độ tin cậy</div>
                                </div>
                            )} />
                        <Flex vertical gap={14}>
                            <ActivityPill label={t?.label} size={22} />
                            <FsmProgress telemetry={t} />
                            {t?.siren > 0 && <Tag color="red" style={{ alignSelf: 'flex-start', margin: 0 }}>Còi đang kêu</Tag>}
                        </Flex>
                    </Flex>
                </Panel>
            </Col>
            <Col xs={24} lg={14}>
                <Panel title="Xác suất theo lớp" style={{ height: '100%' }}>
                    <ProbBars p={t?.p} />
                </Panel>
            </Col>
            <Col span={24}>
                <Panel title="Cảm biến">
                    <ImuPanel telemetry={t} />
                </Panel>
            </Col>
        </Row>
    );
}
