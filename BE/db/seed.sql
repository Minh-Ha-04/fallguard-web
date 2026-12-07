-- Dữ liệu mẫu cho demo. Chạy SAU schema.sql. Tài khoản: admin / admin123 (đổi mật khẩu sau khi đăng nhập).
USE fallguard;

INSERT IGNORE INTO users (id, username, password_hash, role) VALUES
    (1, 'admin', '$2b$10$DKjEUq.6kwcYcNYLIwC1SeMhwFVERFjP5zmZ9QpHNMVOrHB3DQBMa', 'admin');

INSERT IGNORE INTO wearers (id, full_name) VALUES
    (1, 'Nguyễn Văn An'),
    (2, 'Trần Thị Bình'),
    (3, 'Lê Văn Cường');
