// Đăng nhập: bên trái nhận diện sản phẩm, bên phải form
import { useState } from 'react';
import { Alert, Button, Flex, Form, Input } from 'antd';
import { LockOutlined, UserOutlined } from '@ant-design/icons';
import { useAuth } from '../auth.jsx';
import { errMsg } from '../api.js';
import { unlockAudio } from '../sound.js';

export default function Login() {
    const { login } = useAuth();
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);

    async function onFinish(v) {
        unlockAudio();                      // cú bấm đăng nhập cho phép trang phát âm báo về sau
        setLoading(true);
        setError('');
        try {
            await login(v.username, v.password);
        } catch (err) {
            setError(errMsg(err));
        } finally {
            setLoading(false);
        }
    }

    return (
        <div style={{ minHeight: '100vh', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))' }}>
            <div style={{
                background: 'linear-gradient(160deg, #0f2a3d 0%, #0b5566 60%, #0b7285 100%)', color: '#fff',
                padding: '56px 64px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between',
            }}>
                <Flex align="center" gap={12}>
                    <img src="/favicon.svg" alt="" width={40} />
                    <span style={{ fontSize: 22, fontWeight: 700 }}>FallGuard</span>
                </Flex>
                <div>
                    <h1 style={{ fontSize: 36, lineHeight: 1.25, margin: '0 0 14px', maxWidth: 480, fontWeight: 700, letterSpacing: -0.5 }}>
                        Giám sát té ngã thời gian thực
                    </h1>
                    <p style={{ color: '#a9c7d3', fontSize: 16, maxWidth: 440, margin: 0 }}>
                        Phát hiện ngã trên thiết bị đeo, cảnh báo tức thì tới nhân viên trực.
                    </p>
                </div>
                <span style={{ color: '#7fa3b3', fontSize: 13 }}>© {new Date().getFullYear()} FallGuard</span>
            </div>
            <div style={{ display: 'grid', placeItems: 'center', padding: 32, background: '#fff' }}>
                <div style={{ width: '100%', maxWidth: 360 }}>
                    <h2 style={{ fontSize: 26, fontWeight: 700, margin: '0 0 28px', color: '#101828' }}>Đăng nhập</h2>
                    {error && <Alert type="error" title={error} showIcon style={{ marginBottom: 16 }} />}
                    <Form layout="vertical" onFinish={onFinish} size="large" requiredMark={false}>
                        <Form.Item name="username" label="Tên đăng nhập" rules={[{ required: true, message: 'Nhập tên đăng nhập' }]}>
                            <Input prefix={<UserOutlined className="muted" />} autoFocus autoComplete="username" />
                        </Form.Item>
                        <Form.Item name="password" label="Mật khẩu" rules={[{ required: true, message: 'Nhập mật khẩu' }]}>
                            <Input.Password prefix={<LockOutlined className="muted" />} autoComplete="current-password" />
                        </Form.Item>
                        <Button type="primary" htmlType="submit" block loading={loading} style={{ marginTop: 8 }}>Đăng nhập</Button>
                    </Form>
                </div>
            </div>
        </div>
    );
}
