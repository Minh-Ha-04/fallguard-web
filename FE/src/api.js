// Gọi REST API của backend (cùng nguồn, cookie đăng nhập tự gửi kèm)
import axios from 'axios';

export const api = axios.create({ baseURL: '/api', withCredentials: true });

// Lấy câu báo lỗi tiếng Việt từ backend
export function errMsg(err) {
    return err?.response?.data?.error || err?.message || 'Lỗi không xác định';
}
