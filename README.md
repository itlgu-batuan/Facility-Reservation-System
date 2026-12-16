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

This creates the `facility_reservation_db` database, all tables, and a first
admin account: **`admin` / `admin123`** — change the password after logging in!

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

## Notes for contributors

- **Never commit** `node_modules/` or `.env` — both are in `.gitignore`.
  If you ever committed your real `.env`, change that database password.
- Frontend JS calls the API at `http://localhost:3001` — if you change the
  backend port, update those URLs too.
- Pull before you push: `git pull` then `git push`.
