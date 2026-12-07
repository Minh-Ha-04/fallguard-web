// Quản lý người dùng (admin)
import { useCallback, useEffect, useState } from 'react';
import { Avatar, Button, Form, Input, Modal, Popconfirm, Select, Flex, Table, Tag, Tooltip, App } from 'antd';
import { DeleteOutlined, EditOutlined, PlusOutlined } from '@ant-design/icons';
import { api, errMsg } from '../api.js';
import { PageHeader, Panel } from '../components/ui.jsx';
import { useAuth } from '../auth.jsx';

const ROLE = { admin: { vi: 'Quản trị viên', color: 'gold' }, staff: { vi: 'Nhân viên', color: 'blue' } };

export default function Users() {
    const { user } = useAuth();
    const { message } = App.useApp();
    const [rows, setRows] = useState([]);
    const [editing, setEditing] = useState(null);
    const [form] = Form.useForm();

    const load = useCallback(() => api.get('/users').then((r) => setRows(r.data)).catch((e) => message.error(errMsg(e))), [message]);
    useEffect(() => { load(); }, [load]);

    async function save(v) {
        try {
            if (editing.id) {
                await api.patch(`/users/${editing.id}`, { role: v.role, ...(v.password ? { password: v.password } : {}) });
            } else {
                await api.post('/users', v);
            }
            message.success('Đã lưu');
            setEditing(null);
            load();
        } catch (err) {
            message.error(errMsg(err));
        }
    }

    async function remove(u) {
        try {
            await api.delete(`/users/${u.id}`);
            load();
        } catch (err) {
            message.error(errMsg(err));
        }
    }

    const columns = [
        {
            title: 'Tên đăng nhập', dataIndex: 'username',
            render: (v, u) => (
                <Flex align="center" gap={12}>
                    <Avatar style={{ background: '#0b7285', fontWeight: 600 }}>{v[0].toUpperCase()}</Avatar>
                    <span style={{ fontWeight: 600 }}>{v}</span>
                    {u.id === user.id && <Tag>Bạn</Tag>}
                </Flex>
            ),
        },
        { title: 'Vai trò', dataIndex: 'role', width: 180, render: (v) => <Tag color={ROLE[v].color}>{ROLE[v].vi}</Tag> },
        {
            title: '', key: 'x', width: 96, align: 'right',
            render: (_, u) => (
                <Flex gap={4} justify="flex-end">
                    <Tooltip title="Sửa"><Button type="text" icon={<EditOutlined />} onClick={() => setEditing(u)} /></Tooltip>
                    {u.id !== user.id && (
                        <Popconfirm title={`Xoá ${u.username}?`} okText="Xoá" cancelText="Huỷ" okButtonProps={{ danger: true }}
                            onConfirm={() => remove(u)}>
                            <Tooltip title="Xoá"><Button type="text" danger icon={<DeleteOutlined />} /></Tooltip>
                        </Popconfirm>
                    )}
                </Flex>
            ),
        },
    ];

    return (
        <>
            <PageHeader title="Người dùng" count={rows.length}
                extra={<Button type="primary" icon={<PlusOutlined />} onClick={() => setEditing({})}>Thêm người dùng</Button>} />
            <Panel styles={{ body: { padding: 0 } }}>
                <Table rowKey="id" dataSource={rows} columns={columns} pagination={false} />
            </Panel>
            <Modal title={editing?.id ? `Sửa ${editing.username}` : 'Thêm người dùng'} open={Boolean(editing)} destroyOnHidden
                onCancel={() => setEditing(null)} onOk={() => form.submit()} okText="Lưu" cancelText="Huỷ">
                <Form form={form} layout="vertical" onFinish={save} requiredMark={false}
                    initialValues={{ username: editing?.username || '', password: '', role: editing?.role || 'staff' }}>
                    <Form.Item name="username" label="Tên đăng nhập" rules={[{ required: true, min: 3, message: 'Ít nhất 3 ký tự' }]}>
                        <Input disabled={Boolean(editing?.id)} />
                    </Form.Item>
                    <Form.Item name="password" label={editing?.id ? 'Mật khẩu mới' : 'Mật khẩu'}
                        rules={[{ required: !editing?.id, min: 6, message: 'Ít nhất 6 ký tự' }]}>
                        <Input.Password placeholder={editing?.id ? 'Để trống nếu không đổi' : undefined} />
                    </Form.Item>
                    <Form.Item name="role" label="Vai trò">
                        <Select disabled={editing?.id === user.id}
                            options={[{ value: 'staff', label: 'Nhân viên' }, { value: 'admin', label: 'Quản trị viên' }]} />
                    </Form.Item>
                </Form>
            </Modal>
        </>
    );
}
