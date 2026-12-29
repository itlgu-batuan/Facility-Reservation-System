const express = require('express');
const router = express.Router();
const db = require('../config/db');
const {
  normalizeDaySchedulesInput,
  parseDaySchedules,
  listDateRange,
  findScheduleConflicts,
  buildConflictMessage,
} = require('../utils/reservationSchedule');
const { applySpecialEventRescheduling } = require('../utils/reservationReschedule');

// ===============================
// DATE & TIME HELPERS
// ===============================
function normalizeDate(dateStr) {
  if (!dateStr) return null;

  if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return dateStr;
  }

  const d = new Date(dateStr);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');

  return `${year}-${month}-${day}`;
}

function normalizeTime(timeStr) {
  if (!timeStr) return null;
  const trimmed = String(timeStr).trim();
  if (/^\d{2}:\d{2}$/.test(trimmed)) return `${trimmed}:00`;
  if (/^\d{2}:\d{2}:\d{2}$/.test(trimmed)) return trimmed;
  return trimmed;
}

function isInactiveStatus(status) {
  const normalized = String(status || '').trim().toLowerCase();
  return normalized === 'cancelled' || normalized === 'canceled' || normalized === 'rejected';
}

function parseBooleanFlag(value) {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value === 1;
  const normalized = String(value ?? '').trim().toLowerCase();
  return normalized === '1' || normalized === 'true' || normalized === 'yes' || normalized === 'on';
}

function isGymnasiumFacilityName(facilityName) {
  return /gymnasium/i.test(String(facilityName || ''));
}

function getPayloadTotalFee(value) {
  if (!value) return 0;
  try {
    const parsed = typeof value === 'string' ? JSON.parse(value) : value;
    return Number(parsed?.totalFee) || 0;
  } catch {
    return 0;
  }
}

function normalizeFreeFields({ is_free, free_category, free_reason }, facilityName) {
  const isFree = parseBooleanFlag(is_free) && isGymnasiumFacilityName(facilityName);

  if (!isFree) {
    return { isFree: false, freeCategory: null, freeReason: null, error: '' };
  }

  const freeCategory = String(free_category || '').trim().slice(0, 100);
  const freeReason = String(free_reason || '').trim().slice(0, 255);

  if (!freeCategory) {
    return {
      isFree: true,
      freeCategory: null,
      freeReason: null,
      error: 'Please select a free rental category.'
    };
  }

  if (freeCategory.toLowerCase() === 'other' && !freeReason) {
    return {
      isFree: true,
      freeCategory,
      freeReason: null,
      error: 'Please provide details for the free rental category "Other".'
    };
  }

  return { isFree: true, freeCategory, freeReason: freeReason || null, error: '' };
}

function normalizeReservationStatus(status) {
  return String(status || 'pending').trim() || 'pending';
}

function isActiveReservationStatus(status) {
  const normalized = String(status || '').trim().toLowerCase();
  return normalized === 'pending' || normalized === 'approved for payment' || normalized === 'confirmed';
}

// A split reservation has scheduled days before and after a gap (for example
// Jan 1 plus Jan 5-8 after a special event took Jan 2-4). Such rows are the
// result of automatic rescheduling and must stay editable.
function hasScheduleGaps(rawDaySchedules, startDate, endDate) {
  const schedules = parseDaySchedules(rawDaySchedules);
  if (!schedules.length) return false;
  const range = listDateRange(startDate, endDate || startDate);
  if (!range.length) return false;
  const rangeStart = range[0];
  const rangeEnd = range[range.length - 1];
  if (!schedules.every((day) => day.date >= rangeStart && day.date <= rangeEnd)) {
    return false;
  }
  const scheduledDates = new Set(schedules.map((day) => day.date));
  return range.some((date) => !scheduledDates.has(date));
}

function normalizeSpecialFields({ is_special_event, special_event_name }) {
  const isSpecial = parseBooleanFlag(is_special_event);
  if (!isSpecial) {
    return { isSpecial: false, specialEventName: null, error: '' };
  }

  const specialEventName = String(special_event_name || '').trim().slice(0, 255);
  if (!specialEventName) {
    return {
      isSpecial: true,
      specialEventName: null,
      error: 'Please enter the name of the special/important event.'
    };
  }

  return { isSpecial: true, specialEventName, error: '' };
}

function todayISO() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function validateReservationInput(body) {
  const cleanContact = String(body.contact || '').trim();
  if (!/^09\d{9}$/.test(cleanContact)) {
    return 'Contact number must be exactly 11 digits and start with 09 (numbers only, no letters or special characters).';
  }
  if (!String(body.purpose || '').trim()) {
    return 'Purpose is required. Please describe the purpose of the reservation.';
  }
  const startDate = normalizeDate(body.date_of_use);
  const endDate = normalizeDate(body.end_date_of_use) || startDate;
  const today = todayISO();
  if (!startDate) return 'Please select the start date of use.';
  if (startDate < today) return 'You cannot book a past date. Please choose today or a future date.';
  if (endDate < today) return 'You cannot book a past date. Please choose today or a future date.';
  if (endDate < startDate) return 'End date cannot be earlier than the start date.';
  return '';
}

async function findConflictingReservations({
  facility,
  dateOfUse,
  endDateOfUse,
  startTime,
  endTime,
  daySchedules = [],
  excludeId = null,
  executor = db,
}) {
  const rangeEnd = endDateOfUse || dateOfUse;
  // Legacy rows have no end_date column value; treat them as single-day.
  // Range overlap is enforced in JS so mixed legacy and per-day data stays correct.
  const params = [facility, rangeEnd, dateOfUse];
  let excludeClause = '';

  if (excludeId !== null && excludeId !== undefined) {
    excludeClause = 'AND res_id != ?';
    params.push(excludeId);
  }

  const [rows] = await executor.query(
    `
      SELECT
        res_id,
        res_fullname,
        DATE_FORMAT(date_of_use, '%Y-%m-%d') AS date_of_use,
        DATE_FORMAT(COALESCE(end_date, date_of_use), '%Y-%m-%d') AS end_date_of_use,
        start_time,
        end_time,
        status,
        control_number,
        day_schedules,
        is_free,
        free_category,
        COALESCE(is_special_event, 0) AS is_special_event,
        special_event_name
      FROM reservations
      WHERE LOWER(TRIM(res_facility)) = LOWER(TRIM(?))
        AND date_of_use <= ?
        AND COALESCE(end_date, date_of_use) >= ?
        AND LOWER(TRIM(COALESCE(status, ''))) NOT IN ('cancelled', 'canceled', 'rejected')
        ${excludeClause}
      ORDER BY date_of_use ASC, start_time ASC
    `,
    params
  );

  return findScheduleConflicts({
    existingRows: rows,
    daySchedules,
    startDate: dateOfUse,
    endDate: rangeEnd,
    startTime,
    endTime,
  });
}

// ===============================
// GET ALL RESERVATIONS
// ===============================
router.get('/', async (req, res) => {
  try {
    const requestedStatus = String(req.query.status || '').trim().toLowerCase();
    const isArchivedList = requestedStatus === 'archived';
    const [results] = await db.query(`
      SELECT
        res_id,
        timestamp,
        res_fullname,
        contact,
        res_facility,
        purpose,
        DATE_FORMAT(date_of_use, '%Y-%m-%d') AS date_of_use,
        DATE_FORMAT(COALESCE(end_date, date_of_use), '%Y-%m-%d') AS end_date_of_use,
        start_time,
        end_time,
        status,
        timestamp AS archived_at,
        control_number,
        gym_fee_details,
        day_schedules,
        total_fee,
        is_free,
        free_category,
        free_reason,
        COALESCE(is_special_event, 0) AS is_special_event,
        special_event_name
      FROM reservations
      WHERE ${isArchivedList ? "LOWER(TRIM(status)) = 'archived'" : `LOWER(TRIM(status)) IN (
        'pending',
        'approved for payment',
        'confirmed'
      )`}
      ORDER BY timestamp DESC
    `);

    res.json(results);
  } catch (err) {
    res.status(500).json({
      success: false,
      message: err.message
    });
  }
});

router.get('/availability', async (req, res) => {
  try {
    const facility = req.query.facility ? String(req.query.facility).trim() : '';
    const dateOfUse = normalizeDate(req.query.date);
    const endDateOfUse = normalizeDate(req.query.endDate) || dateOfUse;
    const excludeId = req.query.excludeId ? Number(req.query.excludeId) : null;

    if (!facility || !dateOfUse) {
      return res.json([]);
    }

    const params = [facility, endDateOfUse, dateOfUse];
    let excludeClause = '';
    if (Number.isInteger(excludeId)) {
      excludeClause = 'AND res_id != ?';
      params.push(excludeId);
    }

    const [rows] = await db.query(
      `
        SELECT
          res_id,
          res_fullname,
          DATE_FORMAT(date_of_use, '%Y-%m-%d') AS date_of_use,
          DATE_FORMAT(COALESCE(end_date, date_of_use), '%Y-%m-%d') AS end_date_of_use,
          start_time,
          end_time,
          status,
          control_number,
          day_schedules,
          is_free,
          free_category,
          COALESCE(is_special_event, 0) AS is_special_event,
          special_event_name
        FROM reservations
        WHERE LOWER(TRIM(res_facility)) = LOWER(TRIM(?))
          AND date_of_use <= ?
          AND COALESCE(end_date, date_of_use) >= ?
          AND LOWER(TRIM(COALESCE(status, ''))) NOT IN ('cancelled', 'canceled', 'rejected')
          ${excludeClause}
        ORDER BY date_of_use ASC, start_time ASC
      `,
      params
    );

    res.json(rows);
  } catch (err) {
    res.status(500).json({
      success: false,
      message: err.message
    });
  }
});

router.get('/dashboard/pending-count', async (req, res) => {
  try {
    const [rows] = await db.query(`
      SELECT COUNT(*) AS count
      FROM reservations
      WHERE LOWER(TRIM(status)) = 'pending'
    `);

    res.json({
      count: rows[0].count
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ count: 0 });
  }
});

router.get('/stats/summary', async (req, res) => {
  try {
    const [rows] = await db.query(`
      SELECT
        COUNT(*) AS total,
        SUM(LOWER(TRIM(status)) = 'pending') AS pending,
        SUM(LOWER(TRIM(status)) = 'approved for payment') AS approvedforpayment,
        SUM(LOWER(TRIM(status)) = 'confirmed') AS confirmed
      FROM reservations
    `);

    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({
      success: false,
      message: err.message
    });
  }
});

router.get('/recent-confirmed', async (req, res) => {
  try {
    const [rows] = await db.query(`
      SELECT *
      FROM reservations
      WHERE LOWER(TRIM(status)) = 'confirmed'
      ORDER BY timestamp DESC
      LIMIT 10
    `);

    res.json(rows);
  } catch (err) {
    res.status(500).json({
      success: false,
      message: err.message
    });
  }
});

router.get('/history/completed', async (req, res) => {
  try {
    const [rows] = await db.query(`
      SELECT
        r.res_id,
        r.control_number,
        r.res_fullname,
        r.res_facility,
        DATE_FORMAT(r.date_of_use, '%Y-%m-%d') AS date_of_use,
        DATE_FORMAT(COALESCE(r.end_date, r.date_of_use), '%Y-%m-%d') AS end_date_of_use,
        r.status,
        r.total_fee,
        r.is_free,
        r.free_category,
        r.free_reason,
        r.day_schedules,
        p.amount_paid,
        p.collector_name
      FROM reservations r
      LEFT JOIN payments p
        ON p.res_id = r.res_id
      WHERE LOWER(TRIM(r.status)) = 'confirmed'
        AND (
          COALESCE(r.end_date, r.date_of_use) < CURDATE()
          OR (
            COALESCE(r.end_date, r.date_of_use) = CURDATE()
            AND r.end_time < CURTIME()
          )
        )
      ORDER BY r.date_of_use DESC
    `);

    res.json(rows);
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
    const [rows] = await db.query(
      'SELECT * FROM reservations WHERE res_id = ?',
      [req.params.id]
    );

    if (!rows.length) {
      return res.status(404).json({
        success: false,
        message: 'Reservation not found'
      });
    }

    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({
      success: false,
      message: err.message
    });
  }
});

// ===============================
// CREATE RESERVATION
// ===============================
router.post('/', async (req, res) => {
  try {
    const today = new Date();
    const datePrefix =
      today.getFullYear() +
      String(today.getMonth() + 1).padStart(2, '0') +
      String(today.getDate()).padStart(2, '0');

    const {
      res_fullname,
      contact,
      res_facility,
      purpose,
      date_of_use,
      end_date_of_use,
      start_time,
      end_time,
      status,
      gym_fee_details,
      day_schedules,
      total_fee,
      is_free,
      free_category,
      free_reason,
      is_special_event,
      special_event_name
    } = req.body;

    const validationError = validateReservationInput(req.body);
    if (validationError) {
      return res.status(400).json({
        success: false,
        message: validationError
      });
    }

    const free = normalizeFreeFields({ is_free, free_category, free_reason }, res_facility);
    if (free.error) {
      return res.status(400).json({
        success: false,
        message: free.error
      });
    }
    const special = normalizeSpecialFields({ is_special_event, special_event_name });
    if (special.error) {
      return res.status(400).json({
        success: false,
        message: special.error
      });
    }
    const safeStatus = normalizeReservationStatus(status);

    const safeDate = normalizeDate(date_of_use);
    const safeEndDate = normalizeDate(end_date_of_use) || safeDate;
    const dayScheduleResult = normalizeDaySchedulesInput(day_schedules, {
      facilityIsGym: isGymnasiumFacilityName(res_facility),
      startDate: safeDate,
      endDate: safeEndDate
    });
    if (dayScheduleResult.error) {
      return res.status(400).json({
        success: false,
        message: dayScheduleResult.error
      });
    }
    const daySchedules = dayScheduleResult.list;
    const hasDaySchedules = daySchedules.length > 0;
    let safeStart = normalizeTime(start_time);
    let safeEnd = normalizeTime(end_time);
    if (hasDaySchedules) {
      safeStart = normalizeTime(daySchedules[0].startTime);
      safeEnd = normalizeTime(daySchedules[daySchedules.length - 1].endTime);
    }

    if (!res_fullname || !res_facility || !safeDate || !safeStart || !safeEnd) {
      return res.status(400).json({
        success: false,
        message: 'Missing required booking fields.'
      });
    }

    if (!hasDaySchedules && safeStart >= safeEnd) {
      return res.status(400).json({
        success: false,
        message: 'End time must be later than start time.'
      });
    }

    const activeReservation = isActiveReservationStatus(safeStatus);
    const facilityIsGym = isGymnasiumFacilityName(res_facility);
    const serializedGymFee =
      gym_fee_details === undefined || gym_fee_details === null
        ? null
        : typeof gym_fee_details === 'string'
          ? gym_fee_details
          : JSON.stringify(gym_fee_details);
    const serializedDaySchedules = hasDaySchedules ? JSON.stringify(daySchedules) : null;
    const safeTotalFee = total_fee !== undefined ? (Number(total_fee) || 0) : getPayloadTotalFee(gym_fee_details);

    const conn = await db.getConnection();
    let rescheduled = [];
    try {
      await conn.beginTransaction();

      if (activeReservation && !special.isSpecial) {
        const conflicts = await findConflictingReservations({
          facility: res_facility,
          dateOfUse: safeDate,
          endDateOfUse: safeEndDate,
          startTime: safeStart,
          endTime: safeEnd,
          daySchedules,
          executor: conn
        });

        if (conflicts.length > 0) {
          await conn.rollback();
          return res.status(409).json({
            success: false,
            conflict: true,
            conflicts,
            message: buildConflictMessage(conflicts)
          });
        }
      }

      const [result] = await conn.query(
        `
          INSERT INTO reservations
          (
            res_fullname,
            contact,
            res_facility,
            purpose,
            date_of_use,
            end_date,
            start_time,
            end_time,
            status,
            gym_fee_details,
            day_schedules,
            total_fee,
            is_free,
            free_category,
            free_reason,
            is_special_event,
            special_event_name
          )
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `,
        [
          res_fullname,
          contact,
          res_facility,
          purpose,
          safeDate,
          safeEndDate,
          safeStart,
          safeEnd,
          safeStatus,
          serializedGymFee,
          serializedDaySchedules,
          safeTotalFee,
          free.isFree ? 1 : 0,
          free.freeCategory,
          free.freeReason,
          special.isSpecial ? 1 : 0,
          special.specialEventName
        ]
      );

      const controlNumber =
        `${datePrefix}-${String(result.insertId).padStart(4, '0')}`;

      await conn.query(
        `UPDATE reservations SET control_number = ? WHERE res_id = ?`,
        [controlNumber, result.insertId]
      );

      if (activeReservation && special.isSpecial) {
        const specialRow = {
          res_id: result.insertId,
          res_fullname,
          res_facility,
          date_of_use: safeDate,
          end_date_of_use: safeEndDate,
          start_time: safeStart,
          end_time: safeEnd,
          day_schedules: serializedDaySchedules,
          is_special_event: 1,
          special_event_name: special.specialEventName
        };
        const priorityResult = await applySpecialEventRescheduling(conn, {
          specialRow,
          specialDays: daySchedules,
          facilityIsGym
        });

        if (priorityResult.error) {
          await conn.rollback();
          return res.status(409).json({
            success: false,
            conflict: true,
            message: priorityResult.error
          });
        }
        rescheduled = priorityResult.moved || [];
      }

      await conn.commit();

      return res.json({
        success: true,
        res_id: result.insertId,
        control_number: controlNumber,
        rescheduled
      });
    } catch (err) {
      try {
        await conn.rollback();
      } catch {
        // Transaction may already be closed.
      }
      throw err;
    } finally {
      conn.release();
    }
  } catch (err) {
    res.status(500).json({
      success: false,
      message: err.message
    });
  }
});

// ===============================
// UPDATE RESERVATION
// ===============================
router.put('/:id', async (req, res) => {
  try {
    const {
      res_fullname,
      contact,
      res_facility,
      purpose,
      date_of_use,
      end_date_of_use,
      start_time,
      end_time,
      status,
      gym_fee_details,
      day_schedules,
      total_fee,
      is_free,
      free_category,
      free_reason,
      is_special_event,
      special_event_name
    } = req.body;

    const validationError = validateReservationInput(req.body);
    if (validationError) {
      return res.status(400).json({
        success: false,
        message: validationError
      });
    }

    const [existingRows] = await db.query(
      `SELECT
         is_free,
         free_category,
         free_reason,
         total_fee,
         day_schedules,
         is_special_event,
         special_event_name,
         DATE_FORMAT(date_of_use, '%Y-%m-%d') AS date_of_use,
         DATE_FORMAT(COALESCE(end_date, date_of_use), '%Y-%m-%d') AS end_date_of_use
       FROM reservations
       WHERE res_id = ?`,
      [req.params.id]
    );
    if (!existingRows.length) {
      return res.status(404).json({
        success: false,
        message: 'Reservation not found'
      });
    }
    const existing = existingRows[0];
    const existingIsFree = parseBooleanFlag(existing.is_free);
    const hasFreeUpdate = is_free !== undefined || free_category !== undefined || free_reason !== undefined;
    const effectiveIsFree = is_free !== undefined ? parseBooleanFlag(is_free) : existingIsFree;
    const submittedFree = hasFreeUpdate
      ? normalizeFreeFields({
          is_free: effectiveIsFree,
          free_category: free_category !== undefined ? free_category : existing.free_category,
          free_reason: free_reason !== undefined ? free_reason : existing.free_reason
        }, res_facility)
      : null;

    if (submittedFree?.error) {
      return res.status(400).json({
        success: false,
        message: submittedFree.error
      });
    }

    const existingIsSpecial = parseBooleanFlag(existing.is_special_event);
    const hasSpecialUpdate = is_special_event !== undefined || special_event_name !== undefined;
    const effectiveIsSpecial = is_special_event !== undefined ? parseBooleanFlag(is_special_event) : existingIsSpecial;
    const submittedSpecial = hasSpecialUpdate
      ? normalizeSpecialFields({
          is_special_event: effectiveIsSpecial,
          special_event_name: special_event_name !== undefined ? special_event_name : existing.special_event_name
        })
      : {
          isSpecial: existingIsSpecial,
          specialEventName: existing.special_event_name || null,
          error: ''
        };
    if (submittedSpecial.error) {
      return res.status(400).json({
        success: false,
        message: submittedSpecial.error
      });
    }
    const effectiveSpecialName = submittedSpecial.isSpecial ? submittedSpecial.specialEventName : null;

    const effectiveFreeCategory = submittedFree ? submittedFree.freeCategory : (existing.free_category || null);
    const effectiveFreeReason = submittedFree ? submittedFree.freeReason : (existing.free_reason || null);
    const safeStatus = normalizeReservationStatus(status);

    const safeDate = normalizeDate(date_of_use);
    const safeEndDate = normalizeDate(end_date_of_use) || safeDate;
    const facilityIsGym = isGymnasiumFacilityName(res_facility);
    const hasDaySchedulesUpdate = day_schedules !== undefined;
    const allowScheduleGaps = hasScheduleGaps(
      existing.day_schedules,
      existing.date_of_use,
      existing.end_date_of_use
    );
    let daySchedules = [];

    if (hasDaySchedulesUpdate) {
      const scheduleResult = normalizeDaySchedulesInput(day_schedules, {
        facilityIsGym,
        startDate: safeDate,
        endDate: safeEndDate,
        allowGaps: allowScheduleGaps
      });
      if (scheduleResult.error) {
        return res.status(400).json({
          success: false,
          message: scheduleResult.error
        });
      }
      daySchedules = scheduleResult.list;
    } else if (existing.day_schedules) {
      const existingResult = normalizeDaySchedulesInput(existing.day_schedules, {
        facilityIsGym,
        startDate: safeDate,
        endDate: safeEndDate,
        allowGaps: allowScheduleGaps
      });
      if (!existingResult.error) {
        daySchedules = existingResult.list;
      }
    }

    const hasDaySchedules = daySchedules.length > 0;
    let safeStart = normalizeTime(start_time);
    let safeEnd = normalizeTime(end_time);
    if (hasDaySchedules) {
      safeStart = normalizeTime(daySchedules[0].startTime);
      safeEnd = normalizeTime(daySchedules[daySchedules.length - 1].endTime);
    }

    if (!res_fullname || !res_facility || !safeDate || !safeStart || !safeEnd) {
      return res.status(400).json({
        success: false,
        message: 'Missing required booking fields.'
      });
    }

    if (!hasDaySchedules && safeStart >= safeEnd) {
      return res.status(400).json({
        success: false,
        message: 'End time must be later than start time.'
      });
    }

    const activeReservation = isActiveReservationStatus(safeStatus);
    const hasGymUpdate = gym_fee_details !== undefined;
    const serializedGymFee =
      gym_fee_details === undefined || gym_fee_details === null
        ? null
        : typeof gym_fee_details === 'string'
          ? gym_fee_details
          : JSON.stringify(gym_fee_details);
    const serializedDaySchedules = hasDaySchedulesUpdate && hasDaySchedules
      ? JSON.stringify(daySchedules)
      : null;
    const safeTotalFee = total_fee !== undefined
      ? (Number(total_fee) || 0)
      : (gym_fee_details !== undefined ? getPayloadTotalFee(gym_fee_details) : (Number(existing.total_fee) || 0));

    const conn = await db.getConnection();
    let rescheduled = [];
    try {
      await conn.beginTransaction();

      if (activeReservation && !submittedSpecial.isSpecial) {
        const conflicts = await findConflictingReservations({
          facility: res_facility,
          dateOfUse: safeDate,
          endDateOfUse: safeEndDate,
          startTime: safeStart,
          endTime: safeEnd,
          daySchedules,
          excludeId: req.params.id,
          executor: conn
        });

        if (conflicts.length > 0) {
          await conn.rollback();
          return res.status(409).json({
            success: false,
            conflict: true,
            conflicts,
            message: buildConflictMessage(conflicts)
          });
        }
      }

      await conn.query(
        `
          UPDATE reservations
          SET res_fullname = ?,
              contact = ?,
              res_facility = ?,
              purpose = ?,
              date_of_use = ?,
              end_date = ?,
              start_time = ?,
              end_time = ?,
              status = ?,
              gym_fee_details = IF(?, ?, gym_fee_details),
              day_schedules = IF(?, ?, day_schedules),
              total_fee = ?,
              is_free = ?,
              free_category = ?,
              free_reason = ?,
              is_special_event = ?,
              special_event_name = ?
          WHERE res_id = ?
        `,
        [
          res_fullname,
          contact,
          res_facility,
          purpose,
          safeDate,
          safeEndDate,
          safeStart,
          safeEnd,
          safeStatus,
          hasGymUpdate ? 1 : 0,
          serializedGymFee,
          hasDaySchedulesUpdate ? 1 : 0,
          serializedDaySchedules,
          safeTotalFee,
          effectiveIsFree ? 1 : 0,
          effectiveFreeCategory,
          effectiveFreeReason,
          submittedSpecial.isSpecial ? 1 : 0,
          effectiveSpecialName,
          req.params.id
        ]
      );

      if (activeReservation && submittedSpecial.isSpecial) {
        const specialRow = {
          res_id: req.params.id,
          res_fullname,
          res_facility,
          date_of_use: safeDate,
          end_date_of_use: safeEndDate,
          start_time: safeStart,
          end_time: safeEnd,
          day_schedules: hasDaySchedules ? JSON.stringify(daySchedules) : null,
          is_special_event: 1,
          special_event_name: effectiveSpecialName
        };
        const priorityResult = await applySpecialEventRescheduling(conn, {
          specialRow,
          specialDays: daySchedules,
          facilityIsGym
        });

        if (priorityResult.error) {
          await conn.rollback();
          return res.status(409).json({
            success: false,
            conflict: true,
            message: priorityResult.error
          });
        }
        rescheduled = priorityResult.moved || [];
      }

      await conn.commit();

      return res.json({
        success: true,
        message: 'Reservation updated',
        rescheduled
      });
    } catch (err) {
      try {
        await conn.rollback();
      } catch {
        // Transaction may already be closed.
      }
      throw err;
    } finally {
      conn.release();
    }
  } catch (err) {
    res.status(500).json({
      success: false,
      message: err.message
    });
  }
});

router.put('/:id/archive', async (req, res) => {
  try {
    const [result] = await db.query(
      "UPDATE reservations SET status = 'archived', timestamp = NOW() WHERE res_id = ?",
      [req.params.id]
    );
    if (!result.affectedRows) {
      return res.status(404).json({ success: false, message: 'Reservation not found' });
    }
    res.json({ success: true, message: 'Reservation archived' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.put('/:id/restore', async (req, res) => {
  try {
    const [result] = await db.query(
      "UPDATE reservations SET status = 'pending' WHERE res_id = ? AND LOWER(TRIM(status)) = 'archived'",
      [req.params.id]
    );
    if (!result.affectedRows) {
      return res.status(404).json({ success: false, message: 'Archived reservation not found' });
    }
    res.json({ success: true, message: 'Reservation restored' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ===============================
// DELETE
// ===============================
router.delete('/:id', async (req, res) => {
  try {
    await db.query(
      'DELETE FROM reservations WHERE res_id = ?',
      [req.params.id]
    );

    res.json({
      success: true,
      message: 'Reservation deleted'
    });
  } catch (err) {
    res.status(500).json({
      success: false,
      message: err.message
    });
  }
});

module.exports = router;
