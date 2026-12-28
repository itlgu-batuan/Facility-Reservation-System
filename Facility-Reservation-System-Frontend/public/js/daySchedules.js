export const RESERVATION_DURATION_MODES = ['whole_day', 'half_day', 'by_hour'];
const MAX_SCHEDULE_DAYS = 366;
const DAY_MS = 86400000;
const MONTH_LABELS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export function isDurationMode(value) {
  return RESERVATION_DURATION_MODES.includes(value);
}

export function getDurationModeLabel(mode) {
  if (mode === 'half_day') return 'Half Day';
  if (mode === 'by_hour') return 'By Hour';
  if (mode === 'whole_day') return 'Whole Day';
  if (mode === 'mixed') return 'Per-Day Schedule';
  return '';
}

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

export function normalizeScheduleDate(value) {
  const parts = parseDateParts(value);
  if (!parts) return '';
  return `${parts.year}-${pad2(parts.month)}-${pad2(parts.day)}`;
}

export function normalizeScheduleTime(value) {
  if (value === null || value === undefined) return '';
  const match = String(value).trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (!match) return '';

  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return '';
  return `${pad2(hour)}:${pad2(minute)}`;
}

export function parseDaySchedules(raw) {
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
      const durationMode = isDurationMode(requestedMode) ? requestedMode : null;
      const requestedPackage = String(entry.packageId ?? entry.package_id ?? '').trim();
      const packageId = /^[A-Za-z0-9_-]{1,64}$/.test(requestedPackage) ? requestedPackage : '';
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

export function buildDateRangeList(startDate, endDate, cap = MAX_SCHEDULE_DAYS) {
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

function parseGymDetails(raw) {
  if (!raw) return null;
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function getReservationDaySchedules(reservation) {
  if (!reservation || typeof reservation !== 'object') return [];
  const direct = parseDaySchedules(
    reservation.day_schedules ?? reservation.daySchedules
  );
  const gymDetails = parseGymDetails(reservation.gym_fee_details);
  const fromGym = gymDetails && Array.isArray(gymDetails.daySchedules)
    ? parseDaySchedules(gymDetails.daySchedules)
    : [];
  if (direct.length) {
    if (!fromGym.length) return direct;
    const gymByDate = new Map(fromGym.map((day) => [day.date, day]));
    return direct.map((day) => {
      if (day.packageId) return day;
      const packageId = gymByDate.get(day.date)?.packageId;
      return packageId ? { ...day, packageId } : day;
    });
  }
  return fromGym;
}

export function getReservationScheduleDays(reservation) {
  const saved = getReservationDaySchedules(reservation);
  if (saved.length) return saved;

  const startDate = normalizeScheduleDate(
    reservation?.date_of_use ?? reservation?.reservation_date ?? reservation?.date
  );
  if (!startDate) return [];

  const endDate =
    normalizeScheduleDate(reservation?.end_date_of_use) || startDate;
  const startTime = normalizeScheduleTime(reservation?.start_time);
  const endTime = normalizeScheduleTime(reservation?.end_time);

  return buildDateRangeList(startDate, endDate).map((date) => ({
    date,
    startTime,
    endTime,
    durationMode: null,
  }));
}

export function getDayWindowForDate(reservation, dateKey) {
  const key = normalizeScheduleDate(dateKey);
  if (!key || !reservation) return null;

  const saved = getReservationDaySchedules(reservation);
  if (saved.length) {
    const entry = saved.find((day) => day.date === key);
    return entry
      ? {
          startTime: entry.startTime,
          endTime: entry.endTime,
          durationMode: entry.durationMode,
          ...(entry.packageId ? { packageId: entry.packageId } : {}),
        }
      : null;
  }

  const startDate = normalizeScheduleDate(
    reservation.date_of_use ?? reservation.reservation_date ?? reservation.date
  );
  if (!startDate) return null;
  const endDate = normalizeScheduleDate(reservation.end_date_of_use) || startDate;
  if (key < startDate || key > endDate) return null;

  return {
    startTime: normalizeScheduleTime(reservation.start_time),
    endTime: normalizeScheduleTime(reservation.end_time),
    durationMode: null,
  };
}

export function hasVaryingDayTimes(reservation) {
  const days = getReservationScheduleDays(reservation).filter(
    (day) => day.startTime && day.endTime
  );
  if (days.length < 2) return false;
  const firstWindow = `${days[0].startTime}-${days[0].endTime}`;
  return days.some((day) => `${day.startTime}-${day.endTime}` !== firstWindow);
}

export function formatScheduleDate(value) {
  const key = normalizeScheduleDate(value);
  if (!key) return '';
  const [year, month, day] = key.split('-').map(Number);
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date(year, month - 1, day));
}

export function formatShortScheduleDate(value) {
  const key = normalizeScheduleDate(value);
  if (!key) return '';
  const [, month, day] = key.split('-').map(Number);
  return `${MONTH_LABELS[month - 1] || ''} ${day}`.trim();
}

export function formatScheduleRangeLabel(startDate, endDate) {
  const start = normalizeScheduleDate(startDate);
  if (!start) return '';
  const end = normalizeScheduleDate(endDate);
  if (!end || end === start) return formatScheduleDate(start);
  return `${formatScheduleDate(start)} – ${formatScheduleDate(end)}`;
}
