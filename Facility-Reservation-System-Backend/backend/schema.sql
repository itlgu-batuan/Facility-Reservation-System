-- ============================================================
-- Facility Reservation System — database schema
-- Reconstructed from the actual queries in src/routes/*.js
-- (users, facilities, facility_addons, reservations, payments)
--
-- HOW TO USE (MySQL / MariaDB, e.g. via XAMPP phpMyAdmin or CLI):
--   mysql -u root -p < schema.sql
--   -- or open this file in phpMyAdmin > Import > Go
-- ============================================================

CREATE DATABASE IF NOT EXISTS facility_reservation_db;
USE facility_reservation_db;

-- ------------------------------------------------------------
-- users  (login: auth.routes.js, user.routes.js)
-- NOTE: passwords are compared as plain text by the current
-- login code (WHERE user_name = ? AND password = ?), so the
-- seed admin below uses plain text. Change it after first login.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
    user_id       INT AUTO_INCREMENT PRIMARY KEY,
    user_fullname VARCHAR(150) NOT NULL,
    user_name     VARCHAR(150) NOT NULL UNIQUE,
    password      VARCHAR(255) NOT NULL,
    user_type     VARCHAR(50)  NOT NULL DEFAULT 'user',  -- e.g. admin, super admin, user
    created_at    TIMESTAMP    DEFAULT CURRENT_TIMESTAMP
);

-- ------------------------------------------------------------
-- facilities  (facility.routes.js)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS facilities (
    fac_id     INT AUTO_INCREMENT PRIMARY KEY,
    fac_name   VARCHAR(255) NOT NULL,
    fac_cost   DECIMAL(10,2) NOT NULL DEFAULT 0,
    fac_status VARCHAR(50)  NOT NULL DEFAULT 'Available'
);

-- ------------------------------------------------------------
-- facility_addons  (addon.routes.js)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS facility_addons (
    addon_id   INT AUTO_INCREMENT PRIMARY KEY,
    addon_name VARCHAR(255) NOT NULL,
    description TEXT,
    addon_rate DECIMAL(10,2) NOT NULL DEFAULT 0,
    status     VARCHAR(50)  NOT NULL DEFAULT 'active',
    created_at TIMESTAMP    DEFAULT CURRENT_TIMESTAMP
);

-- ------------------------------------------------------------
-- reservations  (reservation.routes.js, dashboard.routes.js)
-- status values used by the code: pending, approved for payment,
-- confirmed, completed, cancelled/rejected, archived
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS reservations (
    res_id           INT AUTO_INCREMENT PRIMARY KEY,
    timestamp        TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    res_fullname     VARCHAR(150) NOT NULL,
    contact          VARCHAR(100),
    res_facility     VARCHAR(255) NOT NULL,
    purpose          TEXT,
    date_of_use      DATE NOT NULL,
    end_date         DATE NULL,
    start_time       TIME NOT NULL,
    end_time         TIME NOT NULL,
    status           VARCHAR(50) NOT NULL DEFAULT 'pending',
    control_number   VARCHAR(50) NULL,
    gym_fee_details  TEXT NULL,          -- JSON string
    day_schedules    LONGTEXT NULL,      -- JSON per-day schedule and billing option
    total_fee        DECIMAL(10,2) NOT NULL DEFAULT 0,
    is_free          TINYINT(1) NOT NULL DEFAULT 0,
    free_category    VARCHAR(100) NULL,  -- Government Event / Public School Event / Other
    free_reason      VARCHAR(255) NULL,  -- optional details / justification for free use
    is_special_event TINYINT(1) NOT NULL DEFAULT 0, -- priority event (auto-moves conflicting bookings)
    special_event_name VARCHAR(255) NULL -- user-specified name of the important event
);

-- ------------------------------------------------------------
-- payments  (payment.routes.js, history.routes.js)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS payments (
    payment_id     INT AUTO_INCREMENT PRIMARY KEY,
    res_id         INT NOT NULL,
    or_number      VARCHAR(100),
    amount_paid    DECIMAL(10,2) NOT NULL DEFAULT 0,
    facility_fee   DECIMAL(10,2) NOT NULL DEFAULT 0,
    payment_date   DATE NULL,
    collector_name VARCHAR(150),
    selected_addons TEXT NULL,           -- JSON string
    created_at     TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    -- NOTE: no FK on res_id, matching the original database exactly.
);

-- ------------------------------------------------------------
-- app_settings  (settings.routes.js)
-- Key/value store for Super Admin price settings (gym_fee_catalog JSON).
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS app_settings (
    setting_key   VARCHAR(100) NOT NULL PRIMARY KEY,
    setting_value LONGTEXT     NOT NULL,
    updated_at    TIMESTAMP    DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

-- ------------------------------------------------------------
-- Seed users: actual accounts copied from the original device database.
-- Owner: export users table as INSERTs on the original device and paste between the markers below.
-- Sidebar by role: super admin.full; admin limited; collecting officer restricted.
-- BEGIN SEED USERS
INSERT IGNORE INTO users (user_fullname, user_name, password, user_type)
VALUES ('System Administrator', 'admin', 'admin123', 'super admin');
-- END SEED USERS

-- ------------------------------------------------------------
-- Seed facilities + add-ons: actual rows from the original
-- device, so a fresh clone is not missing Facilities data
-- (empty table made the Facilities page / reservation dropdown
-- look broken on other devices).
-- ------------------------------------------------------------
INSERT IGNORE INTO facilities (fac_id, fac_name, fac_cost, fac_status) VALUES
(1, 'Municipal Gymnasium', 1500.00, 'Available');

INSERT IGNORE INTO facility_addons (addon_id, addon_name, description, addon_rate, status) VALUES
(1, 'chairs', '', 0.10, 'active');
