// Trạng thái đăng nhập dùng chung
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from './api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
    const [user, setUser] = useState(undefined);   // undefined = đang kiểm tra, null = chưa đăng nhập

    useEffect(() => {
        api.get('/auth/me').then((r) => setUser(r.data)).catch(() => setUser(null));
    }, []);

    const login = useCallback(async (username, password) => {
        const r = await api.post('/auth/login', { username, password });
        setUser(r.data);
    }, []);

    const logout = useCallback(async () => {
        await api.post('/auth/logout').catch(() => {});
        setUser(null);
    }, []);

    return <AuthContext.Provider value={{ user, login, logout }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
    return useContext(AuthContext);
}
