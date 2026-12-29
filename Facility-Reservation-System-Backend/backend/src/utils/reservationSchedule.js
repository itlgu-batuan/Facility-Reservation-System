const DURATION_MODES = ['whole_day', 'half_day', 'by_hour'];
const MAX_SCHEDULE_DAYS = 366;
const DAY_MS = 86400000;

function pad2(value) {
  return String(value).padStart(2, '0');
}

function parseDateParts(value) {
  if (value === null || value === undefined) return null;
  const match = String(value).trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;

  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }

  return { year, month, day, time: date.getTime() };
}

function normalizeScheduleDate(value) {
  const parts = parseDateParts(value);
  if (!parts) return null;
  return `${parts.year}-${pad2(parts.month)}-${pad2(parts.day)}`;
}

function normalizeScheduleTime(value) {
  if (value === null || value === undefined) return null;
  const match = String(value).trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (!match) return null;

  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  return `${pad2(hour)}:${pad2(minute)}`;
}

function listDateRange(startDate, endDate, cap = MAX_SCHEDULE_DAYS) {
  const start = parseDateParts(startDate);
  if (!start) return [];

  const endParts = parseDateParts(endDate) || start;
  const rangeEnd = endParts.time >= start.time ? endParts.time : start.time;
  const totalDays = Math.floor((rangeEnd - start.time) / DAY_MS) + 1;
  if (totalDays > cap) return [];

  const dates = [];
  for (let index = 0; index < totalDays; index += 1) {
    const current = new Date(start.time + index * DAY_MS);
    dates.push(
      `${current.getUTCFullYear()}-${pad2(current.getUTCMonth() + 1)}-${pad2(current.getUTCDate())}`
    );
  }
  return dates;
}

function normalizePackageId(value) {
  const packageId = String(value ?? '').trim();
  return /^[A-Za-z0-9_-]{1,64}$/.test(packageId) ? packageId : '';
}

function parseDaySchedules(raw) {
  if (!raw) return [];
  let source = raw;

  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    try {
      source = JSON.parse(trimmed);
    } catch {
      return [];
    }
  }

  if (!Array.isArray(source)) return [];

  return source
    .map((entry) => {
      if (!entry || typeof entry !== 'object') return null;
      const date = normalizeScheduleDate(entry.date ?? entry.date_of_use);
      const startTime = normalizeScheduleTime(entry.startTime ?? entry.start_time);
      const endTime = normalizeScheduleTime(entry.endTime ?? entry.end_time);
      if (!date || !startTime || !endTime) return null;
      const requestedMode = entry.durationMode ?? entry.duration_mode;
      const durationMode = DURATION_MODES.includes(requestedMode) ? requestedMode : null;
      const packageId = normalizePackageId(entry.packageId ?? entry.package_id);
      return {
        date,
        startTime,
        endTime,
        durationMode,
        ...(packageId ? { packageId } : {}),
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.date.localeCompare(b.date));
}

function normalizeDaySchedulesInput(raw, options = {}) {
  const { facilityIsGym = false, startDate = null, endDate = null, allowGaps = false } = options;
  if (raw === undefined || raw === null || raw === '') {
    return { list: [], error: '' };
  }

  let source = raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return { list: [], error: '' };
    try {
      source = JSON.parse(trimmed);
    } catch {
      return { list: [], error: 'Invalid day schedule data.' };
    }
  }

  if (!Array.isArray(source)) {
    return { list: [], error: 'Invalid day schedule data.' };
  }
  if (source.length === 0) {
    return { list: [], error: '' };
  }

  const seen = new Set();
  const list = [];

  for (let index = 0; index < source.length; index += 1) {
    const entry = source[index];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      return { list: [], error: `Invalid schedule entry for day ${index + 1}.` };
    }

    const date = normalizeScheduleDate(entry.date ?? entry.date_of_use);
    if (!date) {
      return { list: [], error: `Invalid date in day schedule entry ${index + 1}.` };
    }

    const startTime = normalizeScheduleTime(entry.startTime ?? entry.start_time);
    const endTime = normalizeScheduleTime(entry.endTime ?? entry.end_time);
    if (!startTime || !endTime) {
      return { list: [], error: `Please set start and end time for ${date}.` };
    }
    if (startTime >= endTime) {
      return { list: [], error: `End time must be later than start time on ${date}.` };
    }
    if (seen.has(date)) {
      return { list: [], error: `Duplicate day schedule entry for ${date}.` };
    }
    seen.add(date);

    if (facilityIsGym) {
      const requestedMode = entry.durationMode ?? entry.duration_mode ?? 'whole_day';
      const durationMode = DURATION_MODES.includes(requestedMode) ? requestedMode : 'whole_day';
      const packageId = normalizePackageId(entry.packageId ?? entry.package_id);
      list.push({
        date,
        startTime,
        endTime,
        durationMode,
        ...(packageId ? { packageId } : {}),
      });
    } else {
      list.push({ date, startTime, endTime });
    }
  }

  list.sort((a, b) => a.date.localeCompare(b.date));

  if (startDate) {
    const expectedDates = listDateRange(startDate, endDate || startDate);
    if (!expectedDates.length) {
      return { list: [], error: 'Reservation date range is too long for day schedules.' };
    }
    const rangeStart = expectedDates[0];
    const rangeEnd = expectedDates[expectedDates.length - 1];
    const allWithinRange = list.every((day) => day.date >= rangeStart && day.date <= rangeEnd);
    if (!allWithinRange) {
      return {
        list: [],
        error: 'Day schedules must fall within the reservation date range.',
      };
    }
    // allowGaps is only used when editing a reservation whose schedule was
    // already split by a special-event move (e.g. Jan 1, then Jan 5-8).
    if (!allowGaps) {
      const matchesRange =
        expectedDates.length === list.length &&
        expectedDates.every((date, index) => date === list[index].date);
      if (!matchesRange) {
        return {
          list: [],
          error: 'Day schedules must include one schedule for every reservation day.',
        };
      }
    }
  }

  return { list, error: '' };
}

function getRowScheduleMap(row) {
  const map = new Map();
  if (!row || typeof row !== 'object') return map;

  const schedules = parseDaySchedules(row.day_schedules ?? row.daySchedules);
  if (schedules.length) {
    schedules.forEach((day) => map.set(day.date, day));
    return map;
  }

  const startDate = normalizeScheduleDate(
    row.date_of_use ?? row.reservation_date ?? row.date
  );
  if (!startDate) return map;

  const endDate = normalizeScheduleDate(row.end_date_of_use) || startDate;
  const startTime = normalizeScheduleTime(row.start_time);
  const endTime = normalizeScheduleTime(row.end_time);
  if (!startTime || !endTime) return map;

  listDateRange(startDate, endDate).forEach((date) => {
    map.set(date, { date, startTime, endTime });
  });
  return map;
}

function findScheduleConflicts({
  existingRows,
  daySchedules = [],
  startDate,
  endDate,
  startTime,
  endTime,
}) {
  const newWindows = new Map();
  const provided = parseDaySchedules(daySchedules);

  if (provided.length) {
    provided.forEach((day) => newWindows.set(day.date, day));
  } else {
    const rangeStart = normalizeScheduleDate(startDate);
    const rangeEnd = normalizeScheduleDate(endDate) || rangeStart;
    const safeStart = normalizeScheduleTime(startTime);
    const safeEnd = normalizeScheduleTime(endTime);
    if (!rangeStart || !safeStart || !safeEnd) return [];
    listDateRange(rangeStart, rangeEnd).forEach((date) => {
      newWindows.set(date, { date, startTime: safeStart, endTime: safeEnd });
    });
  }

  const conflicts = [];
  (Array.isArray(existingRows) ? existingRows : []).forEach((row) => {
    const existingWindows = getRowScheduleMap(row);
    if (!existingWindows.size) return;

    newWindows.forEach((candidate, date) => {
      const existing = existingWindows.get(date);
      if (!existing) return;
      if (candidate.startTime < existing.endTime && existing.startTime < candidate.endTime) {
        conflicts.push({
          ...row,
          conflict_date: date,
          conflict_start_time: existing.startTime,
          conflict_end_time: existing.endTime,
        });
      }
    });
  });

  conflicts.sort(
    (a, b) =>
      String(a.conflict_date).localeCompare(String(b.conflict_date)) ||
      String(a.conflict_start_time).localeCompare(String(b.conflict_start_time))
  );
  return conflicts;
}

function formatTimeLabel(timeStr) {
  if (!timeStr) return '';
  const [hourStr, minuteStr = '00'] = String(timeStr).split(':');
  const hour = Number(hourStr);
  if (!Number.isFinite(hour)) return String(timeStr);
  const period = hour >= 12 ? 'PM' : 'AM';
  const hour12 = hour % 12 || 12;
  return `${hour12}:${minuteStr.slice(0, 2)} ${period}`;
}

function buildConflictMessage(conflicts) {
  const first = Array.isArray(conflicts) ? conflicts[0] : null;
  if (!first) return 'Time slot unavailable: conflicts with an existing reservation.';

  const statusLabel = String(first.status || 'active').toLowerCase();
  const startTime =
    first.conflict_start_time || normalizeScheduleTime(first.start_time) || '';
  const endTime = first.conflict_end_time || normalizeScheduleTime(first.end_time) || '';
  const date = first.conflict_date || first.date_of_use || '';
  return `Time slot unavailable: conflicts with an existing ${statusLabel} reservation (${formatTimeLabel(startTime)} - ${formatTimeLabel(endTime)}) on ${date}.`;
}

module.exports = {
  DURATION_MODES,
  listDateRange,
  normalizeScheduleDate,
  normalizeScheduleTime,
  parseDaySchedules,
  normalizeDaySchedulesInput,
  findScheduleConflicts,
  buildConflictMessage,
};
