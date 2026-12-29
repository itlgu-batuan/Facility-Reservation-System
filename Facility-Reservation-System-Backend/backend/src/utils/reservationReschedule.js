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

/**
 * Move the remaining days of a reservation (every scheduled day on/after the
 * special event's start date) to the earliest free block after the event.
 * Example: booking Jan 1-5, event Jan 2-4 => remaining days Jan 2-5 (4 days)
 * are moved to Jan 5-8.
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
      };
    }
  }

  return {
    error: `Unable to find available dates for ${reservationRow.res_fullname || 'a conflicting reservation'} after the special event.`,
  };
}

function updateGymFeeDetailsForMove(rawDetails, remainingOriginalDays, movedDays) {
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

  details.days = movedDays.length;
  if (Array.isArray(details.daySchedules)) {
    const originalEntries = details.daySchedules;
    const byDate = new Map();
    originalEntries.forEach((entry) => {
      const date = normalizeScheduleDate(entry?.date);
      if (date) byDate.set(date, entry);
    });
    const fallbackStart = originalEntries.length - remainingOriginalDays.length;
    details.daySchedules = movedDays.map((day, index) => {
      const sourceDate = remainingOriginalDays[index]?.date;
      const oldEntry =
        (sourceDate && byDate.get(sourceDate)) ||
        (fallbackStart >= 0 ? originalEntries[fallbackStart + index] : null) ||
        {};
      return {
        ...oldEntry,
        date: day.date,
        startTime: day.startTime,
        endTime: day.endTime,
        ...(day.durationMode ? { durationMode: day.durationMode } : {}),
        ...(day.packageId ? { packageId: day.packageId } : {}),
      };
    });
  }

  const newStartDate = movedDays[0].date;
  const newEndDate = movedDays[movedDays.length - 1].date;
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
 * Reschedule every active, non-special reservation that conflicts with the
 * given special event. Must be called with a transaction connection.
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

  const specialConflicts = conflictRows.filter((row) => parseBooleanFlag(row.is_special_event));
  if (specialConflicts.length) {
    const first = specialConflicts[0];
    return {
      error: `This special event overlaps another special event (${first.special_event_name || first.res_fullname || 'Special event'}). Special events cannot be moved automatically.`,
    };
  }

  const activeRows = [specialRowForConflicts, ...rows];
  const targets = conflictRows
    .filter((row) => !parseBooleanFlag(row.is_special_event))
    .sort(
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

    const newDaySchedules = serializeScheduleDays(result.days, facilityIsGym);
    const newStartTime = toDbTime(result.days[0].startTime);
    const newEndTime = toDbTime(result.days[result.days.length - 1].endTime);
    const updatedGymDetails = updateGymFeeDetailsForMove(
      target.gym_fee_details,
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
        result.toStart,
        result.toEnd,
        newStartTime,
        newEndTime,
        JSON.stringify(newDaySchedules),
        updatedGymDetails,
        target.res_id,
      ]
    );

    target.date_of_use = result.toStart;
    target.end_date_of_use = result.toEnd;
    target.start_time = newStartTime;
    target.end_time = newEndTime;
    target.day_schedules = JSON.stringify(newDaySchedules);
    target.gym_fee_details = updatedGymDetails;

    moved.push({
      res_id: target.res_id,
      res_fullname: target.res_fullname,
      previous_start: result.fromStart,
      previous_end: result.fromEnd,
      new_start: result.toStart,
      new_end: result.toEnd,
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
