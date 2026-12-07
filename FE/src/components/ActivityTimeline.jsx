// Lịch sử hoạt động 1 ngày (dùng cho cả người đeo và thiết bị):
// - 1 thanh ngang tô màu theo hoạt động chính (Đi bộ / Chạy / Idle), ▼ = cảnh báo
// - chọn khung giờ tuỳ ý theo giờ tròn (vd 20h → 22h): kéo chuột trên thanh, chọn Từ – Đến, hoặc bấm 1 điểm
//   = khung 1 giờ đó; nút ‹ › dời khung; khung ≤ 6 giờ hiện chi tiết từng phút
// - bảng sự kiện thiết bị + cảnh báo trong khung đang xem.
// Idle gồm cả đứng / ngồi / nằm yên. Chuyển tư thế và Ngã không tính (ngã đã có mốc cảnh báo).
// url: '/devices/<id>/activity' hoặc '/wearers/<id>/activity'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, DatePicker, Empty, Flex, Select, Spin, Table, Tag, Tooltip } from 'antd';
import { LeftOutlined, ReloadOutlined, RightOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { api } from '../api.js';
import { ALERT_TYPE, CLASSES, EVENT_TYPE, classOf, fmtDuration } from '../constants.js';
import { Panel } from './ui.jsx';

const DAY_MIN = 24 * 60;
const SHOWN = CLASSES.filter((c) => ['Walk', 'Run', 'Idle'].includes(c.key));
const ACT = ['Walk', 'Run', 'Idle'];             // thứ tự cột trong data.minutes[i] = [t, walk, run, idle]

const hhmm = (m) => (m >= DAY_MIN ? '24:00' : `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);
const minuteOfDay = (ms, from) => Math.floor((ms - from) / 60000);
const toHour = (m) => Math.round(m / 60) * 60;      // làm tròn về giờ gần nhất

// Khung theo giờ tròn từ 2 điểm bất kỳ (phút trong ngày), dài tối thiểu 1 giờ
function hourWindow(a, b) {
    const s = Math.min(DAY_MIN - 60, toHour(Math.min(a, b)));
    return [s, Math.max(s + 60, toHour(Math.max(a, b)))];
}

// Các đoạn liên tục trong khung giờ, theo hoạt động chính của từng phút (không gộp qua phút trống)
function minuteSegments(data, [start, end]) {
    const segs = [];
    let cur = null;
    for (const m of data.minutes) {
        const k = minuteOfDay(m[0], data.from);
        if (k < start || k >= end) {
            continue;
        }
        let best = 0;
        let act = null;
        ACT.forEach((a, i) => {
            if (m[i + 1] > best) {
                best = m[i + 1];
                act = a;
            }
        });
        if (!act) {
            continue;
        }
        if (cur && cur.activity === act && cur.end === k) {
            cur.end = k + 1;
        } else {
            cur = { activity: act, start: k, end: k + 1 };
            segs.push(cur);
        }
    }
    return segs;
}

const HOURS = Array.from({ length: 25 }, (_, h) => h);   // 0h … 24h

const TICK_STEPS =[5, 10, 15, 30, 60, 120, 180];   // phút giữa 2 mốc thời gian, chọn sao cho ≤ 12 mốc

// Thanh hoạt động của khung [start, end): kéo chuột để chọn khung nhỏ hơn (theo giờ tròn); bấm 1 điểm → khung 1 giờ đó
function DayBand({ data, win, onWin }) {
    const [start, end] = win;
    const span = end - start;
    const full = span === DAY_MIN;
    const ref = useRef(null);
    const [drag, setDrag] = useState(null);           // [phút bắt đầu kéo, phút hiện tại]
    const pct = (m) => `${(100 * (m - start)) / span}%`;

    // Khung ≤ 6 giờ: chi tiết từng phút; dài hơn: các đoạn đã gộp, cắt theo khung
    const segs = useMemo(() => (span <= 360
        ? minuteSegments(data, win)
        : data.segments
            .map((s) => ({ activity: s.activity, start: minuteOfDay(s.start, data.from), end: minuteOfDay(s.end, data.from) }))
            .filter((s) => s.end > start && s.start < end)
            .map((s) => ({ ...s, start: Math.max(start, s.start), end: Math.min(end, s.end) }))), [data, win, span, start, end]);

    const marks = data.alerts
        .map((a) => ({ a, m: minuteOfDay(new Date(a.created_at).getTime(), data.from) }))
        .filter(({ m }) => m >= start && m < end);
    const step = TICK_STEPS.find((x) => span / x <= 12) || 180;
    const ticks = [];
    for (let m = Math.ceil(start / step) * step; m <= end; m += step) {
        ticks.push(m);
    }

    const minuteAt = (clientX) => {
        const r = ref.current.getBoundingClientRect();
        return Math.round(start + Math.min(1, Math.max(0, (clientX - r.left) / r.width)) * span);
    };

    function down(e) {
        if (e.button !== 0) {
            return;
        }
        const a = minuteAt(e.clientX);
        setDrag([a, a]);
        const move = (ev) => setDrag([a, minuteAt(ev.clientX)]);
        const up = (ev) => {
            window.removeEventListener('mousemove', move);
            window.removeEventListener('mouseup', up);
            setDrag(null);
            const b = minuteAt(ev.clientX);
            if (Math.abs(b - a) < Math.max(2, span / 100)) {
                if (span > 60) {                                 // bấm 1 điểm → khung 1 giờ chứa điểm đó
                    const h = Math.min(23, Math.floor(a / 60));
                    onWin([h * 60, h * 60 + 60]);
                }
                return;
            }
            onWin(hourWindow(a, b));
        };
        window.addEventListener('mousemove', move);
        window.addEventListener('mouseup', up);
    }

    // Khung sẽ chọn khi thả chuột (đã làm tròn giờ), cắt trong khung đang xem để vẽ
    const sel = drag && Math.abs(drag[1] - drag[0]) >= 2 && hourWindow(...drag).map((m) => Math.min(end, Math.max(start, m)));
    return (
        <div>
            <div className="day-marks">
                {marks.map(({ a, m }) => (
                    <Tooltip key={a.id} title={`${ALERT_TYPE[a.alert_type]?.vi || a.alert_type} · ${dayjs(a.created_at).format('HH:mm:ss')}`
                        + (a.is_resolved ? ' · đã xử lý' : ' · chưa xử lý')}>
                        <span className="mark" style={{ left: pct(m + (span <= 360 ? 0.5 : 0)) }} />
                    </Tooltip>
                ))}
            </div>
            <Tooltip open={Boolean(sel)} title={sel && `${hhmm(sel[0])} – ${hhmm(sel[1])}`}>
                <div className="day-band" ref={ref} onMouseDown={down}>
                    {segs.map((s) => {
                        const c = classOf(s.activity);
                        return (
                            <Tooltip key={s.start} title={drag ? null : `${c.vi} · ${hhmm(s.start)} – ${hhmm(s.end)} (${fmtDuration((s.end - s.start) * 60)})`}>
                                <div className="seg" style={{ left: pct(s.start), width: `max(2px, ${(100 * (s.end - s.start)) / span}%)`, background: c.color }} />
                            </Tooltip>
                        );
                    })}
                    {ticks.filter((m) => m > start && m < end).map((m) => (
                        <span key={m} className="hour-line" style={{ left: pct(m) }} />
                    ))}
                    {sel && <div className="drag-sel" style={{ left: pct(sel[0]), width: `${(100 * (sel[1] - sel[0])) / span}%` }} />}
                </div>
            </Tooltip>
            <div className="day-ticks">
                {ticks.map((m) => (
                    <span key={m} style={{ left: pct(m) }}>{m === end ? '' : full ? `${m / 60}h` : hhmm(m)}</span>
                ))}
            </div>
        </div>
    );
}

// Bảng sự kiện thiết bị + cảnh báo trong khung, mới nhất trước
function eventRows(data, fromMs, toMs) {
    const rows = [
        ...data.events.map((e) => ({ key: `e${e.id}`, kind: 'event', t: new Date(e.created_at).getTime(), type: e.event_type, desc: e.description })),
        ...data.alerts.map((a) => ({ key: `a${a.id}`, kind: 'alert', t: new Date(a.created_at).getTime(), alert: a })),
    ];
    return rows.filter((r) => r.t >= fromMs && r.t < toMs).sort((a, b) => b.t - a.t);
}

const eventColumns = [
    { title: 'Thời gian', key: 't', width: 110, render: (_, r) => <span className="mono">{dayjs(r.t).format('HH:mm:ss')}</span> },
    {
        title: 'Sự kiện', key: 'what',
        render: (_, r) => {
            if (r.kind === 'alert') {
                const t = ALERT_TYPE[r.alert.alert_type];
                return (
                    <Flex gap={6} wrap align="center">
                        <Tag color="red">Cảnh báo {t?.vi || r.alert.alert_type}</Tag>
                        {r.alert.confidence != null && <span className="sub">{(r.alert.confidence * 100).toFixed(0)} %</span>}
                        {r.alert.is_resolved ? <Tag color="green">Đã xử lý</Tag> : <Tag color="volcano">Chưa xử lý</Tag>}
                    </Flex>
                );
            }
            return <Flex gap={6} wrap align="center"><Tag color={EVENT_TYPE[r.type]?.color}>{EVENT_TYPE[r.type]?.vi || r.type}</Tag><span className="sub">{r.desc}</span></Flex>;
        },
    },
];

export default function ActivityTimeline({ url }) {
    const [date, setDate] = useState(dayjs());
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(false);
    const [win, setWin] = useState([0, DAY_MIN]);       // khung đang xem: phút trong ngày [từ, đến)

    const load = useCallback(async () => {
        setLoading(true);
        try {
            setData((await api.get(url, { params: { date: date.format('YYYY-MM-DD') } })).data);
        } catch {
            setData(null);
        } finally {
            setLoading(false);
        }
    }, [url, date]);

    useEffect(() => { load(); }, [load]);

    const span = win[1] - win[0];
    const full = span === DAY_MIN;
    const shift = (dir) => {                             // dời khung sang trái / phải đúng bằng độ dài khung
        const s = Math.min(DAY_MIN - span, Math.max(0, win[0] + dir * span));
        setWin([s, s + span]);
    };
    const events = data ? eventRows(data, data.from + win[0] * 60000, data.from + win[1] * 60000) : [];

    return (
        <Flex vertical gap={16}>
            <Panel
                title="Hoạt động trong ngày"
                extra={(
                    <Flex gap={8}>
                        <DatePicker value={date} onChange={(v) => setDate(v || dayjs())} format="DD/MM/YYYY" allowClear={false}
                            disabledDate={(d) => d.isAfter(dayjs(), 'day')} />
                        <Tooltip title="Tải lại"><Button icon={<ReloadOutlined />} onClick={load} /></Tooltip>
                    </Flex>
                )}
            >
                <Spin spinning={loading}>
                    {!data || data.minutes_with_data === 0 ? (
                        <Empty description="Không có dữ liệu" />
                    ) : (
                        <>
                            <Flex justify="space-between" align="center" wrap gap={10} style={{ marginBottom: 12 }}>
                                <Flex gap={14} wrap className="sub" style={{ fontSize: 12 }}>
                                    {SHOWN.map((c) => (
                                        <Flex key={c.key} align="center" gap={5}>
                                            <span className="legend-dot" style={{ background: c.color }} />{c.vi}
                                        </Flex>
                                    ))}
                                    <Flex align="center" gap={5}><span style={{ color: '#f04438' }}>▼</span>Cảnh báo</Flex>
                                </Flex>
                                <Flex gap={6} align="center">
                                    <Button size="small" type={full ? 'primary' : 'default'} ghost={full} onClick={() => setWin([0, DAY_MIN])}>
                                        Cả ngày
                                    </Button>
                                    <Button size="small" icon={<LeftOutlined />} disabled={full || win[0] === 0} onClick={() => shift(-1)} />
                                    <Select size="small" value={win[0] / 60} style={{ width: 66 }} popupMatchSelectWidth={84} virtual={false} listHeight={288}
                                        options={HOURS.slice(0, 24).map((h) => ({ value: h, label: `${h}h` }))}
                                        onChange={(h) => setWin([h * 60, Math.max(h * 60 + 60, win[1])])} />
                                    <span className="sub">→</span>
                                    <Select size="small" value={win[1] / 60} style={{ width: 66 }} popupMatchSelectWidth={84} virtual={false} listHeight={288}
                                        options={HOURS.slice(1).map((h) => ({ value: h, label: `${h}h`, disabled: h * 60 <= win[0] }))}
                                        onChange={(h) => setWin([win[0], h * 60])} />
                                    <Button size="small" icon={<RightOutlined />} disabled={full || win[1] === DAY_MIN} onClick={() => shift(1)} />
                                </Flex>
                            </Flex>
                            <DayBand data={data} win={win} onWin={setWin} />
                        </>
                    )}
                </Spin>
            </Panel>
            {data && events.length > 0 && (
                <Panel title={<Flex align="center" gap={8}>Sự kiện<span className="page-count">{events.length}</span></Flex>}
                    styles={{ body: { padding: 0 } }}>
                    <Table rowKey="key" columns={eventColumns} dataSource={events}
                        pagination={{ pageSize: 15, showSizeChanger: false, hideOnSinglePage: true, style: { marginInline: 16 } }} />
                </Panel>
            )}
        </Flex>
    );
}
