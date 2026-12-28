const express = require('express');
const router = express.Router();
const db = require('../config/db');

// SAVE PAYMENT
router.post('/', async (req, res) => {
  try {

const {
  reservation_id,
  official_receipt_number,
  amount_paid,
  facility_fee,
  payment_date,
  collector_name,
  selected_addons
} = req.body;

const role = String(req.headers['x-user-role'] || '').trim().toLowerCase();
if (role !== 'super admin' && role !== 'collecting officer') {
  return res.status(403).json({
    success: false,
    message: 'Only the Collecting Officer or Super Admin can record payments.'
  });
}

const receiptMatch = String(official_receipt_number ?? '').trim().match(/^(?:OR[-\s]*)?(\d{1,20})$/i);
if (!receiptMatch) {
  return res.status(400).json({
    success: false,
    message: 'Official receipt number must be OR- followed by digits only.'
  });
}
const normalizedReceiptNumber = `OR-${receiptMatch[1]}`;

const addonsToSave = JSON.stringify(selected_addons);

    const [result] = await db.query(`

INSERT INTO payments
(
  res_id,
  or_number,
  amount_paid,
  facility_fee,
  payment_date,
  collector_name,
  selected_addons
)
VALUES (?, ?, ?, ?, ?, ?, ?)
    `,[
  reservation_id,
  normalizedReceiptNumber,
  amount_paid,
  facility_fee,
  payment_date,
  collector_name,
  addonsToSave
]);

    res.json({
      success: true,
      payment_id: result.insertId
    });

  } catch (err) {

    console.error(err);

    res.status(500).json({
      success: false,
      message: err.message
    });

  }
});


// LATEST PAYMENT FOR A RESERVATION (used by the Letter receipt)
router.get('/by-reservation/:reservationId', async (req, res) => {
  try {
    const { reservationId } = req.params;

    const [rows] = await db.query(`
SELECT
    p.payment_id,
    p.or_number,
    p.amount_paid,
    p.facility_fee,
    p.payment_date,
    p.collector_name,
    p.selected_addons,
    r.res_id,
    r.res_fullname,
    r.res_facility,
    r.contact,
    r.purpose,
    DATE_FORMAT(r.date_of_use, '%Y-%m-%d') AS date_of_use,
    DATE_FORMAT(COALESCE(r.end_date, r.date_of_use), '%Y-%m-%d') AS end_date_of_use,
    r.start_time,
    r.end_time,
    r.status,
    r.control_number,
    r.total_fee,
    r.gym_fee_details,
    r.day_schedules
FROM payments p
LEFT JOIN reservations r
ON r.res_id = p.res_id
WHERE p.res_id = ?
ORDER BY p.payment_id DESC
LIMIT 1
    `, [reservationId]);

    if (rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'No payment found for this reservation'
      });
    }

    res.json(rows[0]);

  } catch (err) {
    console.error(err);
    res.status(500).json({
      success: false,
      message: err.message
    });
  }
});


router.get('/:id', async (req, res) => {
  try {

    const { id } = req.params;

    const [rows] = await db.query(`
SELECT
    p.payment_id,
    p.or_number,
    p.amount_paid,
    p.facility_fee,
    p.payment_date,
    p.collector_name,
    p.selected_addons,

    r.res_id,
    r.res_fullname,
    r.res_facility,
    r.contact,
    r.purpose,
    DATE_FORMAT(r.date_of_use, '%Y-%m-%d') AS date_of_use,
    DATE_FORMAT(COALESCE(r.end_date, r.date_of_use), '%Y-%m-%d') AS end_date_of_use,
    r.start_time,
    r.end_time,
    r.status,
    r.control_number,
    r.total_fee,
    r.gym_fee_details,
    r.day_schedules

FROM payments p

LEFT JOIN reservations r
ON r.res_id = p.res_id

WHERE p.payment_id = ?
    `, [id]);

    if (rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Payment not found'
      });
    }

    res.json(rows[0]);

  } catch (err) {

    console.error(err);

    res.status(500).json({
      success: false,
      message: err.message
    });

  }
});

module.exports = router;