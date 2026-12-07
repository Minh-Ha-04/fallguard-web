// Thành phần giao diện dùng chung: tiêu đề trang, đầu trang chi tiết, avatar, ô số liệu, khối nền trắng,
// trạng thái kết nối, cột sóng, pin
import { Link } from 'react-router-dom';
import { Avatar, Badge, Breadcrumb, Card, Flex, Tabs, Tooltip } from 'antd';

const AVATAR_COLORS = ['#0b7285', '#5f3dc4', '#c2255c', '#e67700', '#2b8a3e', '#1864ab', '#862e9c', '#d9480f'];

export function WearerAvatar({ id, name, size = 40 }) {
    const words = (name || '?').trim().split(/\s+/);
    const initials = words.length > 1 ? words[words.length - 2][0] + words[words.length - 1][0] : words[0][0];
    const color = AVATAR_COLORS[(Number(id) || 0) % AVATAR_COLORS.length];
    return (
        <Avatar size={size} style={{ background: `linear-gradient(135deg, ${color}, ${color}cc)`, flexShrink: 0, fontWeight: 600, fontSize: size * 0.38 }}>
            {(initials || '?').toUpperCase()}
        </Avatar>
    );
}

// Tiêu đề trang danh sách: tiêu đề + số lượng, nút bên phải
export function PageHeader({ title, count, extra }) {
    return (
        <Flex align="center" gap={12} wrap style={{ marginBottom: 20 }}>
            <h1 className="page-title">{title}</h1>
            {count != null && <span className="page-count">{count}</span>}
            <div style={{ flex: 1 }} />
            {extra}
        </Flex>
    );
}

// Đầu trang chi tiết: breadcrumb · khối trắng gồm avatar, tên, nhãn, nút; hàng chỉ số nhanh; thanh tab
export function DetailHeader({ crumbs, avatar, title, tags, extra, stats, tabs, tab, onTab }) {
    return (
        <>
            <Breadcrumb style={{ marginBottom: 12 }}
                items={crumbs.map((c) => ({ title: c.to ? <Link to={c.to}>{c.title}</Link> : c.title }))} />
            <Card variant="borderless" className="panel detail-hero" styles={{ body: { padding: '22px 24px 0' } }}>
                <Flex align="center" gap={16} wrap>
                    {avatar}
                    <div style={{ minWidth: 0 }}>
                        <Flex align="center" gap={10} wrap>
                            <h1 className="page-title">{title}</h1>
                            {tags}
                        </Flex>
                    </div>
                    <div style={{ flex: 1 }} />
                    {extra}
                </Flex>
                {stats && (
                    <div className="hero-stats">
                        {stats.map((s) => (
                            <div key={s.label} className="hero-stat">
                                <div className="label">{s.label}</div>
                                <div className="hero-stat-value">{s.value}</div>
                            </div>
                        ))}
                    </div>
                )}
                <Tabs activeKey={tab} onChange={onTab} items={tabs} className="hero-tabs" />
            </Card>
        </>
    );
}

export function Panel({ children, className = '', ...rest }) {
    return <Card variant="borderless" className={`panel ${className}`} {...rest}>{children}</Card>;
}

// Ô số liệu: tiêu đề, giá trị lớn, biểu tượng màu; foot = dòng chú thích nhỏ phía dưới
export function StatTile({ icon, color = '#0b7285', title, value, suffix, foot, onClick, danger }) {
    const hot = danger && Number(value) > 0;
    return (
        <Panel className={`stat-card ${onClick ? 'panel-hover' : ''} ${hot ? 'stat-hot' : ''}`} onClick={onClick}
            styles={{ body: { padding: 0 } }} style={{ height: '100%' }}>
            <div className="stat-body">
                <div className="stat-icon" style={{ background: `${color}16`, color }}>{icon}</div>
                <div style={{ minWidth: 0 }}>
                    <div className="stat-title">{title}</div>
                    <div className="stat-value" style={{ color: hot ? '#d92d20' : undefined }}>
                        {value}{suffix && <span className="stat-suffix"> {suffix}</span>}
                    </div>
                </div>
            </div>
            {foot != null && <div className="stat-foot">{foot}</div>}
        </Panel>
    );
}

export function OnlineBadge({ online, stale, text }) {
    if (!online) {
        return <Badge status="default" text={text ?? 'Ngoại tuyến'} />;
    }
    if (stale) {
        return <Badge status="warning" text={text ?? 'Mất dữ liệu'} />;
    }
    return <Badge status="processing" color="#12b76a" text={text ?? 'Trực tuyến'} />;
}

// Cột sóng 4 vạch theo RSSI (dBm)
export function SignalBars({ rssi, showText = false }) {
    const n = !rssi ? 0 : rssi >= -55 ? 4 : rssi >= -65 ? 3 : rssi >= -75 ? 2 : 1;
    const color = n >= 3 ? '#12b76a' : n === 2 ? '#f79009' : '#f04438';
    return (
        <Tooltip title={rssi ? `${rssi} dBm` : 'Không có dữ liệu'}>
            <span className="signal">
                {[1, 2, 3, 4].map((i) => (
                    <span key={i} style={{ height: 3 + i * 3, background: i <= n ? color : '#e4e7ec' }} />
                ))}
                {showText && <span className="sub" style={{ marginLeft: 6 }}>{rssi ? `${rssi} dBm` : '—'}</span>}
            </span>
        </Tooltip>
    );
}

// Biểu tượng pin; pct = null → chưa đo
export function Battery({ pct, showText = true }) {
    if (pct == null) {
        return <span className="muted">—</span>;
    }
    const color = pct > 50 ? '#12b76a' : pct > 20 ? '#f79009' : '#f04438';
    return (
        <span className="battery-wrap">
            <span className="battery"><span style={{ width: `${Math.max(4, pct)}%`, background: color }} /></span>
            {showText && <span>{pct}%</span>}
        </span>
    );
}
