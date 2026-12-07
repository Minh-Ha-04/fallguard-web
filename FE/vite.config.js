import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Khi phát triển: trang chạy ở :5173, chuyển /api, /fw, /socket.io sang backend :4000 (cùng nguồn → cookie đăng nhập dùng được)
export default defineConfig({
    plugins: [react()],
    build: { chunkSizeWarningLimit: 2500 },   // chạy trong mạng nội bộ, 1 file JS là đủ
    server: {
        port: 5173,
        proxy: {
            '/api': 'http://localhost:4000',
            '/fw': 'http://localhost:4000',
            '/socket.io': { target: 'http://localhost:4000', ws: true },
        },
    },
});
