import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { ConfigProvider, App as AntApp } from 'antd';
import viVN from 'antd/locale/vi_VN';
import dayjs from 'dayjs';
import 'dayjs/locale/vi';
import relativeTime from 'dayjs/plugin/relativeTime';
import App from './App.jsx';
import { unlockAudio } from './sound.js';
import './styles.css';

dayjs.locale('vi');
dayjs.extend(relativeTime);

// Trình duyệt chỉ cho phát âm báo sau một cú bấm: mở khoá ở cú bấm đầu tiên bất kỳ (kể cả khi đã đăng nhập sẵn)
document.addEventListener('click', unlockAudio);

// Màu chủ đạo xanh y tế; thanh bên tối, nội dung nền xám rất nhạt
const theme = {
    token: {
        colorPrimary: '#0b7285',
        colorInfo: '#0b7285',
        colorSuccess: '#12b76a',
        colorWarning: '#f79009',
        colorError: '#f04438',
        colorBgLayout: '#f4f6fa',
        colorBorderSecondary: '#eef1f4',
        colorText: '#1d2939',
        colorTextSecondary: '#667085',
        colorTextTertiary: '#98a2b3',
        fontSize: 14,
        borderRadius: 8,
        controlHeight: 36,
        fontFamily: "'Segoe UI', Inter, Roboto, 'Helvetica Neue', Arial, sans-serif",
    },
    components: {
        Layout: { siderBg: '#0d2233', headerBg: '#ffffff', headerHeight: 64, headerPadding: '0 28px', bodyBg: '#f4f6fa' },
        Menu: {
            darkItemBg: '#0d2233', darkSubMenuItemBg: '#0d2233', darkItemColor: 'rgba(255,255,255,0.68)',
            darkItemHoverBg: 'rgba(255,255,255,0.06)', darkItemSelectedBg: '#0b7285', darkGroupTitleColor: '#5f7c90',
            itemHeight: 42, itemMarginInline: 12, itemBorderRadius: 9, iconSize: 16,
        },
        Card: { headerFontSize: 15, headerHeight: 54, bodyPadding: 20 },
        Table: { headerBg: '#f9fafb', headerColor: '#667085', headerSplitColor: 'transparent', rowHoverBg: '#f6fafb', cellPaddingBlock: 13 },
        Tabs: { titleFontSize: 14 },
        Segmented: { itemSelectedColor: '#0b7285', trackBg: '#eaeef2' },
        Breadcrumb: { lastItemColor: '#475467' },
    },
};

ReactDOM.createRoot(document.getElementById('root')).render(
    <React.StrictMode>
        <ConfigProvider locale={viVN} theme={theme}>
            <AntApp>
                <BrowserRouter>
                    <App />
                </BrowserRouter>
            </AntApp>
        </ConfigProvider>
    </React.StrictMode>,
);
