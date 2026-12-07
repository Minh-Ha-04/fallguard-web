// Cửa sổ cảnh báo lớn: hiện khi có cảnh báo ngã / SOS chưa xử lý. "Đã xử lý" cũng tắt còi trên thiết bị (backend gửi lệnh). Âm báo lặp tới khi bấm "Tắt âm báo"
// hoặc xử lý xong; cảnh báo chưa xử lý sau 60 s thì backend nhắc lại (âm báo kêu lại).
import { useEffect, useState } from 'react';
import { Button, Card, Flex, Modal, Tag, App } from 'antd';
import { BellOutlined, CheckOutlined, MutedOutlined, SoundOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { useRealtime } from '../realtime.jsx';
import { api, errMsg } from '../api.js';
import { ALERT_TYPE } from '../constants.js';
import { stopAlarmSound } from '../sound.js';

function Elapsed({ since }) {
    const [, tick] = useState(0);
    useEffect(() => {
        const t = setInterval(() => tick((x) => x + 1), 1000);
        return () => clearInterval(t);
    }, []);
    const s = Math.max(0, Math.floor((Date.now() - new Date(since).getTime()) / 1000));
    const text = s < 60 ? `${s} giây` : `${Math.floor(s / 60)} phút ${s % 60} giây`;
    return <Tag color={s >= 60 ? 'red' : 'orange'}>đã {text}</Tag>;
}

export default function AlertModal() {
    const { activeAlerts, devices, alarmOpen, setAlarmOpen, muted, setMuted } = useRealtime();
    const { message } = App.useApp();
    const [busy, setBusy] = useState(null);

    useEffect(() => {
        if (activeAlerts.length === 0) {
            stopAlarmSound();
            setAlarmOpen(false);
        }
    }, [activeAlerts.length, setAlarmOpen]);

    async function act(alert, kind) {
        setBusy(`${kind}-${alert.id}`);
        try {
            if (kind === 'siren') {
                await api.post(`/alerts/${alert.id}/siren-off`);
                message.success('Đã gửi lệnh tắt còi');
            } else {
                await api.post(`/alerts/${alert.id}/resolve`);
                message.success('Đã đánh dấu xử lý');
            }
        } catch (err) {
            message.error(errMsg(err));
        } finally {
            setBusy(null);
        }
    }

    function mute() {
        stopAlarmSound();
        setMuted(true);
    }

    return (
        <Modal
            open={alarmOpen && activeAlerts.length > 0}
            width={760}
            closable
            maskClosable={false}
            onCancel={() => { mute(); setAlarmOpen(false); }}
            title={<span style={{ fontSize: 22, fontWeight: 700, color: '#d92d20' }}><BellOutlined /> {activeAlerts.length} cảnh báo chưa xử lý</span>}
            footer={[
                <Button key="mute" icon={<MutedOutlined />} disabled={muted} onClick={mute}>Tắt âm báo</Button>,
                <Button key="min" onClick={() => { mute(); setAlarmOpen(false); }}>Thu nhỏ</Button>,
            ]}
        >
            <Flex vertical gap={12}>
                {activeAlerts.map((a) => {
                    const t = ALERT_TYPE[a.alert_type] || ALERT_TYPE.fall;
                    const dev = devices[a.device_id];
                    const sirenOn = dev?.telemetry?.siren > 0;
                    return (
                        <Card key={a.id} size="small" style={{ borderColor: '#fda29b', background: '#fffbfa' }}>
                            <Flex justify="space-between" align="center" wrap gap={12}>
                                <div>
                                    <div style={{ fontSize: 22, fontWeight: 700 }}>
                                        {a.wearer_name || a.device_id}
                                    </div>
                                    <Flex gap={6} wrap style={{ marginTop: 6 }}>
                                        <Tag color={t.color} style={{ fontSize: 15 }}>{t.vi}</Tag>
                                        {a.confidence != null && <Tag>Độ tin cậy {(a.confidence * 100).toFixed(0)} %</Tag>}
                                        {a.wearer_name && <Tag className="mono">{a.device_id}</Tag>}
                                        <Tag>{dayjs(a.created_at).format('HH:mm:ss DD/MM')}</Tag>
                                        <Elapsed since={a.created_at} />
                                        {sirenOn && <Tag color="red">Còi đang kêu</Tag>}
                                        {dev && !dev.online && <Tag>Ngoại tuyến</Tag>}
                                    </Flex>
                                </div>
                                <Flex gap={8}>
                                    <Button size="large" icon={<SoundOutlined />} loading={busy === `siren-${a.id}`}
                                        onClick={() => act(a, 'siren')}>Tắt còi</Button>
                                    <Button size="large" type="primary" icon={<CheckOutlined />} loading={busy === `resolve-${a.id}`}
                                        onClick={() => act(a, 'resolve')}>Đã xử lý</Button>
                                </Flex>
                            </Flex>
                        </Card>
                    );
                })}
            </Flex>
        </Modal>
    );
}
