// Giá trị 6 trục cảm biến (hệ trục mô hình, trung bình 0,5 s)
import { Col, Empty, Row } from 'antd';

const AXES = ['x', 'y', 'z'];
const fmt = (v, d) => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(d);

function Cell({ label, value, unit }) {
    return (
        <div style={{ background: '#f9fafb', borderRadius: 8, padding: '10px 14px' }}>
            <div className="label">{label}</div>
            <div className="mono" style={{ fontSize: 18, fontWeight: 600, marginTop: 2 }}>
                {value}<span className="muted" style={{ fontSize: 12, marginLeft: 4 }}>{unit}</span>
            </div>
        </div>
    );
}

export function ImuPanel({ telemetry }) {
    const a = telemetry?.acc;
    const g = telemetry?.gyr;
    if (!a || !g) {
        return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Không có dữ liệu" />;
    }
    const cells = [
        ...AXES.map((ax, i) => ({ label: `Gia tốc ${ax}`, value: fmt(a[i], 2), unit: 'g' })),
        { label: '|a|', value: Math.hypot(...a).toFixed(2), unit: 'g' },
        ...AXES.map((ax, i) => ({ label: `Con quay ${ax}`, value: fmt(g[i], 0), unit: '°/s' })),
        { label: '|ω|', value: Math.hypot(...g).toFixed(0), unit: '°/s' },
    ];
    return (
        <Row gutter={[12, 12]}>
            {cells.map((c) => (
                <Col key={c.label} xs={12} md={6}><Cell {...c} /></Col>
            ))}
        </Row>
    );
}
