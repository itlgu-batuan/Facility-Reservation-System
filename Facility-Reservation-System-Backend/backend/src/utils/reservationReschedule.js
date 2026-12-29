const {
  listDateRange,
  normalizeScheduleDate,
  normalizeScheduleTime,
  parseDaySchedules,
  findScheduleConflicts,
} = require('./reservationSchedule');

const DAY_MS = 86400000;
const MAX_SEARCH_DAYS = 366;
const ACTIVE_STATUSES_SQL = "('pending', 'approved for payment', 'confirmed')";

function parseBooleanFlag(value) {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value === 1;
  const normalized = String(value ?? '').trim().toLowerCase();
  return normalized === '1' || normalized === 'true' || normalized === 'yes' || normalized === 'on';
}

function parseDateMs(value) {
  const date = normalizeScheduleDate(value);
  if (!date) return null;
  const [year, month, day] = date.split('-').map(Number);
  return Date.UTC(year, month - 1, day);
}

function formatDateMs(ms) {
  const date = new Date(ms);
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function addDays(date, amount) {
  const ms = parseDateMs(date);
  if (ms === null) return null;
  return formatDateMs(ms + Number(amount) * DAY_MS);
}

function diffDays(fromDate, toDate) {
  const from = parseDateMs(fromDate);
  const to = parseDateMs(toDate);
  if (from === null || to === null) return null;
  return Math.round((to - from) / DAY_MS);
}

function toDbTime(timeStr) {
  const normalized = normalizeScheduleTime(timeStr);
  if (!normalized) return null;
  return `${normalized}:00`;
}

function getRowScheduleDays(row) {
  const saved = parseDaySchedules(row?.day_schedules ?? row?.daySchedules);
  if (saved.length) return saved;

  const startDate = normalizeScheduleDate(row?.date_of_use);
  if (!startDate) return [];
  const endDate = normalizeScheduleDate(row?.end_date_of_use) || startDate;
  const startTime = normalizeScheduleTime(row?.start_time);
  const endTime = normalizeScheduleTime(row?.end_time);
  if (!startTime || !endTime) return [];

  return listDateRange(startDate, endDate).map((date) => ({
    date,
    startTime,
    endTime,
    durationMode: null,
  }));
}

function serializeScheduleDays(days, facilityIsGym) {
  return days.map((day) => {
    const entry = {
      date: day.date,
      startTime: day.startTime,
      endTime: day.endTime,
    };
    if (facilityIsGym) {
      entry.durationMode = day.durationMode || 'whole_day';
      if (day.packageId) entry.packageId = day.packageId;
    }
    return entry;
  });
}

function buildMovedScheduleEntry(sourceEntry, day) {
  return {
    ...(sourceEntry || {}),
    date: day.date,
    startTime: day.startTime,
    endTime: day.endTime,
    ...(day.durationMode ? { durationMode: day.durationMode } : {}),
    ...(day.packageId ? { packageId: day.packageId } : {}),
  };
}

/**
 * Move the remaining days of a reservation (every scheduled day on/after the
 * special event's start date) to the earliest free block after the event.
 * Scheduled days before the event starts stay booked as they are.
 * Example: booking Jan 1-5, event Jan 2-4 => Jan 1 stays booked and the
 * remaining 4 days (Jan 2-5) move to Jan 5-8 (booking days: Jan 1, Jan 5-8).
 */
function computeReschedule({
  reservationRow,
  specialStartDate,
  specialEndDate,
  otherRows,
  facilityIsGym = false,
}) {
  const days = getRowScheduleDays(reservationRow);
  if (!days.length) {
    return { error: 'Unable to read the schedule of a conflicting reservation.' };
  }

  const eventStart = normalizeScheduleDate(specialStartDate);
  const eventEnd = normalizeScheduleDate(specialEndDate) || eventStart;
  if (!eventStart || !eventEnd) {
    return { error: 'Invalid special event dates.' };
  }

  const keptDays = days.filter((day) => day.date < eventStart);
  const remainingDays = days.filter((day) => day.date >= eventStart);
  if (!remainingDays.length) {
    return { error: 'A conflicting reservation has no remaining days to move.' };
  }

  const searchStart = addDays(eventEnd, 1);
  if (!searchStart) {
    return { error: 'Unable to compute the date after the special event.' };
  }

  const firstRemainingDate = remainingDays[0].date;
  for (let step = 0; step <= MAX_SEARCH_DAYS; step += 1) {
    const candidateStart = addDays(searchStart, step);
    const shift = diffDays(firstRemainingDate, candidateStart);
    const movedDays = remainingDays.map((day) => ({
      ...day,
      date: addDays(day.date, shift),
    }));
    const candidateEnd = movedDays[movedDays.length - 1].date;

    const conflicts = findScheduleConflicts({
      existingRows: otherRows,
      daySchedules: movedDays,
      startDate: candidateStart,
      endDate: candidateEnd,
      startTime: movedDays[0].startTime,
      endTime: movedDays[movedDays.length - 1].endTime,
    });

    if (!conflicts.length) {
      const bookingDays = [...keptDays, ...movedDays];
      return {
        moved: true,
        fromStart: normalizeScheduleDate(reservationRow.date_of_use),
        fromEnd:
          normalizeScheduleDate(reservationRow.end_date_of_use) ||
          normalizeScheduleDate(reservationRow.date_of_use),
        toStart: candidateStart,
        toEnd: candidateEnd,
        days: movedDays,
        remainingOriginalDays: remainingDays,
        keptDays,
        bookingDays,
        bookingStart: bookingDays[0].date,
        bookingEnd: candidateEnd,
      };
    }
  }

  return {
    error: `Unable to find available dates for ${reservationRow.res_fullname || 'a conflicting reservation'} after the special event.`,
  };
}

function updateGymFeeDetailsForMove(rawDetails, keptDays, remainingOriginalDays, movedDays) {
  if (!rawDetails) return null;

  let details;
  try {
    details = typeof rawDetails === 'string' ? JSON.parse(rawDetails) : rawDetails;
  } catch {
    return rawDetails;
  }
  if (!details || typeof details !== 'object' || Array.isArray(details)) {
    return rawDetails;
  }

  const bookingDays = [...keptDays, ...movedDays];
  details.days = bookingDays.length;
  if (Array.isArray(details.daySchedules)) {
    const originalEntries = details.daySchedules;
    const byDate = new Map();
    originalEntries.forEach((entry) => {
      const date = normalizeScheduleDate(entry?.date);
      if (date) byDate.set(date, entry);
    });

    const keptEntries = keptDays.map((day, index) => {
      const oldEntry = byDate.get(day.date) || originalEntries[index] || {};
      return buildMovedScheduleEntry(oldEntry, day);
    });

    const fallbackStart = originalEntries.length - remainingOriginalDays.length;
    const movedEntries = movedDays.map((day, index) => {
      const sourceDate = remainingOriginalDays[index]?.date;
      const oldEntry =
        (sourceDate && byDate.get(sourceDate)) ||
        (fallbackStart >= 0 ? originalEntries[fallbackStart + index] : null) ||
        {};
      return buildMovedScheduleEntry(oldEntry, day);
    });

    details.daySchedules = [...keptEntries, ...movedEntries];
  }

  const newStartDate = bookingDays[0].date;
  const newEndDate = bookingDays[bookingDays.length - 1].date;
  ['dateOfUse', 'startDate', 'date_of_use'].forEach((key) => {
    if (Object.prototype.hasOwnProperty.call(details, key)) details[key] = newStartDate;
  });
  ['endDateOfUse', 'endDate', 'end_date_of_use'].forEach((key) => {
    if (Object.prototype.hasOwnProperty.call(details, key)) details[key] = newEndDate;
  });

  return JSON.stringify(details);
}

async function getActiveFacilityRows(executor, facility, excludeId = null) {
  const params = [facility];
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
        res_facility,
        DATE_FORMAT(date_of_use, '%Y-%m-%d') AS date_of_use,
        DATE_FORMAT(COALESCE(end_date, date_of_use), '%Y-%m-%d') AS end_date_of_use,
        start_time,
        end_time,
        status,
        control_number,
        day_schedules,
        gym_fee_details,
        COALESCE(is_special_event, 0) AS is_special_event,
        special_event_name
      FROM reservations
      WHERE LOWER(TRIM(res_facility)) = LOWER(TRIM(?))
        AND LOWER(TRIM(COALESCE(status, ''))) IN ${ACTIVE_STATUSES_SQL}
        ${excludeClause}
      ORDER BY date_of_use ASC, start_time ASC, res_id ASC
    `,
    params
  );
  return rows;
}

/**
 * Reschedule every active reservation that conflicts with the given special
 * event, including free-use bookings and other special events. The newly saved
 * special event takes priority. Must be called with a transaction connection.
 */
async function applySpecialEventRescheduling(conn, { specialRow, specialDays = [], facilityIsGym = false }) {
  const specialStart = normalizeScheduleDate(specialRow.date_of_use);
  const specialEnd = normalizeScheduleDate(specialRow.end_date_of_use) || specialStart;
  if (!specialStart) {
    return { moved: [], error: 'Invalid special event start date.' };
  }

  const rows = await getActiveFacilityRows(conn, specialRow.res_facility, specialRow.res_id);
  const serializedSpecialDays = specialDays.length
    ? JSON.stringify(serializeScheduleDays(specialDays, facilityIsGym))
    : null;
  const specialRowForConflicts = {
    ...specialRow,
    date_of_use: specialStart,
    end_date_of_use: specialEnd,
    start_time: normalizeScheduleTime(specialRow.start_time),
    end_time: normalizeScheduleTime(specialRow.end_time),
    day_schedules: serializedSpecialDays,
    is_special_event: 1,
  };

  const rawConflicts = findScheduleConflicts({
    existingRows: rows,
    daySchedules: specialDays,
    startDate: specialStart,
    endDate: specialEnd,
    startTime: specialRowForConflicts.start_time,
    endTime: specialRowForConflicts.end_time,
  });

  const conflictIds = new Set(rawConflicts.map((row) => String(row.res_id)));
  const conflictRows = rows.filter((row) => conflictIds.has(String(row.res_id)));

  const activeRows = [specialRowForConflicts, ...rows];
  const targets = conflictRows.sort(
    (a, b) =>
      String(a.date_of_use).localeCompare(String(b.date_of_use)) ||
      Number(a.res_id) - Number(b.res_id)
  );

  const moved = [];

  for (const target of targets) {
    const otherRows = activeRows.filter((row) => String(row.res_id) !== String(target.res_id));
    const result = computeReschedule({
      reservationRow: target,
      specialStartDate: specialStart,
      specialEndDate: specialEnd,
      otherRows,
      facilityIsGym,
    });

    if (result.error) {
      return { error: result.error };
    }

    const bookingDays = result.bookingDays;
    const keptDays = result.keptDays || [];
    const newDaySchedules = serializeScheduleDays(bookingDays, facilityIsGym);
    const newStartTime = toDbTime(bookingDays[0].startTime);
    const newEndTime = toDbTime(bookingDays[bookingDays.length - 1].endTime);
    const updatedGymDetails = updateGymFeeDetailsForMove(
      target.gym_fee_details,
      keptDays,
      result.remainingOriginalDays,
      result.days
    );

    await conn.query(
      `
        UPDATE reservations
        SET date_of_use = ?,
            end_date = ?,
            start_time = ?,
            end_time = ?,
            day_schedules = ?,
            gym_fee_details = ?
        WHERE res_id = ?
      `,
      [
        result.bookingStart,
        result.bookingEnd,
        newStartTime,
        newEndTime,
        JSON.stringify(newDaySchedules),
        updatedGymDetails,
        target.res_id,
      ]
    );

    target.date_of_use = result.bookingStart;
    target.end_date_of_use = result.bookingEnd;
    target.start_time = newStartTime;
    target.end_time = newEndTime;
    target.day_schedules = JSON.stringify(newDaySchedules);
    target.gym_fee_details = updatedGymDetails;

    moved.push({
      res_id: target.res_id,
      res_fullname: target.res_fullname,
      previous_start: result.fromStart,
      previous_end: result.fromEnd,
      new_start: result.bookingStart,
      new_end: result.bookingEnd,
      kept_days: keptDays.map((day) => day.date),
      moved_from_start: result.remainingOriginalDays[0]?.date || null,
      moved_from_end: result.remainingOriginalDays[result.remainingOriginalDays.length - 1]?.date || null,
      moved_to_start: result.toStart,
      moved_to_end: result.toEnd,
      new_day_schedules: newDaySchedules,
    });
  }

  return { moved };
}

module.exports = {
  addDays,
  diffDays,
  getRowScheduleDays,
  serializeScheduleDays,
  computeReschedule,
  applySpecialEventRescheduling,
};
