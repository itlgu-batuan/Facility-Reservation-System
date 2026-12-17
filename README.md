# Facility Reservation System

A simple reservation system with an Express + MySQL backend API and a
static Bootstrap frontend served by Express.

```
Facility-Reservation-System/
├── Facility-Reservation-System-Backend/
│   └── backend/                  <-- API server (port 3001)
│       ├── server.js
│       ├── schema.sql            <-- database setup (run this first!)
│       ├── .env.example          <-- copy to .env and fill in your values
│       └── src/routes/           <-- auth, users, facilities, reservations,
│                                     addons, payments, history, dashboard
└── Facility-Reservation-System-Frontend/
    └── public/                   <-- pages, css/, js/  (served on port 3000)
```

## Prerequisites (install these first)

- **Node.js 18+** — https://nodejs.org
- **MySQL or MariaDB** — e.g. XAMPP (https://www.apachefriends.org) or MySQL Installer.
  Start the MySQL service before running the backend.

## Setup — follow these steps exactly, in order

### 1. Clone the repository

```bash
git clone https://github.com/itlgu-batuan/Facility-Reservation-System.git
cd Facility-Reservation-System
```

### 2. Create the database

Import `Facility-Reservation-System-Backend/backend/schema.sql` into MySQL.
Either in phpMyAdmin (XAMPP): open http://localhost/phpmyadmin → **Import** →
choose `schema.sql` → **Go** — or from a terminal:

```bash
mysql -u root -p < Facility-Reservation-System-Backend/backend/schema.sql
```

This creates the `facility_reservation_db` database and all tables. The
`users` table is seeded with a **Super Admin account** (username `admin` —
see the seed block in `schema.sql` for its password) between the
`-- BEGIN SEED USERS` / `-- END SEED USERS` markers, so a fresh clone can
always log in and is never left without a Super Admin. The repo owner can
paste the other real accounts between those markers after exporting the
`users` table from the original device. Sidebar access differs by role —
Admin is **limited**, Super Admin is full:
- **Super Admin:** Overview, Reservations, Facilities, Facility Add-ons,
  Users, Payment Collection, History, Archive, Reports (all 9)
- **Admin:** Overview, Reservations, Facilities, History, Archive, Reports
  (6 — no Facility Add-ons, Users, or Payment Collection, and those pages
  refuse direct URL access too)
- **Collecting Officer:** Overview, Payment Collection, History, Archive

The schema also seeds this device's facilities (Municipal Gymnasium) and
add-on (chairs), so the Facilities page is not empty on a fresh clone.

### 3. Configure the backend `.env`

The real `.env` is **not** in Git (it contains your DB password). Create it
from the template inside `Facility-Reservation-System-Backend/backend/`:

```powershell
# Windows PowerShell
Copy-Item .env.example .env
```
```bash
# Mac / Linux
cp .env.example .env
```

Then edit `.env` and set `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`,
and `DB_NAME=facility_reservation_db` to match your local MySQL.

### 4. Install dependencies (BOTH folders — `node_modules` is not in Git)

```bash
cd Facility-Reservation-System-Backend/backend
npm install

cd ../../Facility-Reservation-System-Frontend
npm install
```

### 5. Run the system (backend first, then frontend — two terminals)

Terminal 1 — backend API on port 3001:

```bash
cd Facility-Reservation-System-Backend/backend
npm start
# optional auto-restart while developing: npm run dev
```

You should see `Server running on port 3001` and `Database connected to ...`.
Opening http://localhost:3001 should reply
`Facility Reservation API is running 🚀`.

Terminal 2 — frontend on port 3000:

```bash
cd Facility-Reservation-System-Frontend
npm start
```

### 6. Open the system in your browser

http://localhost:3000 → log in with `admin` / `admin123`.

## Common failures (and their fixes)

| Symptom | Cause / fix |
|---|---|
| `Cannot find module ...` | You skipped `npm install` in that folder. Run it in **both** backend and frontend. |
| `Database connection failed: connect ECONNREFUSED 127.0.0.1:3306` | MySQL is not running (start it in XAMPP), or `DB_PORT` in `.env` is wrong. |
| `Access denied for user 'root'@...` | Wrong `DB_USER` / `DB_PASSWORD` in the backend `.env`. |
| `Table 'facility_reservation_db.xxx' doesn't exist` | You didn't import `schema.sql` (step 2). Import it again. |
| Login page loads but login fails | Backend not running, or wrong credentials. Backend must be on port 3001 **before** logging in. |
| Frontend blank / pages 404 | Frontend terminal/server not running on port 3000. |
| Sidebar nav buttons missing (Users / Add-ons / Payment / Facilities) | Check your role first — this is by design: **Admin** sees only Overview, Reservations, Facilities, History, Archive, Reports; **Super Admin** sees all 9; **Collecting Officer** sees Overview, Payment Collection, History, Archive. If your role should see more, fix `user_type` in the database (Users page as Super Admin, or SQL: `UPDATE users SET user_type='Super Admin' WHERE user_name='<you>';`), then **log out + log back in** (role is cached in `localStorage`) after `git pull` + browser hard-refresh (`Ctrl+F5`). |
| Facilities page empty / facility dropdown empty | The database was imported from an old `schema.sql` with no facility rows. Re-run the updated `schema.sql` (it seeds Municipal Gymnasium via `INSERT IGNORE`, safe on an existing database), or add the facility manually on the Facilities page. |
| No sidebar at all on a phone/small window | The sidebar is off-canvas below 1024px — tap the ☰ button (top-left) to open it. |
| Receipt/Report **preview** popup blank or PDF button fails | Allow popups for `localhost:3000` in your browser. Chart.js, FullCalendar, and the PDF library are vendored in `js/vendor/`, so no internet is needed — but Google Fonts will fall back to a system font offline (cosmetic only). |

## Online deployment (Render, free tier)

The repo is set up as a **single web service**: the backend Express server serves both the API and the frontend static files, so you only deploy one thing.

### Prerequisites
- A Render account: https://render.com
- A managed MySQL database (Render MySQL, Aiven, Railway, or any hosted MySQL) — note its host, port, user, password, and database name.

### 1. Create the database
Create a MySQL database and import `Facility-Reservation-System-Backend/backend/schema.sql` into it (phpMyAdmin → Import, or `mysql -u user -p < schema.sql`). This creates `facility_reservation_db` and seeds the Super Admin account (`admin`).

### 2. Deploy on Render
1. Connect your GitHub repo to Render → **New → Web Service**.
2. Use `render.yaml` at the repo root (it sets `rootDir` to the backend folder and `startCommand: npm start`).
3. Add these **environment variables** in the Render dashboard:
   - `DB_HOST` — your MySQL host
   - `DB_PORT` — usually `3306`
   - `DB_USER` — your MySQL user
   - `DB_PASSWORD` — your MySQL password
   - `DB_NAME` — `facility_reservation_db`
   - `PORT` — `3001`
   - `FRONTEND_URL` — leave blank for now; set it to your service URL (e.g. `https://facility-reservation.onrender.com`) after the first deploy so CORS allows your frontend domain.

### 3. Open the system
Once deployed, visit your Render service URL (e.g. `https://facility-reservation.onrender.com/login.html`) and log in with the Super Admin account (`admin` + the password from the `schema.sql` seed block).

**Notes**
- The frontend talks to the backend via `window.API_BASE`, which defaults to `window.location.origin` — so on a single Render service, API calls go to the same host automatically. No `localhost` remains in the frontend code.
- Third-party libraries (Tailwind, Chart.js, FullCalendar, html2pdf) are vendored in `public/js/vendor/`, so the system works offline.
- Change the seeded passwords after first login — they are stored as plain text by the current auth code.
| Everything empty when opened from another device by IP | Frontend now builds API calls from the page hostname (`window.location.hostname:3001`), so open it as `http://<server-ip>:3000` and make sure ports 3000/3001 are allowed through the server's firewall. Always open via `http://localhost:3000` — **not** by double-clicking the `.html` files (`file://` breaks the JS modules). |

## Notes for contributors

- **Never commit** `node_modules/` or `.env` — both are in `.gitignore`.
  If you ever committed your real `.env`, change that database password.
- Frontend JS builds API URLs from `window.location.hostname` + port `3001`
  (so it works via `localhost` or a LAN IP) — if you change the backend port,
  update the `:3001` parts in `public/js/*.js`.
- Third-party browser libraries (Tailwind, Chart.js, FullCalendar, html2pdf)
  are vendored under `public/js/` so the system works offline. Don't re-add
  CDN `<script>` tags for them.
- Pull before you push: `git pull` then `git push`.
