# Facility Reservation System — Comprehensive System Scan Report

**Generated:** 2026-12-28
**Working Directory:** `c:\Facility_system_BATUAN\Facility-Reservation-System`
**Git Status:** Clean (on branch `main`)

---

## 1. PROJECT OVERVIEW

A full-stack reservation system with:

- **Backend**: Express.js API (port 3001) + MySQL/MariaDB database
- **Frontend**: Static Bootstrap 5 pages served by Express (port 3000), vanilla JavaScript modules
- **Deployment**: Ready for Render.com (single web service deploying backend only)
- **Authentication**: Plain-text password comparison (`user_name` + `password`)
- **Roles**: `super admin` (full access), `admin` (limited), `collecting officer` (payments/history/archive), `gymnasium user` (schedule/history only)

---

## 2. REPOSITORY STRUCTURE

```
Facility-Reservation-System/
├── Facility-Reservation-System-Backend/backend/    # Express API server
│   ├── server.js                                  # Entry point, auto-expire + schema migration
│   ├── schema.sql                                 # Database schema + seed data
│   ├── src/config/db.js                           # MySQL connection pool
│   ├── src/middleware/                            # auth.js, rateLimit.js
│   └── src/routes/                                # 8 route modules
│       ├── auth.routes.js                         # POST /login, GET user info
│       ├── user.routes.js                         # CRUD users, profile pics, passwords, gymnasium user role
│       ├── facility.routes.js                     # CRUD facilities, addons
│       ├── reservation.routes.js                  # CRUD reservations, availability, status summary
│       ├── addon.routes.js                        # CRUD facility addons
│       ├── payment.routes.js                      # Record payments, retrieve by reservation/res_id
│       ├── history.routes.js                      # Completed reservations with payment info
│       └── dashboard.routes.js                    # Pending count, reports (role-gated)
├── Facility-Reservation-System-Frontend/public/   # Static UI (Bootstrap + vanilla JS)
│   ├── index.html, login.html, profile.html, users.html
│   ├── dashboard.html                             # Hub page (all other pages load into it)
│   ├── reservations.html, facilities.html, facility-addons.html
│   ├── gymnasium-schedule.html, gymnasium-history.html, gymnasium-users.html
│   ├── payment-collection.html, reports.html, archive.html
│   └── js/                                        # ~25 JS modules (dashboard.js + page-specific)
└── README.md                                      # Full setup & deployment guide
```

---

## 3. BACKEND API ENDPOINTS (Full Enumeration)

### Auth
- `GET /api/auth` → login check (validates `user_name`/`password`)
- `POST /api/auth/login` → returns `{ success, user: { id, name, role } }`

### Users
- `GET /api/users` → all users (super admin only effectively)
- `POST /api/users` → create user
- `GET /api/users/:id` → single user
- `PUT /api/users/:id` → update user (fullname, username, user_type)
- `DELETE /api/users/:id` → delete user (protects last super admin)
- `GET /api/users/:id/profile-picture` → serve profile image
- `PUT /api/users/:id/profile` → update profile pic
- `PUT /api/users/:id/password` → change password
- `GET /api/users/role/gymnasium` → users with `user_type = 'gymnasium user'`

### Facilities
- `GET /api/facilities` → all facilities
- `POST /api/facilities` → add facility
- `GET /api/facilities/:id` → single facility
- `PUT /api/facilities/:id` → update facility
- `DELETE /api/facilities/:id` → delete facility

### Addons
- `GET /api/addons` → active addons only
- `GET /api/addons/:id` → single addon
- `POST /api/addons` → create addon
- `PUT /api/addons/:id` → update addon
- `DELETE /api/addons/:id` → delete addon

### Reservations
- `GET /api/reservations` → all non-archived reservations (filters by status)
- `GET /api/reservations/availability` → conflict check for date/facility
- `GET /api/reservations/dashboard/pending-count` → count pending
- `GET /api/reservations/stats/summary` → counts by status (pending/approved/confirmed)
- `GET /api/reservations/recent-confirmed` → last 10 confirmed
- `GET /api/reservations/:id` → single reservation
- `POST /api/reservations` → create reservation (key feature: `is_free`, `free_category`, `free_reason`)
- `PUT /api/reservations/:id` → update reservation (preserves free fields logic)
- `PUT /api/reservations/:id/archive` → archive reservation
- `PUT /api/reservations/:id/restore` → restore from archive
- `DELETE /api/reservations/:id` → delete reservation

### History (Completed)
- `GET /api/history` → completed reservations with latest payment (role-gated, super admin/admin/full)

### Payments
- `POST /api/payments` → record payment (super admin / collecting officer only)
- `GET /api/payments/:id` → single payment
- `GET /api/payments/by-reservation/:reservationId` → latest payment for a reservation

### Dashboard Reports
- `GET /api/dashboard/reports` → weekly/monthly reports (admin/super admin only)
- `GET /api/dashboard/pending-count` → alias for reservations/dashboard/pending-count

---

## 4. DATABASE SCHEMA (Key Tables & Columns)

| Table | Key Columns | Notes |
|---|---|---|
| `users` | `user_id`, `user_name` (UNIQUE), `password`, `user_type` | Passwords stored as plain text |
| `facilities` | `fac_id`, `fac_name`, `fac_cost`, `fac_status` | Municipal Gymnasium (fac_cost=1500) + chairs addon |
| `facility_addons` | `addon_id`, `addon_name`, `addon_rate`, `status` | Chairs: ₱0.10/unit |
| `reservations` | `res_id`, `res_fullname`, `contact`, `res_facility`, `purpose`, `date_of_use`, `end_date`, `start_time`, `end_time`, `status`, `control_number`, `gym_fee_details` (JSON), `total_fee`, `is_free`, `free_category`, `free_reason` | **New columns from recent commits**: `is_free` (TINYINT), `free_category` (VARCHAR(100)), `free_reason` (VARCHAR(255)) |
| `payments` | `payment_id`, `res_id`, `or_number`, `amount_paid`, `facility_fee`, `payment_date`, `collector_name`, `selected_addons` (JSON) | OR number format: `OR-` + digits |

**Schema migration** (`server.js:53-68`): On every startup, checks if `is_free`, `free_category`, `free_reason` columns exist on `reservations` and adds them if missing (via `ALTER TABLE`).

---

## 5. KEY FEATURES & RECENT CHANGES

### Free-of-Charge / Free-Use Events (Recent commits `c1acc24` + `d028bd2`)

**What was added:**
- Three new columns on `reservations`: `is_free` (TINYINT DEFAULT 0), `free_category` (VARCHAR(100)), `free_reason` (VARCHAR(255))
- Frontend UI: "Package Free" checkbox on reservation modal (`newResIsFree`), free category dropdown, free reason textarea
- Backend logic in `reservation.routes.js:normalizeFreeFields()` validates: category required; if "Other", reason required
- Frontend fee computation in `gymnasiumFees.js:computeGymnasiumFeeBreakdown()`: when `packageWaived = true`, package fee = 0, but standard fees (permits, deposit), add-ons, and operator fees still apply
- UI messaging: "Gym rental package is FREE for this event. Mayor's Permit, Police Certification, garbage deposit, add-ons, and operator fees still apply."

**How it works end-to-end:**
1. User checks "Package Free" checkbox on reservation form (gymnasium facility only)
2. Frontend validates: category must be selected; if "Other", reason must be provided
3. Backend `normalizeFreeFields()`: sets `is_free=1` only if facility contains "gymnasium" AND `is_free` is true AND category is valid
4. On save: `gym_fee_details` JSON stored with package name, residency, days, totals; `total_fee` set accordingly
5. UI renders "Package Free" badge on reservation list and history views
6. Payment collection: permits, add-ons, operator fees still collected even when package is free

### Gymnasium Schedule & Fee Breakdown
- 6 rental packages (pkg_1_1 through pkg_4, with pkg_3 = Package 2 FREE + Industrial Fan, pkg_4 = Package 3 FREE + Built-in Stage LED Wall Screen)
- Residency: resident / non_resident rate differentiation
- Standard fees: Mayor's Permit (₱200/day), Police Certification (₱100), Garbage Deposit (₱1000)
- Add-ons: Digital Shoot/Clock/Score Board/Timer (₱200)
- Personnel: Caretaker, LED Wall, Stage Lighting, Sound System, Utility (₱500/day or night)
- Context: Weekend / Holiday / Night Overtime affects operator eligibility
- **Free package flow**: When `is_free=1` and facility is gymnasium, package fee = 0, but all other fees render in the UI with explanatory text

### Role-Based Access Control
| Role | Visible sidebar pages (9 total) |
|---|---|
| `super admin` | All 9: Overview, Reservations, Facilities, Facility Add-ons, Users, Payment Collection, History, Archive, Reports |
| `admin` | 6: Overview, Reservations, Facilities, History, Archive, Reports (NO Users, NO Add-ons, NO Payment Collection) |
| `collecting officer` | 4: Overview, Payment Collection, History, Archive |
| `gymnasium user` | 1: Gymnasium Schedule (redirects from dashboard on login) |

**Page-level gates** (`dashboard.js:338-357`):
- `users`: super admin only
- `facility-addons`: super admin only
- `payment-collection`: super admin or collecting officer
- `reservations`: super admin or admin
- `facilities`: super admin or admin
- `gymnasium-schedule`, `gymnasium-history`, `gymnasium-users`: gymnasium user or super admin or admin

### Auto-Complete Completed Reservations
- `server.js:70-100`: Every 60 seconds, reserves where `COALESCE(end_date, date_of_use), end_time <= NOW()` and status in ('pending', 'approved for payment', 'confirmed') are auto-set to 'completed'

---

## 6. FRONTEND PAGES → JS MODULES MAP

| HTML Page | Loaded JS Modules | Data-page |
|---|---|---|
| `login.html` | (none specific) | — |
| `index.html` | (none specific) | — |
| `dashboard.html` | `dashboard.js` | dashboard |
| `reservations.html` | `dashboard.js`, `reservations.js` | reservations |
| `facilities.html` | `dashboard.js` | facilities |
| `facility-addons.html` | `dashboard.js`, `facilityAddons.js` | facility-addons |
| `gymnasium-schedule.html` | `dashboard.js`, `gymnasiumSchedule.js` | gymnasium-schedule |
| `gymnasium-history.html` | `dashboard.js`, `gymnasiumHistory.js` | gymnasium-history |
| `gymnasium-users.html` | `dashboard.js`, `gymnasiumUsers.js` | gymnasium-users |
| `payment-collection.html` | `dashboard.js`, `paymentCollection.js` | payment-collection |
| `reports.html` | `dashboard.js`, `reports.js` | reports |
| `archive.html` | `dashboard.js`, `archive.js` | archive |
| `users.html` | `dashboard.js`, `users.js` | users |
| `profile.html` | `dashboard.js`, `profile.js` | profile |

**Core JS modules** (beyond dashboard.js):
- `utils.js` — `escapeHtml`, `formatDate`, `formatPeso`, `getStatusClass`, `showToast`, greeting, roleMap, initSidebarControls, initSettingsAction
- `charts.js` — `renderOverviewCharts` (dashboard only)
- `dashboardStats.js` — load dashboard stats + API calls
- `reservations.js` — fetchReservations, renderReservationsTable, editReservation, saveReservation, initReservationsPage
- `gymnasiumFees.js` — GYMNASIUM_STANDARD_FEES, GYMNASIUM_PACKAGES, GYMNASIUM_ADDONS, GYMNASIUM_PERSONNEL, isGymnasiumFacility, formatPeso, detectScheduleContext, createDefaultGymFeeConfig, parseGymFeeDetails, computeGymnasiumFeeBreakdown
- `gymnasiumSchedule.js` — initGymnasiumSchedulePage, FullCalendar init
- `gymnasiumHistory.js` — fetchGymnasiumHistory, renderHistoryRows, applySearch, isFreeRecord
- `gymnasiumUsers.js` — initGymnasiumUsersPage (show gymnasium manager accounts)
- `paymentCollection.js` — initPaymentCollectionPage
- `users.js` — initUsersPage, user management on sidebar
- `facilities.js` — initFacilitiesPage
- `facilityAddons.js` — initFacilityAddonsPage
- `reports.js` — render reports page
- `archive.js` — archive page
- `profile.js` — profile settings
- `addonUtils.js` — addon checklist, selection save/load
- `config.js` — configuration constants
- `script.js` — general scripts
- `tailwind-cdn.js` — Tailwind CDN setup
- `uiMotion.js` — UI motion/animation utilities
- `receiptLetter.js` — receipt letter generation

---

## 7. INTEGRATION FLOWS

### Reservation Creation Flow
1. User fills form → `newResFacility` change → `syncFreeUseUi()` shows/hides free category/reason fields
2. User toggles "Package Free" checkbox → `syncFreeUseUi()` → shows/hides fee details, computes breakdown via `computeGymnasiumFeeBreakdown()`
3. User clicks "Save" → `saveReservation()` builds reservation object with:
   - `is_free`, `free_category`, `free_reason` (if applicable)
   - `gym_fee_details` (JSON from `buildGymFeeDetailsPayload(computeGymnasiumFeeBreakdown(...))`)
   - `total_fee` (from breakdown)
4. Frontend sends `POST /api/reservations`
5. Backend `normalizeFreeFields()` validates and sets DB columns
6. Reservation inserted with control number generated
7. Table re-renders, "Package Free" badge appears where applicable

### Payment Collection Flow
1. In reservations table, confirmed reservations show "Permit" (super admin/admin) and "Receipt" (super admin/collecting officer) buttons
2. User clicks "Receipt" → fetches `GET /api/payments/by-reservation/:reservationId`
3. User records payment via `POST /api/payments` (validates OR number format `OR-` + digits, checks role)
4. Payment recorded, receipt/permit can be generated

### History/Archive Flow
- Completed reservations auto-completed every 60s
- History page shows completed reservations with "Package Free" badge if `is_free=1` and `amount_paid=0`
- Archive: `PUT /api/reservations/:id/archive` → sets status='archived', timestamp=NOW()
- Restore: `PUT /api/reservations/:id/restore` → sets status='pending'

---

## 8. PATTERNS, ANTI-PATTERNS, AND NOTES

### Patterns Used
- **Plain-text password comparison** in `auth.routes.js:15-16` — `WHERE user_name = ? AND password = ?`
- **`IF(?, ?, gym_fee_details)`** in update query (reservation.routes.js:675) — MySQL conditional to only update gym_fee_details when hasGymUpdate=1
- **`parseBooleanFlag()`** utility across frontend & backend — normalizes `1`/`true`/`yes`/`on` to boolean
- **`normalizeFreeFields()`** — central validation for free-category + free-reason
- **Role-gated API calls** via `x-user-role` header check (dashboard.routes.js:72-77, payment.routes.js:19-24, dashboard.routes.js:72-77)
- **`express.static` serving** from frontend public folder (server.js:18) — single service deploys both API + UI

### Known Gotchas / Things to Check
1. **`.env` not in git** — must copy `.env.example` → `.env` and set DB credentials
2. **MySQL must start first** before running backend
3. **Both `npm install`** required: backend AND frontend
4. **Two-terminal setup**: backend on port 3001, frontend on port 3000
5. **Login after git pull**: role cached in `localStorage`; need logout + hard refresh (`Ctrl+F5`) to pick up role changes
6. **Frontend `file://` breaks JS** — always open via `http://localhost:3000`, never double-click `.html`
7. **Render deployment**: `render.yaml` sets `DB_PORT=4000` (non-standard!) — note this differs from local default 3306
8. **OR receipt number validation** in payment.routes.js: must match `/^(?:OR[-\s]*)?(\d{1,20})$/i`
9. **Auto-expire loop** runs every 60s — may need adjustment for production load
10. **`gymnasium-schedule.html`**: On login as `gymnasium user`, dashboard.js redirects to this page immediately (line 309-311)

### Potential Issues / TODOs (from code inspection)
- **Passwords stored plain text** — `bcryptjs` is installed but never used in auth comparison; consider hashing
- **`render.yaml` has `DB_PORT=4000`** — non-standard; ensure MySQL is actually on port 4000 if deploying to Render, or change to 3306
- **No input sanitization beyond trim** in several routes (facility.routes.js, addon.routes.js) — potential XSS if user input rendered without escapeHtml
- **`gymnasiumUsers.js`**: "Show gymnasium manager accounts" — need to verify this fetches the right user_type or if it's a misnamed feature
- **`history.routes.js`**: completed query checks `COALESCE(r.end_date, r.date_of_use) < CURDATE()` OR `(= CURDATE() AND end_time < CURTIME())` — timezone awareness needed if PH timezone not considered
- **`dashboard.js` idle logout** — 10 minute timeout; verify this is the desired UX
- **`paymentCollection.js`**: collects payments; need to verify it correctly handles free-package reservations where some fees still apply

---

## 9. RECENT GIT COMMIT HISTORY (Last 20)

| Commit | Message |
|---|---|
| `d028bd2` | Waive only gym rental package for free-use events |
| `c1acc24` | Add free-of-charge option for reservations |
| `a667448` | Add reserver search bar to payment collection |
| `aeb9c98` | Show gymnasium manager accounts on Gym Users page |
| `bc79b2d` | Add gym history and gym users views for Gymnasium User role |
| `aae56ac` | Add read-only Gymnasium User schedule role |
| `9bead73` | Charge Mayor's Permit per reservation day |
| `e66e91f` | Match OR receipt field focus outline to other inputs |
| `0e43c34` | Keep dark theme border color on focused OR receipt field |
| `f956a44` | Match OR receipt field rest border to inputs in dark theme |
| `ccafbdd` | Match OR receipt field border focus style to other inputs |
| `982bbad` | Format official receipt number as OR- digits and restrict entry to collecting officer or super admin |
| `58fa981` | Add GitHub Actions workflow to deploy to Render on push |
| `22bf917` | Verify Render auto-deploy |
| `25dd14e` | Add automatic idle logout with timeout warning |
| `2e4f161` | Keep Mayor's Permit and Receipt buttons side by side in one row |
| `8dfa7d6` | Center-align dashboard recent reservation columns; keep action buttons left-aligned |
| `00ddc20` | Center-align dashboard confirmed reservations columns |
| `1b992f1` | Align dashboard recent reservations columns and enable auto-deploy |
| `f76fbf6` | Split dashboard Mayor's Permit and Receipt buttons with role-based access |

**Most active development area**: Gymnasium fee free-package logic + reservation UI.

---

## 10. ASKING FOR INSTRUCTIONS

The system is fully scanned. The user stated: "scan my whole system then prepare it and i will provide the instructions."

**Next steps**: Please provide your instructions. Based on the scan, I can help with:

- Debugging a specific feature (free-package, payment collection, role access)
- Adding a new feature or page
- Fixing a bug or code quality issue
- Refactoring or simplifying code
- Deploying to Render or another host
- Role/permission adjustments
- Database schema changes
- Frontend UI improvements

What would you like me to do?