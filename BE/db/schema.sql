-- =====================================================================================================
-- CSDL hệ thống giám sát té ngã (viện dưỡng lão). Chạy `npm run db:init` (tạo bảng + bỏ cột cũ nếu có).
-- Mở sơ đồ ER: Workbench → Database → Reverse Engineer → chọn schema `fallguard`.
-- =====================================================================================================
CREATE DATABASE IF NOT EXISTS fallguard CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE fallguard;

-- Người dùng (nhân viên đăng nhập web)
CREATE TABLE IF NOT EXISTS users (
    id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY COMMENT 'Mã người dùng',
    username      VARCHAR(50)  NOT NULL UNIQUE           COMMENT 'Tên đăng nhập',
    password_hash VARCHAR(100) NOT NULL                  COMMENT 'Mật khẩu đã băm (bcrypt)',
    role          ENUM('admin', 'staff') NOT NULL DEFAULT 'staff' COMMENT 'Vai trò'
) ENGINE = InnoDB COMMENT = 'Người dùng';

-- Người đeo thiết bị (người cao tuổi)
CREATE TABLE IF NOT EXISTS wearers (
    id        INT UNSIGNED AUTO_INCREMENT PRIMARY KEY COMMENT 'Mã người đeo',
    full_name VARCHAR(100) NOT NULL                   COMMENT 'Họ và tên'
) ENGINE = InnoDB COMMENT = 'Người đeo thiết bị';

-- Thiết bị (ESP32-S3). device_id = mã in trong log khởi động, vd fd-a1b2c3
CREATE TABLE IF NOT EXISTS devices (
    device_id         VARCHAR(32) PRIMARY KEY          COMMENT 'Mã thiết bị',
    firmware_version  VARCHAR(32) NULL                 COMMENT 'Phiên bản firmware',
    current_wearer_id INT UNSIGNED NULL UNIQUE         COMMENT 'Mã người đang đeo thiết bị (mỗi người tối đa 1 thiết bị)',
    is_active         TINYINT(1) NOT NULL DEFAULT 0    COMMENT 'Trạng thái hoạt động (1 = đang trực tuyến)',
    battery_pct       TINYINT UNSIGNED NULL            COMMENT 'Phần trăm pin (chưa đo, để NULL – dùng sau)',
    last_online       DATETIME NULL                    COMMENT 'Thời điểm trực tuyến gần nhất',
    CONSTRAINT fk_devices_wearer FOREIGN KEY (current_wearer_id) REFERENCES wearers (id) ON DELETE SET NULL
) ENGINE = InnoDB COMMENT = 'Thiết bị';

-- Cảnh báo ngã / SOS
CREATE TABLE IF NOT EXISTS alerts (
    id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY COMMENT 'Mã cảnh báo',
    device_id   VARCHAR(32) NOT NULL                       COMMENT 'Mã thiết bị',
    wearer_id   INT UNSIGNED NULL                          COMMENT 'Mã người đeo (lúc xảy ra)',
    alert_type  ENUM('fall', 'sos') NOT NULL               COMMENT 'Loại cảnh báo',
    confidence  DECIMAL(4, 3) NULL                         COMMENT 'Độ tin cậy của mô hình AI (xác suất Fall, 0–1); SOS = NULL',
    is_resolved TINYINT(1) NOT NULL DEFAULT 0              COMMENT 'Đã xử lý hay chưa',
    created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT 'Thời điểm nhận cảnh báo',
    CONSTRAINT fk_alerts_device FOREIGN KEY (device_id) REFERENCES devices (device_id) ON DELETE CASCADE,
    CONSTRAINT fk_alerts_wearer FOREIGN KEY (wearer_id) REFERENCES wearers (id) ON DELETE SET NULL,
    INDEX idx_alerts_created (created_at),
    INDEX idx_alerts_resolved (is_resolved, created_at)
) ENGINE = InnoDB COMMENT = 'Cảnh báo';

-- Sự kiện thiết bị: trực tuyến / mất kết nối / khởi động / tắt còi / OTA
CREATE TABLE IF NOT EXISTS device_events (
    id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY COMMENT 'Mã sự kiện',
    device_id   VARCHAR(32) NOT NULL                       COMMENT 'Mã thiết bị',
    wearer_id   INT UNSIGNED NULL                          COMMENT 'Mã người đeo (lúc xảy ra)',
    event_type  ENUM('online', 'offline', 'boot', 'siren_off', 'ota_ok', 'ota_fail')
                NOT NULL                                   COMMENT 'Loại sự kiện',
    description VARCHAR(255) NULL                          COMMENT 'Mô tả sự kiện',
    created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT 'Thời điểm xảy ra',
    CONSTRAINT fk_events_device FOREIGN KEY (device_id) REFERENCES devices (device_id) ON DELETE CASCADE,
    CONSTRAINT fk_events_wearer FOREIGN KEY (wearer_id) REFERENCES wearers (id) ON DELETE SET NULL,
    INDEX idx_events_created (created_at),
    INDEX idx_events_type (event_type, created_at)
) ENGINE = InnoDB COMMENT = 'Sự kiện thiết bị';

-- Thời gian từng hoạt động mỗi phút (backend gom từ các tin telemetry 0,5 s) → lịch sử hoạt động.
-- Mỗi thiết bị 1 dòng / phút (1 440 dòng / ngày), backend tự xoá dòng cũ hơn 90 ngày.
CREATE TABLE IF NOT EXISTS telemetry_minutes (
    id         BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY COMMENT 'Mã dòng',
    device_id  VARCHAR(32) NOT NULL                       COMMENT 'Mã thiết bị',
    wearer_id  INT UNSIGNED NULL                          COMMENT 'Mã người đeo (lúc đó)',
    minute     DATETIME NOT NULL                          COMMENT 'Đầu phút (giây = 0)',
    walk_s     DECIMAL(4, 1) NOT NULL DEFAULT 0           COMMENT 'Số giây đi bộ',
    run_s      DECIMAL(4, 1) NOT NULL DEFAULT 0           COMMENT 'Số giây chạy',
    idle_s     DECIMAL(4, 1) NOT NULL DEFAULT 0           COMMENT 'Số giây đứng / ngồi / nằm yên (Idle)',
    CONSTRAINT fk_tm_device FOREIGN KEY (device_id) REFERENCES devices (device_id) ON DELETE CASCADE,
    CONSTRAINT fk_tm_wearer FOREIGN KEY (wearer_id) REFERENCES wearers (id) ON DELETE SET NULL,
    UNIQUE KEY uq_tm_device_minute (device_id, minute),
    INDEX idx_tm_wearer_minute (wearer_id, minute),
    INDEX idx_tm_minute (minute)
) ENGINE = InnoDB COMMENT = 'Thời gian hoạt động mỗi phút';

-- Phiên thu thập dữ liệu chuyển động 100 Hz. Dữ liệu ở file CSV Web/BE/data/recordings/rec-<id>.csv
CREATE TABLE IF NOT EXISTS recordings (
    id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY COMMENT 'Mã phiên',
    device_id    VARCHAR(32) NOT NULL                     COMMENT 'Mã thiết bị',
    wearer_id    INT UNSIGNED NULL                        COMMENT 'Mã người đeo (lúc ghi)',
    label        VARCHAR(50) NULL                         COMMENT 'Nhãn do người ghi tự nhập (vd: đi bộ, ngã trước)',
    started_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT 'Bắt đầu',
    ended_at     DATETIME NULL                            COMMENT 'Kết thúc (NULL = đang ghi)',
    sample_count INT UNSIGNED NOT NULL DEFAULT 0          COMMENT 'Số mẫu đã nhận',
    CONSTRAINT fk_rec_device FOREIGN KEY (device_id) REFERENCES devices (device_id) ON DELETE CASCADE,
    CONSTRAINT fk_rec_wearer FOREIGN KEY (wearer_id) REFERENCES wearers (id) ON DELETE SET NULL,
    INDEX idx_rec_device (device_id, started_at)
) ENGINE = InnoDB COMMENT = 'Phiên thu thập dữ liệu';
