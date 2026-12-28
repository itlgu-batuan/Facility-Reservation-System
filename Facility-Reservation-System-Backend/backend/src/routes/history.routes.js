const express = require('express');
const router = express.Router();
const db = require('../config/db');

router.get('/', async (req, res) => {
  try {

    const [rows] = await db.query(`
SELECT
  p.payment_id,
  r.res_id,
  r.control_number,
  r.res_fullname,
  r.contact,
  r.res_facility,
  r.purpose,
  DATE_FORMAT(r.date_of_use, '%Y-%m-%d') AS date_of_use,
  DATE_FORMAT(COALESCE(r.end_date, r.date_of_use), '%Y-%m-%d') AS end_date_of_use,
  r.start_time,
  r.end_time,
  COALESCE(p.amount_paid, 0) AS amount_paid,
  COALESCE(r.total_fee, 0) AS total_fee,
  p.collector_name,
  COALESCE(r.is_free, 0) AS is_free,
  r.free_category,
  r.free_reason,
  r.day_schedules,
  'Completed' AS display_status,
  r.status AS reservation_status
FROM reservations r
LEFT JOIN (
  SELECT res_id, MAX(payment_id) AS payment_id
  FROM payments
  GROUP BY res_id
) latest ON latest.res_id = r.res_id
LEFT JOIN payments p ON p.payment_id = latest.payment_id
WHERE LOWER(TRIM(r.status)) NOT IN ('archived', 'cancelled', 'canceled', 'rejected')
  AND TIMESTAMP(COALESCE(r.end_date, r.date_of_use), r.end_time) <= NOW()
ORDER BY COALESCE(r.end_date, r.date_of_use) DESC, r.end_time DESC
`);

console.log("HISTORY ROWS:", rows);

    res.json(rows);

  } catch (err) {

    console.error(err);

    res.status(500).json({
      success: false,
      message: err.message
    });

  }
});

module.exports = router;