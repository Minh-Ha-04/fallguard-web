import { Navigate, Route, Routes } from 'react-router-dom';
import { Spin } from 'antd';
import { AuthProvider, useAuth } from './auth.jsx';
import { RealtimeProvider } from './realtime.jsx';
import AppLayout from './components/AppLayout.jsx';
import Login from './pages/Login.jsx';
import Monitor from './pages/Monitor.jsx';
import Alerts from './pages/Alerts.jsx';
import Wearers from './pages/Wearers.jsx';
import WearerDetail from './pages/WearerDetail.jsx';
import Devices from './pages/Devices.jsx';
import DeviceDetail from './pages/DeviceDetail.jsx';
import Users from './pages/Users.jsx';
import Firmware from './pages/Firmware.jsx';

function Guarded() {
    const { user } = useAuth();
    if (user === undefined) {
        return <Spin size="large" fullscreen />;
    }
    if (!user) {
        return <Login />;
    }
    const admin = user.role === 'admin';
    return (
        <RealtimeProvider>
            <Routes>
                <Route element={<AppLayout />}>
                    <Route index element={<Monitor />} />
                    <Route path="alerts" element={<Alerts />} />
                    <Route path="wearers" element={<Wearers />} />
                    <Route path="wearers/:id" element={<WearerDetail />} />
                    <Route path="devices" element={<Devices />} />
                    <Route path="devices/:id" element={<DeviceDetail />} />
                    {admin && <Route path="users" element={<Users />} />}
                    {admin && <Route path="firmware" element={<Firmware />} />}
                    <Route path="*" element={<Navigate to="/" replace />} />
                </Route>
            </Routes>
        </RealtimeProvider>
    );
}

export default function App() {
    return (
        <AuthProvider>
            <Guarded />
        </AuthProvider>
    );
}
