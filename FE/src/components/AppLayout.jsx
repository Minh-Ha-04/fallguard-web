// Khung trang: thanh bên tối (thu gọn được, trạng thái hệ thống ở đáy) + thanh trên (đồng hồ, chuông cảnh báo, tài khoản)
import { useEffect, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Avatar, Badge, Button, Divider, Dropdown, Flex, Form, Input, Layout, Menu, Modal, Tooltip, App } from 'antd';
import {
    AlertOutlined, BellOutlined, CloudUploadOutlined, DashboardOutlined, DownOutlined, KeyOutlined,
    LogoutOutlined, MenuFoldOutlined, MenuUnfoldOutlined, MobileOutlined, TeamOutlined, UsergroupAddOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import { useAuth } from '../auth.jsx';
import { useRealtime } from '../realtime.jsx';
import { api, errMsg } from '../api.js';
import AlertModal from './AlertModal.jsx';

const { Sider, Header, Content } = Layout;

function Clock() {
    const [now, setNow] = useState(dayjs());
    useEffect(() => {
        const t = setInterval(() => setNow(dayjs()), 1000);
        return () => clearInterval(t);
    }, []);
    const day = now.format('dddd, DD/MM/YYYY');
    return <span className="clock">{day[0].toUpperCase() + day.slice(1)}<b>{now.format('HH:mm:ss')}</b></span>;
}

// Đáy thanh bên: trạng thái kết nối máy chủ + số thiết bị trực tuyến
function SystemStatus({ connected, online, total, collapsed }) {
    const color = connected ? '#32d583' : '#f97066';
    if (collapsed) {
        return (
            <Tooltip placement="right" title={connected ? `Hệ thống hoạt động · ${online}/${total} thiết bị trực tuyến` : 'Mất kết nối máy chủ'}>
                <div className="sider-foot" style={{ display: 'grid', placeItems: 'center', padding: 12 }}>
                    <span className="pulse" style={{ background: color, color }} />
                </div>
            </Tooltip>
        );
    }
    return (
        <div className="sider-foot">
            <Flex align="center" gap={10}>
                <span className="pulse" style={{ background: color, color }} />
                <b>{connected ? 'Hệ thống hoạt động' : 'Mất kết nối máy chủ'}</b>
            </Flex>
            <div style={{ marginTop: 6, paddingLeft: 18 }}>{online}/{total} thiết bị trực tuyến</div>
        </div>
    );
}

export default function AppLayout() {
    const { user, logout } = useAuth();
    const { activeAlerts, connected, devices, setAlarmOpen } = useRealtime();
    const navigate = useNavigate();
    const location = useLocation();
    const { message } = App.useApp();
    const [pwOpen, setPwOpen] = useState(false);
    const [collapsed, setCollapsed] = useState(() => localStorage.getItem('fg_sider') === '1');
    const [form] = Form.useForm();
    const admin = user.role === 'admin';
    const list = Object.values(devices);

    const items = [
        {
            key: 'main', type: 'group', label: collapsed ? null : 'GIÁM SÁT',
            children: [
                { key: '/', icon: <DashboardOutlined />, label: 'Tổng quan' },
                {
                    key: '/alerts', icon: <AlertOutlined />,
                    label: <Flex justify="space-between" align="center">Cảnh báo<Badge count={activeAlerts.length} size="small" /></Flex>,
                },
                { key: '/wearers', icon: <TeamOutlined />, label: 'Người đeo' },
                { key: '/devices', icon: <MobileOutlined />, label: 'Thiết bị' },
            ],
        },
        ...(admin ? [{
            key: 'admin', type: 'group', label: collapsed ? null : 'QUẢN TRỊ',
            children: [
                { key: '/users', icon: <UsergroupAddOutlined />, label: 'Người dùng' },
                { key: '/firmware', icon: <CloudUploadOutlined />, label: 'Firmware' },
            ],
        }] : []),
    ];
    const selected = '/' + (location.pathname.split('/')[1] || '');

    function toggle() {
        localStorage.setItem('fg_sider', collapsed ? '0' : '1');
        setCollapsed(!collapsed);
    }

    async function changePassword(v) {
        try {
            await api.post('/auth/change-password', v);
            message.success('Đã đổi mật khẩu');
            setPwOpen(false);
            form.resetFields();
        } catch (err) {
            message.error(errMsg(err));
        }
    }

    return (
        <Layout style={{ minHeight: '100vh' }}>
            <Sider width={240} collapsedWidth={72} collapsed={collapsed} theme="dark"
                style={{ position: 'sticky', top: 0, height: '100vh', overflow: 'auto' }}>
                <div className="brand" onClick={() => navigate('/')} style={collapsed ? { padding: '0 20px' } : undefined}>
                    <img src="/favicon.svg" alt="" width={32} />
                    {!collapsed && (
                        <div>
                            <div className="brand-name">FallGuard</div>
                            <div className="brand-sub">Giám sát té ngã</div>
                        </div>
                    )}
                </div>
                <Menu theme="dark" mode="inline" selectedKeys={[selected]} items={items} onClick={(e) => navigate(e.key)}
                    style={{ borderInlineEnd: 'none', paddingTop: 8 }} />
                <SystemStatus connected={connected} online={list.filter((d) => d.online).length} total={list.length} collapsed={collapsed} />
            </Sider>
            <Layout>
                <Header style={{ display: 'flex', alignItems: 'center', gap: 18, borderBottom: '1px solid #e7ebf0', position: 'sticky', top: 0, zIndex: 10 }}>
                    <Button type="text" icon={collapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />} onClick={toggle} />
                    <Clock />
                    <div style={{ flex: 1 }} />
                    <Tooltip title={activeAlerts.length ? `${activeAlerts.length} cảnh báo chưa xử lý` : 'Không có cảnh báo'}>
                        <Badge count={activeAlerts.length} size="small" offset={[-4, 4]}>
                            <Button shape="circle" size="large" icon={<BellOutlined />} danger={activeAlerts.length > 0}
                                className={activeAlerts.length ? 'blink-red' : ''}
                                onClick={() => (activeAlerts.length ? setAlarmOpen(true) : navigate('/alerts'))} />
                        </Badge>
                    </Tooltip>
                    <Divider type="vertical" style={{ height: 28, margin: 0 }} />
                    <Dropdown trigger={['click']} menu={{
                        items: [
                            { key: 'pw', icon: <KeyOutlined />, label: 'Đổi mật khẩu', onClick: () => setPwOpen(true) },
                            { type: 'divider' },
                            { key: 'out', icon: <LogoutOutlined />, label: 'Đăng xuất', danger: true, onClick: logout },
                        ],
                    }}>
                        <Flex align="center" gap={10} style={{ cursor: 'pointer' }}>
                            <Avatar style={{ background: 'linear-gradient(135deg, #0b7285, #15aabf)', fontWeight: 600 }}>
                                {user.username[0].toUpperCase()}
                            </Avatar>
                            <div style={{ lineHeight: 1.3 }}>
                                <div style={{ fontWeight: 600, color: '#101828' }}>{user.username}</div>
                                <div className="sub" style={{ fontSize: 12 }}>{admin ? 'Quản trị viên' : 'Nhân viên'}</div>
                            </div>
                            <DownOutlined style={{ fontSize: 10, color: '#98a2b3' }} />
                        </Flex>
                    </Dropdown>
                </Header>
                <Content style={{ padding: '24px 28px 32px', maxWidth: 1640, width: '100%', margin: '0 auto' }}>
                    <Outlet />
                </Content>
            </Layout>
            <AlertModal />
            <Modal title="Đổi mật khẩu" open={pwOpen} onCancel={() => setPwOpen(false)} onOk={() => form.submit()} okText="Lưu"
                cancelText="Huỷ" destroyOnHidden>
                <Form form={form} layout="vertical" onFinish={changePassword} requiredMark={false}>
                    <Form.Item name="old_password" label="Mật khẩu hiện tại" rules={[{ required: true, message: 'Nhập mật khẩu hiện tại' }]}>
                        <Input.Password />
                    </Form.Item>
                    <Form.Item name="new_password" label="Mật khẩu mới" rules={[{ required: true, min: 6, message: 'Ít nhất 6 ký tự' }]}>
                        <Input.Password />
                    </Form.Item>
                </Form>
            </Modal>
        </Layout>
    );
}
