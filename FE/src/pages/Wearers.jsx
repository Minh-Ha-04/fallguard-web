// Danh sách người đeo: thiết bị đang đeo, hoạt động hiện tại, cảnh báo. Bấm 1 dòng → trang chi tiết.
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Flex, Form, Input, Modal, Popconfirm, Table, Tag, Tooltip, App } from 'antd';
import { DeleteOutlined, EditOutlined, PlusOutlined, SearchOutlined } from '@ant-design/icons';
import { api, errMsg } from '../api.js';
import { useRealtime } from '../realtime.jsx';
import { ActivityPill, DeviceState, isStale, useNow } from '../components/live.jsx';
import { PageHeader, Panel, WearerAvatar } from '../components/ui.jsx';

// Hộp thoại thêm / sửa người đeo; wearer = null → đóng, {} → thêm mới, {id, full_name} → sửa
export function WearerModal({ wearer, onClose, onSaved }) {
    const { message } = App.useApp();
    const [form] = Form.useForm();

    async function save(v) {
        try {
            if (wearer.id) {
                await api.patch(`/wearers/${wearer.id}`, v);
            } else {
                await api.post('/wearers', v);
            }
            message.success('Đã lưu');
            onSaved?.();
            onClose();
        } catch (err) {
            message.error(errMsg(err));
        }
    }

    return (
        <Modal title={wearer?.id ? 'Sửa người đeo' : 'Thêm người đeo'} open={Boolean(wearer)} onCancel={onClose}
            onOk={() => form.submit()} okText="Lưu" cancelText="Huỷ" destroyOnHidden>
            <Form form={form} layout="vertical" onFinish={save} requiredMark={false} initialValues={{ full_name: wearer?.full_name || '' }}>
                <Form.Item name="full_name" label="Họ và tên" rules={[{ required: true, message: 'Nhập họ tên' }]}>
                    <Input autoFocus maxLength={100} />
                </Form.Item>
            </Form>
        </Modal>
    );
}

export default function Wearers() {
    const { message } = App.useApp();
    const navigate = useNavigate();
    const { devices } = useRealtime();
    const now = useNow(1000);
    const [rows, setRows] = useState([]);
    const [loading, setLoading] = useState(false);
    const [editing, setEditing] = useState(null);
    const [search, setSearch] = useState('');

    const load = useCallback(async () => {
        setLoading(true);
        try {
            setRows((await api.get('/wearers')).data);
        } catch (err) {
            message.error(errMsg(err));
        } finally {
            setLoading(false);
        }
    }, [message]);

    useEffect(() => { load(); }, [load]);

    async function remove(w) {
        try {
            await api.delete(`/wearers/${w.id}`);
            load();
        } catch (err) {
            message.error(errMsg(err));
        }
    }

    const stop = (e) => e.stopPropagation();
    const columns = [
        {
            title: 'Họ và tên', dataIndex: 'full_name', sorter: (a, b) => a.full_name.localeCompare(b.full_name),
            render: (v, r) => (
                <Flex align="center" gap={12}>
                    <WearerAvatar id={r.id} name={v} size={36} />
                    <span style={{ fontWeight: 600 }}>{v}</span>
                </Flex>
            ),
        },
        {
            title: 'Thiết bị', dataIndex: 'device_id', width: 220,
            render: (v) => (v ? (
                <div>
                    <div className="mono">{v}</div>
                    <DeviceState device={devices[v]} now={now} />
                </div>
            ) : <span className="muted">—</span>),
        },
        {
            title: 'Hoạt động', key: 'act', width: 200,
            render: (_, r) => {
                const d = r.device_id && devices[r.device_id];
                return d ? <ActivityPill label={isStale(d, now) ? null : d.telemetry?.label} /> : <span className="muted">—</span>;
            },
        },
        {
            title: 'Cảnh báo', key: 'alerts', width: 170,
            sorter: (a, b) => a.open_alerts - b.open_alerts || a.alert_count - b.alert_count,
            render: (_, r) => (r.open_alerts > 0
                ? <Tag color="error">{r.open_alerts} chưa xử lý</Tag>
                : <span className="sub">{r.alert_count || '—'}</span>),
        },
        {
            title: '', key: 'x', width: 96, align: 'right',
            render: (_, r) => (
                <Flex gap={4} justify="flex-end" onClick={stop}>
                    <Tooltip title="Sửa"><Button type="text" icon={<EditOutlined />} onClick={() => setEditing(r)} /></Tooltip>
                    <Popconfirm title={`Xoá ${r.full_name}?`} okText="Xoá" cancelText="Huỷ" okButtonProps={{ danger: true }}
                        onConfirm={() => remove(r)}>
                        <Tooltip title="Xoá"><Button type="text" danger icon={<DeleteOutlined />} /></Tooltip>
                    </Popconfirm>
                </Flex>
            ),
        },
    ];

    const q = search.trim().toLowerCase();
    const data = q ? rows.filter((r) => r.full_name.toLowerCase().includes(q) || (r.device_id || '').toLowerCase().includes(q)) : rows;

    return (
        <>
            <PageHeader title="Người đeo" count={rows.length}
                extra={(
                    <Flex gap={8}>
                        <Input allowClear prefix={<SearchOutlined className="muted" />} placeholder="Tìm kiếm" style={{ width: 240 }}
                            value={search} onChange={(e) => setSearch(e.target.value)} />
                        <Button type="primary" icon={<PlusOutlined />} onClick={() => setEditing({})}>Thêm người đeo</Button>
                    </Flex>
                )} />
            <Panel styles={{ body: { padding: 0 } }}>
                <Table rowKey="id" loading={loading} dataSource={data} columns={columns} pagination={{ pageSize: 20, hideOnSinglePage: true }}
                    rowClassName="clickable-row" onRow={(r) => ({ onClick: () => navigate(`/wearers/${r.id}`) })} scroll={{ x: 800 }} />
            </Panel>
            <WearerModal wearer={editing} onClose={() => setEditing(null)} onSaved={load} />
        </>
    );
}
