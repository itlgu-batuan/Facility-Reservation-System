const express = require('express');
const router = express.Router();
const db = require('../config/db');

// Pending reservations count
router.get('/pending-count', async (req, res) => {
  try {
    res.json({ count: 0 });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Recent confirmed reservations (legacy stub; dashboard uses /api/reservations)
router.get('/recent-confirmed', async (req, res) => {
  try {
    res.json([]);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});

// ===============================
// WEEKLY / MONTHLY REPORTS (Admin & Super Admin)
// ===============================
function formatYMD(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseYMD(value) {
  const m = String(value || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(d.getTime()) ? null : d;
}

function computePeriod(period, anchorValue) {
  const anchor = parseYMD(anchorValue) || new Date();
  anchor.setHours(0, 0, 0, 0);

  let start;
  let end;
  if (period === 'monthly') {
    start = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
    end = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0);
  } else {
    // Weekly: Monday to Sunday containing the anchor date
    const mondayOffset = (anchor.getDay() + 6) % 7;
    start = new Date(anchor);
    start.setDate(anchor.getDate() - mondayOffset);
    end = new Date(start);
    end.setDate(start.getDate() + 6);
  }

  const fmt = (d) => d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
  const label = period === 'monthly'
    ? start.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
    : `${fmt(start)} - ${fmt(end)}`;

  return { start: formatYMD(start), end: formatYMD(end), label };
}

router.get('/reports', async (req, res) => {
  try {
    // Role gate when the caller identifies itself (UI only exposes this to
    // Admin / Super Admin); absent header keeps legacy callers working.
    const role = String(req.headers['x-user-role'] || '').trim().toLowerCase();
    if (role && role !== 'admin' && role !== 'super admin') {
      return res.status(403).json({
        success: false,
        message: 'Reports are available to Admin and Super Admin only.'
      });
    }

    const period = req.query.period === 'monthly' ? 'monthly' : 'weekly';
    const anchor = req.query.date || req.query.start || '';
    const computed = computePeriod(period, anchor);
    const start = req.query.start && parseYMD(req.query.start) ? req.query.start : computed.start;
    const end = req.query.end && parseYMD(req.query.end) ? req.query.end : computed.end;

    if (end < start) {
      return res.status(400).json({ success: false, message: 'End date cannot be earlier than start date.' });
    }

    const [reservations] = await db.query(
      `
        SELECT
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
          r.status,
          r.total_fee,
          r.day_schedules,
          COALESCE(r.is_free, 0) AS is_free,
          r.free_category,
          r.free_reason,
          p.payment_id,
          p.or_number,
          p.amount_paid,
          p.payment_date,
          p.collector_name,
          p.selected_addons
        FROM reservations r
        LEFT JOIN payments p
          ON p.payment_id = (
            SELECT MAX(payment_id) FROM payments WHERE res_id = r.res_id
          )
        WHERE LOWER(TRIM(r.status)) <> 'archived'
          AND r.date_of_use <= ?
          AND COALESCE(r.end_date, r.date_of_use) >= ?
        ORDER BY r.date_of_use ASC, r.start_time ASC
      `,
      [end, start]
    );

    const byStatus = {};
    const byFacilityMap = new Map();
    let feeTotal = 0;
    let collectedForPeriodReservations = 0;

    reservations.forEach((r) => {
      const statusKey = String(r.status || 'pending').trim().toLowerCase();
      byStatus[statusKey] = (byStatus[statusKey] || 0) + 1;

      const fee = Number(r.total_fee) || 0;
      feeTotal += fee;
      collectedForPeriodReservations += Number(r.amount_paid) || 0;

      const facility = String(r.res_facility || 'Unknown Facility').trim() || 'Unknown Facility';
      const entry = byFacilityMap.get(facility) || { facility, count: 0, feeTotal: 0, collected: 0 };
      entry.count += 1;
      entry.feeTotal += fee;
      entry.collected += Number(r.amount_paid) || 0;
      byFacilityMap.set(facility, entry);
    });

    const [[collections]] = await db.query(
      `
        SELECT
          COALESCE(SUM(amount_paid), 0) AS total_collected,
          COUNT(*) AS payment_count
        FROM payments
        WHERE DATE(payment_date) BETWEEN ? AND ?
      `,
      [start, end]
    );

    res.json({
      success: true,
      period,
      start,
      end,
      label: period === 'monthly' ? computed.label : computed.label,
      summary: {
        reservationCount: reservations.length,
        byStatus,
        feeTotal,
        collectedForPeriodReservations,
        totalCollectedInPeriod: Number(collections?.total_collected) || 0,
        paymentCount: Number(collections?.payment_count) || 0,
      },
      byFacility: Array.from(byFacilityMap.values()).sort((a, b) => b.count - a.count),
      reservations,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = router;
