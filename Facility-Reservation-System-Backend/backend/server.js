const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const path = require('path');

dotenv.config();

const app = express();

// ===============================
// MIDDLEWARE
// ===============================
app.use(cors());
app.use(express.json());

// Serve the frontend static files from the sibling folder so one service
// hosts both the API and the UI (e.g. a single Render web service).
app.use(express.static(path.join(__dirname, '../../Facility-Reservation-System-Frontend/public')));

// ===============================
// ROUTES
// ===============================
const authRoutes = require('./src/routes/auth.routes');
const userRoutes = require('./src/routes/user.routes');
const facilityRoutes = require('./src/routes/facility.routes');
const reservationRoutes = require('./src/routes/reservation.routes');
const addonRoutes = require('./src/routes/addon.routes');
const paymentRoutes = require('./src/routes/payment.routes');
const historyRoutes = require('./src/routes/history.routes');
const dashboardRoutes = require('./src/routes/dashboard.routes');

app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/facilities', facilityRoutes);
app.use('/api/reservations', reservationRoutes);
app.use('/api/addons', addonRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/history', historyRoutes);
app.use('/api/dashboard', dashboardRoutes);

// ===============================
// TEST ROUTE
// ===============================
app.get('/', (req, res) => {
  res.send('Facility Reservation API is running 🚀');
});

// ===============================
// AUTO EXPIRE
// ===============================
const db = require('./src/config/db');

async function autoCompleteReservations() {
  try {

    const [result] = await db.query(`
      UPDATE reservations
      SET status = 'completed'
      WHERE TIMESTAMP(COALESCE(end_date, date_of_use), end_time) <= NOW()
      AND LOWER(TRIM(status)) IN ('pending', 'approved for payment', 'confirmed')
    `);

    console.log(
      `Auto-complete executed. ${result.affectedRows} reservation(s) completed.`
    );

  } catch (err) {
    console.error(err);
  }
}

autoCompleteReservations();
setInterval(autoCompleteReservations, 60000);

// SERVER START
const PORT = process.env.PORT || 3001;

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
