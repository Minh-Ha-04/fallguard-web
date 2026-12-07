// Danh sách thiết bị: trạng thái, người đeo, hoạt động, firmware, sóng. Bấm 1 dòng → trang chi tiết.
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Flex, Form, Input, Modal, Popconfirm, Select, Table, Tag, Tooltip, App } from 'antd';
import { DeleteOutlined, PlusOutlined, SearchOutlined } from '@ant-design/icons';
import { api, errMsg } from '../api.js';
import { useRealtime } from '../realtime.jsx';
import { useAuth } from '../auth.jsx';
import { ActivityPill, DeviceState, ago, isStale, useNow } from '../components/live.jsx';
import { Battery, PageHeader, Panel, SignalBars } from '../components/ui.jsx';

export function WearerSelect({ device, wearers, onChanged, width = 220 }) {
    const { message } = App.useApp();
    async function change(v) {
        try {
            await api.patch(`/devices/${device.device_id}`, { current_wearer_id: v ?? null });
            message.success(v ? 'Đã gán người đeo' : 'Đã bỏ gán');
            onChanged?.();
        } catch (err) {
            message.error(errMsg(err));
        }
    }
    return (
        <Select allowClear placeholder="Gán người đeo" style={{ width }} value={device.current_wearer_id ?? undefined}
            onChange={change} showSearch={{ optionFilterProp: 'label' }}
            options={wearers.map((w) => ({
                value: w.id,
                label: w.device_id && w.device_id !== device.device_id ? `${w.full_name} (${w.device_id})` : w.full_name,
            }))} />
    );
}

export default function Devices() {
    const { devices, reloadDevices } = useRealtime();
    const { user } = useAuth();
    const { message } = App.useApp();
    const navigate = useNavigate();
    const now = useNow(1000);
    const [wearers, setWearers] = useState([]);
    const [addOpen, setAddOpen] = useState(false);
    const [search, setSearch] = useState('');
    const [form] = Form.useForm();
    const admin = user.role === 'admin';

    const loadWearers = () => api.get('/wearers').then((r) => setWearers(r.data)).catch(() => {});
    useEffect(() => { loadWearers(); }, []);

    function changed() {
        reloadDevices();
        loadWearers();
    }

    async function add(v) {
        try {
            await api.post('/devices', v);
            setAddOpen(false);
            form.resetFields();
            changed();
        } catch (err) {
            message.error(errMsg(err));
        }
    }

    async function remove(d) {
        try {
            await api.delete(`/devices/${d.device_id}`);
            changed();
        } catch (err) {
            message.error(errMsg(err));
        }
    }

    const stop = (e) => e.stopPropagation();
    const columns = [
        {
            title: 'Mã thiết bị', dataIndex: 'device_id', sorter: (a, b) => a.device_id.localeCompare(b.device_id),
            render: (v, d) => (
                <div>
                    <div className="mono" style={{ fontWeight: 600 }}>{v}</div>
                    <DeviceState device={d} now={now} />
                </div>
            ),
        },
        {
            title: 'Người đeo', key: 'wearer', width: 250,
            render: (_, d) => <div onClick={stop}><WearerSelect device={d} wearers={wearers} onChanged={changed} /></div>,
        },
        {
            title: 'Hoạt động', key: 'act', width: 210,
            render: (_, d) => (
                <Flex gap={6} wrap>
                    <ActivityPill label={isStale(d, now) ? null : d.telemetry?.label} />
                    {d.telemetry?.rec > 0 && d.online && <Tag color="magenta">Đang ghi</Tag>}
                </Flex>
            ),
        },
        { title: 'Firmware', dataIndex: 'firmware_version', width: 110, render: (v, d) => v || d.status?.fw || '—' },
        {
            title: 'Sóng', key: 'rssi', width: 130,
            render: (_, d) => <SignalBars rssi={d.online ? d.telemetry?.rssi || d.status?.rssi : null} showText />,
        },
        { title: 'Pin', dataIndex: 'battery_pct', width: 90, render: (v) => <Battery pct={v} /> },
        {
            title: 'Cập nhật', key: 'seen', width: 140,
            render: (_, d) => <span className="sub">{ago(d.telemetry?.rx_ms || d.last_seen || (d.last_online && new Date(d.last_online).getTime()), now)}</span>,
        },
        ...(admin ? [{
            title: '', key: 'x', width: 56, align: 'right',
            render: (_, d) => (
                <div onClick={stop}>
                    <Popconfirm title={`Xoá thiết bị ${d.device_id}?`} description="Xoá cả cảnh báo, sự kiện và lịch sử của thiết bị."
                        okText="Xoá" cancelText="Huỷ" okButtonProps={{ danger: true }} onConfirm={() => remove(d)}>
                        <Tooltip title="Xoá"><Button type="text" danger icon={<DeleteOutlined />} /></Tooltip>
                    </Popconfirm>
                </div>
            ),
        }] : []),
    ];

    const q = search.trim().toLowerCase();
    const list = Object.values(devices)
        .filter((d) => !q || d.device_id.toLowerCase().includes(q) || (d.wearer_name || '').toLowerCase().includes(q))
        .sort((a, b) => Number(b.online) - Number(a.online) || a.device_id.localeCompare(b.device_id));

    return (
        <>
            <PageHeader title="Thiết bị" count={Object.keys(devices).length}
                extra={(
                    <Flex gap={8}>
                        <Input allowClear prefix={<SearchOutlined className="muted" />} placeholder="Tìm kiếm" style={{ width: 240 }}
                            value={search} onChange={(e) => setSearch(e.target.value)} />
                        {admin && <Button type="primary" icon={<PlusOutlined />} onClick={() => setAddOpen(true)}>Thêm thiết bị</Button>}
                    </Flex>
                )} />
            <Panel styles={{ body: { padding: 0 } }}>
                <Table rowKey="device_id" dataSource={list} columns={columns} pagination={false} scroll={{ x: 1050 }}
                    rowClassName="clickable-row" onRow={(d) => ({ onClick: () => navigate(`/devices/${d.device_id}`) })} />
            </Panel>
            <Modal title="Thêm thiết bị" open={addOpen} onCancel={() => setAddOpen(false)} onOk={() => form.submit()}
                okText="Thêm" cancelText="Huỷ">
                <Form form={form} layout="vertical" onFinish={add} requiredMark={false}>
                    <Form.Item name="device_id" label="Mã thiết bị" rules={[{ required: true, pattern: /^[A-Za-z0-9_-]{1,32}$/, message: 'Mã không hợp lệ' }]}>
                        <Input placeholder="fd-a1b2c3" className="mono" />
                    </Form.Item>
                </Form>
            </Modal>
        </>
    );
}
