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
    total_fee        DECIMAL(10,2) NOT NULL DEFAULT 0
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
-- Seed: first admin account so a fresh clone can log in.
-- *** CHANGE THIS PASSWORD IMMEDIATELY after your first login ***
-- user_name: admin   password: admin123
-- ------------------------------------------------------------
-- Role MUST be 'super admin' (not 'admin'): dashboard.js removes the
-- Users / Facility Add-ons / Payment Collection nav buttons for 'admin',
-- which made fresh installs look like navigation buttons were missing.
INSERT IGNORE INTO users (user_fullname, user_name, password, user_type)
VALUES ('Administrator', 'admin', 'admin123', 'super admin');
