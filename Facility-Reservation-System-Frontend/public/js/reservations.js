import { buildAddonChecklistHtml, collectSelectedAddonIds, fetchAddonCatalog, getAddonSelectionKey, loadAddonSelection, saveAddonSelection } from './addonUtils.js';
import {
  GYMNASIUM_ADDONS,
  GYMNASIUM_PACKAGES,
  GYMNASIUM_PERSONNEL,
  GYMNASIUM_STANDARD_FEES,
  buildGymFeeDetailsPayload,
  computeGymnasiumFeeBreakdown,
  countReservationDays,
  createDefaultGymFeeConfig,
  detectScheduleContext,
  formatPeso,
  isGymnasiumFacility,
  parseGymFeeDetails,
} from './gymnasiumFees.js?v=20261229-06';
import {
  buildDateRangeList,
  formatScheduleDate,
  formatScheduleRangeLabel,
  formatShortScheduleDate,
  getDayWindowForDate,
  getReservationDaySchedules,
  getReservationScheduleDays,
  isDurationMode,
  normalizeScheduleDate,
  normalizeScheduleTime,
} from './daySchedules.js?v=20261229-06';
import { escapeHtml, getStatusClass, showToast } from './utils.js';

const API_BASE = window.API_BASE || window.location.origin;
// Half Day is intentionally not offered for new reservations. Existing records
// saved with half_day still display and compute correctly (see daySchedules.js
// and gymnasiumFees.js), and renderDailyScheduleSection adds a legacy option
// for those days only.
const DURATION_MODE_OPTIONS = [
  { value: 'whole_day', label: 'Whole Day' },
  { value: 'by_hour', label: 'By Hour' },
];

async function fetchReservations() {
  const res = await fetch(`${API_BASE}/api/reservations`);

  if (!res.ok) {
    throw new Error(`Failed to fetch reservations: ${res.status}`);
  }

  return await res.json();
}

const reservationState = {
  search: '',
  status: 'all',
  dateBookings: [],
  daySchedules: [],
  // Days inside the selected start-end range that are intentionally not
  // scheduled (kept open after a special event moved them away).
  scheduleGapDates: [],
  gymConfig: createDefaultGymFeeConfig(),
  manualContextOverrides: {
    weekend: false,
    night: false,
  },
  editingWasFree: false,
  editingHadSavedGym: false,
};

function isSuperAdmin() {
  return String(localStorage.getItem('role') || '').trim().toLowerCase() === 'super admin';
}

function parseFlag(value) {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value === 1;
  return ['1', 'true', 'yes', 'on'].includes(String(value ?? '').trim().toLowerCase());
}

function isReservationFree(reservation) {
  return parseFlag(reservation?.is_free);
}

function isSpecialReservation(reservation) {
  return parseFlag(reservation?.is_special_event);
}

function isFreeChecked() {
  return Boolean(document.getElementById('newResIsFree')?.checked);
}

function isSpecialChecked() {
  return Boolean(document.getElementById('newResIsSpecial')?.checked);
}

function syncSpecialEventUi() {
  const checkbox = document.getElementById('newResIsSpecial');
  const details = document.getElementById('newResSpecialDetails');
  details?.classList.toggle('hidden', !checkbox?.checked);
}

function updateFreeReasonRequirement() {
  const category = document.getElementById('newResFreeCategory')?.value || '';
  const required = category.toLowerCase() === 'other';
  const star = document.getElementById('freeReasonRequired');
  const reasonInput = document.getElementById('newResFreeReason');

  star?.classList.toggle('hidden', !required);
  if (reasonInput) {
    reasonInput.placeholder = required
      ? 'Describe the free-use justification'
      : 'Optional details (e.g. Barangay Assembly / DepEd activity)';
  }
}

function syncFreeUseUi() {
  const freeCheckbox = document.getElementById('newResIsFree');
  const details = document.getElementById('newResFreeDetails');
  const section = document.getElementById('newResFreePackageSection');
  const facility = document.getElementById('newResFacility')?.value || '';
  const applies = isGymnasiumFacility(facility);

  section?.classList.toggle('hidden', !applies);

  if (!applies && freeCheckbox) {
    freeCheckbox.checked = false;
  }

  const isFree = applies && Boolean(freeCheckbox?.checked);
  details?.classList.toggle('hidden', !isFree);
  details?.classList.toggle('grid', isFree);
  updateFreeReasonRequirement();
  renderGymnasiumFeeSection();
}

function formatTime12(timeStr) {
  if (!timeStr) return '—';
  const d = new Date(`1970-01-01T${timeStr}`);
  if (Number.isNaN(d.getTime())) return escapeHtml(timeStr);
  return d.toLocaleTimeString('en-PH', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

function toSeconds(timeStr) {
  if (!timeStr) return null;
  const parts = String(timeStr).trim().split(':').map(Number);
  if (parts.length < 2 || parts.some(Number.isNaN)) return null;
  return parts[0] * 3600 + parts[1] * 60 + (parts[2] || 0);
}

function todayLocalISO() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function validateContact(value) {
  return /^09\d{9}$/.test(String(value || '').trim());
}

function setContactError(show) {
  const err = document.getElementById('contactError');
  const input = document.getElementById('newResContact');
  if (err) err.classList.toggle('hidden', !show);
  if (input) {
    input.classList.toggle('border-rose-400', show);
    input.classList.toggle('ring-4', show);
    input.classList.toggle('ring-rose-100', show);
    input.setAttribute('aria-invalid', show ? 'true' : 'false');
  }
}

function validateBookingDates(startDate, endDate) {
  const today = todayLocalISO();
  if (!startDate) return 'Please select the start date of use.';
  if (startDate < today) return 'You cannot book a past date. Please choose today or a future date.';
  if (endDate) {
    if (endDate < today) return 'You cannot book a past date. Please choose today or a future date.';
    if (endDate < startDate) return 'End date cannot be earlier than the start date.';
  }
  return '';
}

function bindDateInputGuards() {
  const today = todayLocalISO();
  const startInput = document.getElementById('newResDate');
  const endInput = document.getElementById('newResEndDate');
  if (startInput) {
    startInput.min = today;
    if (startInput.value && startInput.value < today) startInput.value = '';
  }
  if (endInput) {
    endInput.min = startInput?.value || today;
    if (endInput.value && endInput.value < today) endInput.value = '';
    if (startInput?.value && endInput.value && endInput.value < startInput.value) endInput.value = '';
  }

  const contactInput = document.getElementById('newResContact');
  if (contactInput && !contactInput.dataset.bound) {
    contactInput.dataset.bound = 'true';
    contactInput.addEventListener('input', () => {
      contactInput.value = contactInput.value.replace(/\D/g, '').slice(0, 11);
      if (contactInput.value) setContactError(false);
    });
    contactInput.addEventListener('blur', () => {
      if (contactInput.value && !validateContact(contactInput.value)) setContactError(true);
    });
  }
}

function setModalError(message) {
  const banner = document.getElementById('reservationErrorBanner');
  if (!banner) return;
  if (!message) {
    banner.textContent = '';
    banner.classList.add('hidden');
    return;
  }
  banner.textContent = message;
  banner.classList.remove('hidden');
}

function getSelectedReservationDays() {
  const startDate = document.getElementById('newResDate')?.value || '';
  const endDate = document.getElementById('newResEndDate')?.value || startDate;
  return countReservationDays(startDate, endDate);
}

function getSelectedDateRange() {
  const startDate = document.getElementById('newResDate')?.value || '';
  const endDateValue = document.getElementById('newResEndDate')?.value || '';
  return { startDate, endDate: endDateValue || startDate };
}

function dateKeyToUtcMs(dateKey) {
  const key = normalizeScheduleDate(dateKey);
  if (!key) return null;
  const [year, month, day] = key.split('-').map(Number);
  return Date.UTC(year, month - 1, day);
}

function getScheduleGapDatesInRange(startDate, endDate) {
  const range = buildDateRangeList(startDate, endDate || startDate);
  const gapSet = new Set(reservationState.scheduleGapDates || []);
  return range.filter((date) => gapSet.has(date));
}

function computeScheduleGapDates(startDate, endDate, daySchedules) {
  const range = buildDateRangeList(startDate, endDate || startDate);
  const scheduled = new Set(
    (Array.isArray(daySchedules) ? daySchedules : [])
      .map((day) => normalizeScheduleDate(day?.date))
      .filter(Boolean)
  );
  // Legacy rows without day_schedules fall back to the full date range.
  if (!scheduled.size) return [];
  return range.filter((date) => !scheduled.has(date));
}

function groupConsecutiveDates(dates) {
  const keys = [
    ...new Set(
      (Array.isArray(dates) ? dates : [])
        .map((date) => normalizeScheduleDate(date))
        .filter(Boolean)
    ),
  ].sort();
  const groups = [];
  keys.forEach((key) => {
    const last = groups[groups.length - 1];
    const lastMs = last ? dateKeyToUtcMs(last.end) : null;
    const keyMs = dateKeyToUtcMs(key);
    if (last && lastMs !== null && keyMs !== null && keyMs - lastMs === 86400000) {
      last.end = key;
    } else {
      groups.push({ start: key, end: key });
    }
  });
  return groups;
}

function formatConsecutiveDateRanges(dates, { short = false } = {}) {
  return groupConsecutiveDates(dates)
    .map(({ start, end }) => {
      if (start === end) {
        return short ? formatShortScheduleDate(start) : formatTableDate(start);
      }
      if (short) {
        return `${formatShortScheduleDate(start)} – ${formatShortScheduleDate(end)}`;
      }
      const sameYear = start.slice(0, 4) === end.slice(0, 4);
      return sameYear
        ? `${formatShortScheduleDate(start)} – ${formatTableDate(end)}`
        : `${formatTableDate(start)} – ${formatTableDate(end)}`;
    })
    .join(', ');
}

function formatBookingScheduleRange(reservation, { short = false } = {}) {
  const scheduled = getReservationScheduleDays(reservation)
    .map((day) => normalizeScheduleDate(day.date))
    .filter(Boolean);
  if (scheduled.length) {
    const groups = groupConsecutiveDates(scheduled);
    if (groups.length > 1) {
      return formatConsecutiveDateRanges(scheduled, { short });
    }
  }
  const start = reservation?.date_of_use;
  const end = reservation?.end_date_of_use || start;
  if (short) {
    return `${formatShortScheduleDate(start)} – ${formatShortScheduleDate(end)}`;
  }
  return formatScheduleRangeLabel(start, end);
}

function normalizeDayPackageId(value) {
  const packageId = String(value ?? '').trim();
  return GYMNASIUM_PACKAGES.some((pkg) => pkg.id === packageId) ? packageId : '';
}

function getActiveDaySchedules() {
  const { startDate, endDate } = getSelectedDateRange();
  const gapSet = new Set(reservationState.scheduleGapDates || []);
  const dates = buildDateRangeList(startDate, endDate).filter((date) => !gapSet.has(date));
  const byDate = new Map((reservationState.daySchedules || []).map((day) => [day.date, day]));

  return dates
    .map((date) => byDate.get(date))
    .filter(Boolean)
    .map((day) => {
      const packageId = normalizeDayPackageId(day.packageId);
      return {
        date: day.date,
        startTime: normalizeScheduleTime(day.startTime),
        endTime: normalizeScheduleTime(day.endTime),
        durationMode: isDurationMode(day.durationMode) ? day.durationMode : 'whole_day',
        ...(packageId ? { packageId } : {}),
      };
    });
}

function syncDaySchedulesFromInputs({ resetTimes = false } = {}) {
  const { startDate, endDate } = getSelectedDateRange();
  const allDates = buildDateRangeList(startDate, endDate);
  const gapSet = new Set(reservationState.scheduleGapDates || []);
  // Keep only the skipped days that still fall inside the selected range.
  reservationState.scheduleGapDates = allDates.filter((date) => gapSet.has(date));
  const dates = allDates.filter((date) => !gapSet.has(date));
  const startTemplate = normalizeScheduleTime(document.getElementById('newResStart')?.value);
  const endTemplate = normalizeScheduleTime(document.getElementById('newResEnd')?.value);
  const defaultMode = isDurationMode(reservationState.gymConfig.durationMode)
    ? reservationState.gymConfig.durationMode
    : 'whole_day';
  const existingByDate = new Map((reservationState.daySchedules || []).map((day) => [day.date, day]));
  const customActive =
    Boolean(reservationState.gymConfig.customPackagePerDay) && dates.length > 1;
  if (!customActive) {
    reservationState.gymConfig.customPackagePerDay = false;
  }
  const defaultPackageId =
    normalizeDayPackageId(reservationState.gymConfig.packageId) ||
    GYMNASIUM_PACKAGES[0]?.id ||
    '';

  reservationState.daySchedules = dates.map((date) => {
    const previous = existingByDate.get(date);
    const packageId = customActive
      ? normalizeDayPackageId(previous?.packageId) || defaultPackageId
      : '';
    return {
      date,
      startTime:
        resetTimes || !previous
          ? startTemplate
          : normalizeScheduleTime(previous.startTime),
      endTime:
        resetTimes || !previous ? endTemplate : normalizeScheduleTime(previous.endTime),
      durationMode:
        previous && isDurationMode(previous.durationMode)
          ? previous.durationMode
          : defaultMode,
      ...(packageId ? { packageId } : {}),
    };
  });
}

function buildDaySchedulesPayload(days) {
  const facility = document.getElementById('newResFacility')?.value || '';
  const isGym = isGymnasiumFacility(facility);
  const customActive =
    isGym &&
    Boolean(reservationState.gymConfig.customPackagePerDay) &&
    Array.isArray(days) &&
    days.length > 1;
  const defaultPackageId =
    normalizeDayPackageId(reservationState.gymConfig.packageId) ||
    GYMNASIUM_PACKAGES[0]?.id ||
    '';

  return days.map((day) => {
    if (!isGym) {
      return {
        date: day.date,
        startTime: day.startTime,
        endTime: day.endTime,
      };
    }
    const packageId = customActive
      ? normalizeDayPackageId(day.packageId) || defaultPackageId
      : '';
    return {
      date: day.date,
      startTime: day.startTime,
      endTime: day.endTime,
      durationMode: isDurationMode(day.durationMode) ? day.durationMode : 'whole_day',
      ...(packageId ? { packageId } : {}),
    };
  });
}

function updateDailyFeeLabels(breakdown) {
  const feeNodes = document.querySelectorAll('#dailyScheduleSection [data-day-fee]');
  if (!feeNodes.length) return;
  const computed = Array.isArray(breakdown?.daySchedules) ? breakdown.daySchedules : [];

  feeNodes.forEach((node) => {
    const index = Number(node.dataset.dayFee);
    const day = computed[index];
    if (!day) {
      node.textContent = '—';
      node.className = 'mt-1 text-[11px] font-bold text-slate-400';
      return;
    }
    const free = Boolean(breakdown.packageWaived);
    const packageSuffix =
      breakdown.config?.customPackagePerDay && day.packageName
        ? ` · ${day.packageName}`
        : '';
    node.textContent = free
      ? `Day fee: FREE${packageSuffix}`
      : `Day fee: ${formatPeso(day.amount)}${packageSuffix}`;
    node.className = `mt-1 text-[11px] font-bold ${free ? 'text-emerald-700' : 'text-blue-700'}`;
  });
}

function renderDailyScheduleSection() {
  const section = document.getElementById('dailyScheduleSection');
  if (!section) return;

  syncDaySchedulesFromInputs();

  const facility = document.getElementById('newResFacility')?.value || '';
  const isGym = isGymnasiumFacility(facility);
  const canPickDuration = isGym && isSuperAdmin();
  const { startDate, endDate } = getSelectedDateRange();
  const rows = reservationState.daySchedules;
  const gapDates = getScheduleGapDatesInRange(startDate, endDate);

  if (!startDate || rows.length === 0) {
    section.classList.add('hidden');
    section.innerHTML = '';
    return;
  }

  const rowClass = canPickDuration ? 'has-billing' : '';
  const billingHint = isGym
    ? canPickDuration
      ? ' Each gymnasium row can use its own Duration & Billing Option.'
      : ' Gymnasium package fees use the default billing option.'
    : '';

  const rowsHtml = rows
    .map((day, index) => {
      const feeHtml = isGym
        ? `<p class="mt-1 text-[11px] font-bold text-slate-500" data-day-fee="${index}">—</p>`
        : '';
      // Legacy reservations saved with Half Day keep showing that value when
      // edited; it is not offered for any other day.
      const modeOptions =
        day.durationMode === 'half_day'
          ? [...DURATION_MODE_OPTIONS, { value: 'half_day', label: 'Half Day (legacy)' }]
          : DURATION_MODE_OPTIONS;
      const durationHtml = canPickDuration
        ? `
          <div>
            <label class="mb-1 block text-[10px] font-bold uppercase tracking-wide text-slate-400" for="dayDuration${index}">Billing</label>
            <select id="dayDuration${index}" data-day-duration="${index}" class="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100">
              ${modeOptions.map(
                (option) =>
                  `<option value="${option.value}" ${option.value === day.durationMode ? 'selected' : ''}>${option.label}</option>`
              ).join('')}
            </select>
          </div>`
        : '';

      return `
        <div class="daily-schedule-row ${rowClass} rounded-xl border border-slate-200 bg-white p-3" data-day-row="${index}">
          <div>
            <p class="text-[10px] font-bold uppercase tracking-wide text-slate-400">Day ${index + 1}</p>
            <p class="mt-0.5 text-xs font-bold text-slate-800">${escapeHtml(formatScheduleDate(day.date))}</p>
            ${feeHtml}
          </div>
          <div>
            <label class="mb-1 block text-[10px] font-bold uppercase tracking-wide text-slate-400" for="dayStart${index}">Start</label>
            <input id="dayStart${index}" type="time" data-day-start="${index}" value="${escapeHtml(day.startTime)}" class="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100">
          </div>
          <div>
            <label class="mb-1 block text-[10px] font-bold uppercase tracking-wide text-slate-400" for="dayEnd${index}">End</label>
            <input id="dayEnd${index}" type="time" data-day-end="${index}" value="${escapeHtml(day.endTime)}" class="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100">
          </div>
          ${durationHtml}
        </div>`;
    })
    .join('');

  section.classList.remove('hidden');
  section.innerHTML = `
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div>
        <p class="text-xs font-extrabold uppercase tracking-[0.16em] text-slate-500">Daily Schedule &amp; Billing</p>
        <p class="mt-0.5 text-[11px] text-slate-500">Set the start and end time for every reservation day. Changing Start Time or End Time above applies to all days; edit individual days below to customize.${billingHint}</p>
      </div>
      <span class="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-600">${rows.length} ${rows.length === 1 ? 'day' : 'days'}</span>
    </div>
    <div class="mt-3 space-y-2">${rowsHtml}</div>
    ${
      gapDates.length
        ? `<p class="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-900">No schedule on <span class="font-bold">${escapeHtml(formatConsecutiveDateRanges(gapDates))}</span> — these days are excluded from this booking (for example, kept open for a special event).</p>`
        : ''
    }
  `;
}

function renderGymnasiumFeeSection() {
  const container = document.getElementById('gymnasiumFeeSection');
  if (!container) return;

  syncDaySchedulesFromInputs();

  const facility = document.getElementById('newResFacility')?.value || '';
  const isGym = isGymnasiumFacility(facility);
  const canApplyFee = isSuperAdmin();

  if (!isGym) {
    container.classList.add('hidden');
    container.innerHTML = '';
    return;
  }

  const packageFree = isFreeChecked();
  const days = getSelectedReservationDays();
  const startTime = document.getElementById('newResStart')?.value || '';
  const endTime = document.getElementById('newResEnd')?.value || '';
  const daySchedules = getActiveDaySchedules();
  const breakdown = computeGymnasiumFeeBreakdown(reservationState.gymConfig, {
    days,
    waivePackage: packageFree,
    startTime,
    endTime,
    daySchedules: daySchedules.length ? daySchedules : undefined,
  });
  const cfg = breakdown.config;

  if (!canApplyFee) {
    container.classList.remove('hidden');
    container.innerHTML = `
      <div class="flex items-center justify-between gap-3">
        <div>
          <p class="text-xs font-bold uppercase tracking-[0.16em] text-slate-500">Gymnasium Rental Fee</p>
          <p class="mt-0.5 text-xs text-slate-500">${packageFree ? 'Gym rental package is FREE. Permits, add-ons, and operator fees still apply.' : 'Only Super Admin can configure or modify Gymnasium fees.'}</p>
        </div>
        <span class="text-sm font-extrabold text-slate-800">${escapeHtml(formatPeso(breakdown.totalFee))}</span>
      </div>
    `;
    updateDailyFeeLabels(breakdown);
    return;
  }

  container.classList.remove('hidden');

  const packagesHtml = GYMNASIUM_PACKAGES.map((pkg) => {
    const selected = cfg.packageId === pkg.id;
    const activeRate = cfg.residency === 'non_resident' ? pkg.nonResidentRate : pkg.residentRate;
    return `
      <label class="flex cursor-pointer items-start gap-2.5 rounded-xl border px-3 py-2.5 transition ${
        selected
          ? 'border-blue-500 bg-blue-50/70 ring-2 ring-blue-100'
          : 'border-slate-200 bg-white hover:border-slate-300'
      }">
        <input
          type="radio"
          name="gymPackage"
          value="${pkg.id}"
          ${selected ? 'checked' : ''}
          class="gym-pkg-radio mt-0.5 h-4 w-4 text-blue-600 focus:ring-blue-500"
        >
        <div class="min-w-0 flex-1">
          <div class="flex items-center justify-between gap-2">
            <span class="text-xs font-extrabold text-slate-900">${escapeHtml(pkg.name)}</span>
            <span class="text-xs font-bold ${packageFree ? 'text-emerald-700' : 'text-blue-700'}">${packageFree ? 'FREE' : escapeHtml(formatPeso(activeRate))}</span>
          </div>
          <p class="mt-0.5 text-[11px] leading-snug text-slate-500">${escapeHtml(pkg.inclusions)}</p>
          <p class="mt-1 text-[10px] font-semibold text-slate-400">
            Whole Day — Resident: ${escapeHtml(formatPeso(pkg.residentRate))} · Non-Resident: ${escapeHtml(formatPeso(pkg.nonResidentRate))}
          </p>
        </div>
      </label>
    `;
  }).join('');

  const standardFeesHtml = GYMNASIUM_STANDARD_FEES.map((fee) => {
    const checked = cfg.standardFees.includes(fee.id);
    const amountLabel = fee.perDay ? `${formatPeso(fee.amount)}/day` : formatPeso(fee.amount);
    return `
      <label class="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs">
        <span class="flex items-center gap-2 font-semibold text-slate-700">
          <input
            type="checkbox"
            data-gym-standard="${fee.id}"
            ${checked ? 'checked' : ''}
            class="gym-standard-cb h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
          >
          <span>${escapeHtml(fee.label)}${fee.perDay ? ' <span class="font-medium text-slate-500">(paid every day)</span>' : ''}</span>
        </span>
        <span class="font-bold text-slate-800">${escapeHtml(amountLabel)}</span>
      </label>
    `;
  }).join('');

  const addonsHtml = GYMNASIUM_ADDONS.map((addon) => {
    const checked = cfg.addons.includes(addon.id);
    return `
      <label class="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs">
        <span class="flex items-center gap-2 font-semibold text-slate-700">
          <input
            type="checkbox"
            data-gym-addon="${addon.id}"
            ${checked ? 'checked' : ''}
            class="gym-addon-cb h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
          >
          <span>${escapeHtml(addon.label)}</span>
        </span>
        <span class="font-bold text-slate-800">${escapeHtml(formatPeso(addon.amount))}</span>
      </label>
    `;
  }).join('');

  const canCustomizePackagePerDay =
    breakdown.days > 1 &&
    Array.isArray(breakdown.daySchedules) &&
    breakdown.daySchedules.length > 1;
  const customPackageEnabled = Boolean(cfg.customPackagePerDay);
  const customPackagesHtml = customPackageEnabled
    ? breakdown.daySchedules
        .map((day, index) => {
          const dayPackage =
            GYMNASIUM_PACKAGES.find((pkg) => pkg.id === day.packageId) ||
            GYMNASIUM_PACKAGES.find((pkg) => pkg.id === cfg.packageId) ||
            GYMNASIUM_PACKAGES[0];
          const selectedPackageId = dayPackage?.id || '';
          const dayFeeLabel = packageFree ? 'FREE' : formatPeso(day.amount);
          const packageOptionsHtml = GYMNASIUM_PACKAGES.map(
            (pkg) =>
              `<option value="${escapeHtml(pkg.id)}" ${pkg.id === selectedPackageId ? 'selected' : ''}>${escapeHtml(pkg.name)}</option>`
          ).join('');
          return `
            <div class="flex flex-col gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div class="min-w-0">
                <p class="text-[10px] font-bold uppercase tracking-wide text-slate-400">Day ${index + 1}</p>
                <p class="mt-0.5 text-xs font-extrabold text-slate-800">${escapeHtml(formatScheduleDate(day.date))}</p>
                <p class="mt-0.5 text-[11px] font-medium text-slate-500">${escapeHtml(formatTime12(day.startTime))}–${escapeHtml(formatTime12(day.endTime))} · ${escapeHtml(day.durationLabel)} · <span class="font-bold ${packageFree ? 'text-emerald-700' : 'text-blue-700'}">${escapeHtml(dayFeeLabel)}</span></p>
              </div>
              <div class="w-full sm:w-auto sm:min-w-[190px]">
                <label class="mb-1 block text-[10px] font-bold uppercase tracking-wide text-slate-400" for="gymDayPackage${index}">Package</label>
                <select id="gymDayPackage${index}" data-gym-day-package="${escapeHtml(day.date)}" class="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100">
                  ${packageOptionsHtml}
                </select>
                <p class="mt-1 text-[10px] font-medium leading-snug text-slate-500">${escapeHtml(dayPackage?.inclusions || '')}</p>
              </div>
            </div>
          `;
        })
        .join('')
    : '';
  const customToggleHtml = `
    <label class="flex items-start gap-2.5 rounded-xl border px-3 py-2.5 transition ${
      canCustomizePackagePerDay
        ? 'cursor-pointer border-slate-200 bg-white hover:border-blue-300'
        : 'cursor-not-allowed border-slate-200 bg-slate-50 opacity-70'
    }">
      <input
        type="checkbox"
        data-gym-custom-package
        ${customPackageEnabled ? 'checked' : ''}
        ${canCustomizePackagePerDay ? '' : 'disabled'}
        class="gym-custom-package-cb mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 disabled:cursor-not-allowed"
      >
      <span class="min-w-0">
        <span class="block text-xs font-bold text-slate-700">Customized multi-day reservation (different package per day)</span>
        <span class="mt-0.5 block text-[10px] font-medium text-slate-500">${
          canCustomizePackagePerDay
            ? 'Enable this to assign a separate rental package to each scheduled day.'
            : 'Available when the reservation covers at least 2 days.'
        }</span>
      </span>
    </label>
  `;

  const operatorsDisabled = !breakdown.operatorsEligible;
  const nightOvertimeDisabled = !breakdown.nightOvertimeEligible;
  const nightOperatorsDisabled = operatorsDisabled || nightOvertimeDisabled;
  const nightDaysLabel = `${breakdown.nightDays} of ${breakdown.days} ${breakdown.days === 1 ? 'day' : 'days'}`;
  const operatorHelpHtml = nightOvertimeDisabled
    ? operatorsDisabled
      ? '<p class="mt-2 text-[11px] font-medium text-amber-700">Check Weekend or Holiday to assign day shifts. Night Overtime and Night operator shifts are available only when a scheduled day includes 6:00 PM–11:59 PM.</p>'
      : '<p class="mt-2 text-[11px] font-medium text-slate-500">Night Overtime and Night operator shifts are available only when a scheduled day includes 6:00 PM–11:59 PM.</p>'
    : operatorsDisabled
      ? '<p class="mt-2 text-[11px] font-medium text-amber-700">Check Weekend, Holiday, or Night Overtime above to assign operator shifts.</p>'
      : `<p class="mt-2 text-[11px] font-medium text-slate-500">Night Overtime applies to ${nightDaysLabel} (6:00 PM–11:59 PM). Night operator rates are charged per qualifying day.</p>`;
  const personnelRowsHtml = GYMNASIUM_PERSONNEL.map((person) => {
    const op = cfg.operators[person.id] || {};
    return `
      <tr class="border-t border-slate-200/80">
        <td class="py-2 pr-3 text-xs font-semibold text-slate-700">${escapeHtml(person.label)}</td>
        <td class="py-2 px-2 text-center">
          <label class="inline-flex items-center gap-1.5 text-xs ${operatorsDisabled ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer'}">
            <input
              type="checkbox"
              data-gym-op="${person.id}"
              data-shift="day"
              ${op.day ? 'checked' : ''}
              ${operatorsDisabled ? 'disabled' : ''}
              class="gym-op-cb h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            >
            <span class="font-semibold text-slate-600">${escapeHtml(formatPeso(person.dayRate))}</span>
          </label>
        </td>
        <td class="py-2 pl-2 text-center">
          <label class="inline-flex items-center gap-1.5 text-xs ${nightOperatorsDisabled ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer'}">
            <input
              type="checkbox"
              data-gym-op="${person.id}"
              data-shift="night"
              ${op.night && !nightOperatorsDisabled ? 'checked' : ''}
              ${nightOperatorsDisabled ? 'disabled' : ''}
              class="gym-op-cb h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            >
            <span class="font-semibold text-slate-600">${escapeHtml(formatPeso(person.nightRate))}</span>
          </label>
        </td>
      </tr>
    `;
  }).join('');

  container.innerHTML = `
    <div class="space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
        <div>
          <p class="text-xs font-extrabold uppercase tracking-[0.16em] text-blue-700">Gymnasium Rental Fee Schedule</p>
          <p class="text-[11px] text-slate-500">Set each day's billing option in Daily Schedule, then select residency, rental package, permits, add-ons, and operator shifts.</p>
        </div>
        <div class="rounded-xl bg-blue-600 px-3 py-1.5 text-right text-white shadow-sm">
          <p class="text-[10px] font-semibold uppercase tracking-wider text-blue-100">${packageFree ? 'Total Due (Package Free)' : 'Total Fee'}</p>
          <p class="text-sm font-extrabold">${escapeHtml(formatPeso(breakdown.totalFee))}</p>
        </div>
      </div>

      ${packageFree ? '<div class="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">Gym rental package is FREE for this event. Mayor’s Permit, Police Certification, garbage deposit, add-ons, and operator fees still apply and will be collected in Payment Collection.</div>' : ''}

      <!-- Residency -->
      <div>
        <p class="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-500">Residency Classification</p>
        <div class="grid grid-cols-2 gap-2">
          <label class="flex cursor-pointer items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold transition ${
            cfg.residency === 'resident'
              ? 'border-blue-500 bg-blue-50 text-blue-700 ring-2 ring-blue-100'
              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
          }">
            <input type="radio" name="gymResidency" value="resident" ${cfg.residency === 'resident' ? 'checked' : ''} class="gym-residency-radio h-3.5 w-3.5 text-blue-600">
            <span>Resident</span>
          </label>
          <label class="flex cursor-pointer items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold transition ${
            cfg.residency === 'non_resident'
              ? 'border-blue-500 bg-blue-50 text-blue-700 ring-2 ring-blue-100'
              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
          }">
            <input type="radio" name="gymResidency" value="non_resident" ${cfg.residency === 'non_resident' ? 'checked' : ''} class="gym-residency-radio h-3.5 w-3.5 text-blue-600">
            <span>Non Resident</span>
          </label>
        </div>
      </div>

      <!-- Packages -->
      <div>
        <p class="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-500">4. Gym Rental Package <span class="font-semibold normal-case tracking-normal text-slate-400">(Whole Day rate for 8 hrs)</span></p>
        <div class="space-y-2">
          ${customToggleHtml}
          ${
            customPackageEnabled
              ? `<div>
                  <p class="mb-1.5 text-[11px] font-semibold text-slate-500">Choose each day's package. That day's package rate and fee update automatically.</p>
                  <div class="space-y-2">${customPackagesHtml}</div>
                </div>`
              : `<div class="grid grid-cols-1 gap-2 sm:grid-cols-2">${packagesHtml}</div>`
          }
        </div>
      </div>

      <!-- Duration & Billing note -->
      <p class="text-[10px] font-medium text-slate-500">Duration &amp; Billing Options are set per day in the Daily Schedule section. Whole Day and By Hour rates are managed in System Settings under Daily Schedule &amp; Billing.</p>

      <!-- Standard Fees -->
      <div>
        <p class="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-500">1–3. Permits &amp; Deposit</p>
        <div class="grid gap-1.5">${standardFeesHtml}</div>
      </div>

      <!-- Add-on Rental Fee -->
      <div>
        <p class="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-500">Add-on Rental Fee</p>
        <div class="grid gap-1.5">${addonsHtml}</div>
      </div>

      <!-- Caretaker / Operators Fee -->
      <div class="rounded-xl border border-slate-200 bg-white p-3">
        <div class="mb-2">
          <p class="text-[11px] font-bold uppercase tracking-wide text-slate-700">5. Caretaker / Operators Fee</p>
          <p class="text-[11px] text-slate-500">Day shifts apply during weekends, holidays, or Night Overtime. Night shifts are paid per scheduled day that includes 6:00 PM–11:59 PM.</p>
        </div>

        <div class="mb-3 flex flex-wrap gap-3 rounded-lg bg-slate-50 px-3 py-2 text-xs">
          <label class="inline-flex cursor-pointer items-center gap-1.5 font-semibold text-slate-700">
            <input type="checkbox" data-gym-context="isWeekend" ${cfg.isWeekend ? 'checked' : ''} class="gym-context-cb h-3.5 w-3.5 rounded border-slate-300 text-blue-600">
            <span>Weekend</span>
          </label>
          <label class="inline-flex cursor-pointer items-center gap-1.5 font-semibold text-slate-700">
            <input type="checkbox" data-gym-context="isHoliday" ${cfg.isHoliday ? 'checked' : ''} class="gym-context-cb h-3.5 w-3.5 rounded border-slate-300 text-blue-600">
            <span>Holiday</span>
          </label>
          <label class="inline-flex items-center gap-1.5 font-semibold ${nightOvertimeDisabled ? 'cursor-not-allowed text-slate-400' : 'cursor-pointer text-slate-700'}" title="${nightOvertimeDisabled ? 'Available only when a scheduled day includes 6:00 PM–11:59 PM.' : 'Auto-flagged when a scheduled day includes 6:00 PM–11:59 PM.'}">
            <input type="checkbox" data-gym-context="isNightOvertime" ${!nightOvertimeDisabled && cfg.isNightOvertime ? 'checked' : ''} ${nightOvertimeDisabled ? 'disabled' : ''} class="gym-context-cb h-3.5 w-3.5 rounded border-slate-300 text-blue-600 disabled:cursor-not-allowed">
            <span>Night Overtime</span>
          </label>
        </div>

        <table class="w-full text-left">
          <thead>
            <tr class="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              <th class="pb-1.5">Personnel / Operator</th>
              <th class="pb-1.5 text-center">Day</th>
              <th class="pb-1.5 text-center">Night</th>
            </tr>
          </thead>
          <tbody>${personnelRowsHtml}</tbody>
        </table>

        ${operatorHelpHtml}
      </div>

      <!-- Summary Breakdown -->
      <div class="rounded-xl border border-blue-200 bg-white p-3 text-xs">
        <p class="mb-2 text-[11px] font-bold uppercase tracking-wide text-slate-500">Fee Breakdown</p>
        <div class="space-y-1">
          ${breakdown.lineItems
            .map(
              (item) => `
                <div class="flex items-center justify-between gap-3 text-slate-600">
                  <span>${escapeHtml(item.label)}</span>
                  <span class="font-semibold text-slate-800">${escapeHtml(formatPeso(item.amount))}</span>
                </div>
              `
            )
            .join('')}
        </div>
        <div class="mt-2.5 flex items-center justify-between border-t border-slate-200 pt-2 text-sm font-extrabold text-blue-700">
          <span>Total Gymnasium Fee</span>
          <span>${escapeHtml(formatPeso(breakdown.totalFee))}</span>
        </div>
      </div>
    </div>
  `;
  updateDailyFeeLabels(breakdown);
}

function syncScheduleContextFromInputs() {
  const days = getActiveDaySchedules();
  let isWeekend = false;
  let isNightOvertime = false;

  if (days.length) {
    days.forEach((day) => {
      const detected = detectScheduleContext(day.date, day.startTime, day.endTime);
      if (detected.isWeekend) isWeekend = true;
      if (detected.isNightOvertime) isNightOvertime = true;
    });
  } else {
    const dateStr = document.getElementById('newResDate')?.value || '';
    const startTime = document.getElementById('newResStart')?.value || '';
    const endTime = document.getElementById('newResEnd')?.value || '';
    const detected = detectScheduleContext(dateStr, startTime, endTime);
    isWeekend = detected.isWeekend;
    isNightOvertime = detected.isNightOvertime;
  }

  if (!reservationState.manualContextOverrides.weekend) {
    reservationState.gymConfig.isWeekend = isWeekend;
  }
  if (!isNightOvertime) {
    reservationState.gymConfig.isNightOvertime = false;
    reservationState.manualContextOverrides.night = false;
    Object.values(reservationState.gymConfig.operators || {}).forEach((selection) => {
      if (selection && typeof selection === 'object') selection.night = false;
    });
  } else if (!reservationState.manualContextOverrides.night) {
    reservationState.gymConfig.isNightOvertime = true;
  }
}

function bindGymnasiumSectionEvents() {
  const container = document.getElementById('gymnasiumFeeSection');
  if (!container || container.dataset.bound) return;
  container.dataset.bound = 'true';

  container.addEventListener('change', (e) => {
    const target = e.target;

    if (target.classList.contains('gym-custom-package-cb')) {
      const canCustomize = getSelectedReservationDays() > 1;
      reservationState.gymConfig.customPackagePerDay =
        Boolean(target.checked) && canCustomize;
      syncDaySchedulesFromInputs();
      renderGymnasiumFeeSection();
      return;
    }

    if (target.matches('[data-gym-day-package]')) {
      const date = target.dataset.gymDayPackage || '';
      const packageId = normalizeDayPackageId(target.value);
      const day = reservationState.daySchedules.find((entry) => entry.date === date);
      if (day && packageId) {
        day.packageId = packageId;
        renderGymnasiumFeeSection();
      }
      return;
    }

    if (target.classList.contains('gym-residency-radio')) {
      reservationState.gymConfig.residency = target.value;
      renderGymnasiumFeeSection();
      return;
    }

    if (target.classList.contains('gym-pkg-radio')) {
      reservationState.gymConfig.packageId = target.value;
      renderGymnasiumFeeSection();
      return;
    }

    if (target.classList.contains('gym-standard-cb')) {
      const id = target.dataset.gymStandard;
      const set = new Set(reservationState.gymConfig.standardFees);
      if (target.checked) set.add(id);
      else set.delete(id);
      reservationState.gymConfig.standardFees = Array.from(set);
      renderGymnasiumFeeSection();
      return;
    }

    if (target.classList.contains('gym-addon-cb')) {
      const id = target.dataset.gymAddon;
      const set = new Set(reservationState.gymConfig.addons);
      if (target.checked) set.add(id);
      else set.delete(id);
      reservationState.gymConfig.addons = Array.from(set);
      renderGymnasiumFeeSection();
      return;
    }

    if (target.classList.contains('gym-context-cb')) {
      const key = target.dataset.gymContext;
      if (key === 'isNightOvertime' && target.disabled) return;
      reservationState.gymConfig[key] = target.checked;
      if (key === 'isWeekend') reservationState.manualContextOverrides.weekend = true;
      if (key === 'isNightOvertime') reservationState.manualContextOverrides.night = true;
      renderGymnasiumFeeSection();
      return;
    }

    if (target.classList.contains('gym-op-cb')) {
      const opId = target.dataset.gymOp;
      const shift = target.dataset.shift;
      if (!reservationState.gymConfig.operators[opId]) {
        reservationState.gymConfig.operators[opId] = {};
      }
      reservationState.gymConfig.operators[opId][shift] = target.checked;
      renderGymnasiumFeeSection();
    }
  });
}

function bindDailyScheduleEvents() {
  const section = document.getElementById('dailyScheduleSection');
  if (!section || section.dataset.bound) return;
  section.dataset.bound = 'true';

  const handleTimeChange = (target) => {
    const rawIndex = target.dataset.dayStart ?? target.dataset.dayEnd;
    const index = Number(rawIndex);
    if (!Number.isInteger(index)) return;
    const day = reservationState.daySchedules[index];
    if (!day) return;

    if (target.dataset.dayStart !== undefined) {
      day.startTime = normalizeScheduleTime(target.value);
    } else if (target.dataset.dayEnd !== undefined) {
      day.endTime = normalizeScheduleTime(target.value);
    }

    syncScheduleContextFromInputs();
    renderGymnasiumFeeSection();
    renderAvailabilityStatus();
  };

  section.addEventListener('input', (e) => {
    const target = e.target;
    if (target.matches('[data-day-start], [data-day-end]')) {
      handleTimeChange(target);
    }
  });

  section.addEventListener('change', (e) => {
    const target = e.target;

    if (target.matches('[data-day-duration]')) {
      const index = Number(target.dataset.dayDuration);
      const day = reservationState.daySchedules[index];
      if (day && isDurationMode(target.value)) {
        day.durationMode = target.value;
        reservationState.gymConfig.durationMode = target.value;
        syncScheduleContextFromInputs();
        renderGymnasiumFeeSection();
      }
      return;
    }

    if (target.matches('[data-day-start], [data-day-end]')) {
      handleTimeChange(target);
    }
  });
}

function renderAvailabilityStatus() {
  const box = document.getElementById('reservationAvailabilityBox');
  const saveBtn = document.getElementById('saveReservationBtn');
  if (!box) return;

  syncDaySchedulesFromInputs();

  const facility = document.getElementById('newResFacility')?.value;
  const { startDate: dateOfUse, endDate: endDateOfUse } = getSelectedDateRange();
  const dateError = dateOfUse ? validateBookingDates(dateOfUse, endDateOfUse) : '';

  if (!facility || !dateOfUse) {
    box.classList.add('hidden');
    box.innerHTML = '';
    if (saveBtn) saveBtn.disabled = false;
    return;
  }

  const days = getActiveDaySchedules();
  const bookings = reservationState.dateBookings || [];
  const dateLabel = formatScheduleRangeLabel(dateOfUse, endDateOfUse);

  let hasMissingDayTime = false;
  const invalidDayDates = [];
  const conflicts = [];
  const bookingWindowsShown = [];
  const seenShown = new Set();

  days.forEach((day) => {
    const startSec = toSeconds(day.startTime);
    const endSec = toSeconds(day.endTime);

    if (startSec === null || endSec === null) {
      hasMissingDayTime = true;
      return;
    }
    if (startSec >= endSec) {
      invalidDayDates.push(day.date);
      return;
    }

    bookings.forEach((booking) => {
      const window = getDayWindowForDate(booking, day.date);
      if (!window || !window.startTime || !window.endTime) return;
      const bStart = toSeconds(window.startTime);
      const bEnd = toSeconds(window.endTime);
      if (bStart === null || bEnd === null) return;

      const entry = {
        date: day.date,
        startTime: window.startTime,
        endTime: window.endTime,
        status: booking.status,
        booking,
      };
      const key = `${booking.res_id}|${day.date}`;
      if (!seenShown.has(key)) {
        seenShown.add(key);
        bookingWindowsShown.push(entry);
      }
      if (startSec < bEnd && bStart < endSec) {
        conflicts.push({ day, booking, window, entry });
      }
    });
  });

  const hasConflict = conflicts.length > 0;
  const isSpecial = isSpecialChecked();
  const conflictBookings = [];
  const seenConflictIds = new Set();
  conflicts.forEach(({ booking }) => {
    const key = String(booking.res_id);
    if (!seenConflictIds.has(key)) {
      seenConflictIds.add(key);
      conflictBookings.push(booking);
    }
  });
  const movableConflicts = conflictBookings;
  box.classList.remove('hidden');

  if (hasMissingDayTime) {
    box.className =
      'sm:col-span-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900';
    box.innerHTML =
      '<p class="font-semibold">Set a start and end time for every reservation day above to check availability.</p>';
  } else if (isSpecial && movableConflicts.length > 0) {
    const movableCount = movableConflicts.length;
    const itemsHtml = movableConflicts
      .map((booking) => {
        const range = formatBookingScheduleRange(booking, { short: true });
        const tags = [];
        if (isReservationFree(booking)) tags.push('Free Gym Rental');
        if (isSpecialReservation(booking)) tags.push('Special Event');
        const tagHtml = tags.length
          ? `<span class="rounded-md bg-violet-50 px-1.5 py-0.5 text-[10px] font-bold text-violet-700 ring-1 ring-inset ring-violet-200">${escapeHtml(tags.join(' · '))}</span>`
          : '';
        return `<span class="inline-flex items-center gap-1.5 rounded-lg bg-white px-2.5 py-1 text-[11px] font-semibold text-violet-800 ring-1 ring-inset ring-violet-200"><span>${escapeHtml(booking.res_fullname || 'Reservation')}</span>${tagHtml}<span class="opacity-75">${escapeHtml(range)}</span></span>`;
      })
      .join('');
    box.className =
      'sm:col-span-2 rounded-xl border border-violet-200 bg-violet-50 p-3 text-xs text-violet-900';
    box.innerHTML = `
      <p class="font-bold">Special event priority: ${movableCount} overlapping reservation${movableCount === 1 ? '' : 's'} will be moved after this event.</p>
      <p class="mt-1 text-[11px] font-medium">Days before ${escapeHtml(formatTableDate(dateOfUse))} stay booked. Remaining scheduled days move after this event ends on ${escapeHtml(formatTableDate(endDateOfUse))} to the next available dates — including Free Gym Rental and other special-event bookings.</p>
      <div class="mt-2 flex flex-wrap gap-1.5">${itemsHtml}</div>
    `;
  } else if (bookings.length === 0) {
    box.className =
      'sm:col-span-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800';
    box.innerHTML = `<p class="font-semibold">No existing bookings for ${escapeHtml(facility)} on ${escapeHtml(dateLabel)}.</p>`;
  } else if (hasConflict) {
    const itemsHtml = conflicts
      .map(
        ({ entry }) => `
          <span class="inline-flex items-center gap-1.5 rounded-lg bg-rose-100 px-2.5 py-1 text-[11px] font-semibold text-rose-800 ring-1 ring-inset ring-rose-300">
            <span>${escapeHtml(formatShortScheduleDate(entry.date))} · ${escapeHtml(formatTime12(entry.startTime))} – ${escapeHtml(formatTime12(entry.endTime))}</span>
            <span class="opacity-75">(${escapeHtml(entry.status)})</span>
          </span>
        `
      )
      .join('');
    box.className =
      'sm:col-span-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800';
    box.innerHTML = `
      <p class="font-bold">Selected time overlaps with an existing booking:</p>
      <div class="mt-2 flex flex-wrap gap-1.5">${itemsHtml}</div>
    `;
  } else {
    const itemsHtml = bookingWindowsShown
      .map(
        (entry) => `
          <span class="inline-flex items-center gap-1.5 rounded-lg bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 ring-1 ring-inset ring-slate-200">
            <span>${escapeHtml(formatShortScheduleDate(entry.date))} · ${escapeHtml(formatTime12(entry.startTime))} – ${escapeHtml(formatTime12(entry.endTime))}</span>
            <span class="opacity-75">(${escapeHtml(entry.status)})</span>
          </span>
        `
      )
      .join('');
    box.className =
      'sm:col-span-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900';
    box.innerHTML = `
      <p class="font-bold">Existing bookings on ${escapeHtml(dateLabel)}:</p>
      <div class="mt-2 flex flex-wrap gap-1.5">${itemsHtml}</div>
    `;
  }

  const hasInvalidDayRange = invalidDayDates.length > 0;

  if (dateError) {
    setModalError(dateError);
  } else if (hasInvalidDayRange) {
    const label = invalidDayDates.map((date) => formatScheduleDate(date)).join(', ');
    setModalError(`End time must be later than start time on ${label}.`);
  } else if (hasConflict && !isSpecial) {
    const first = conflicts[0];
    setModalError(
      `Time slot unavailable: conflicts with an existing ${String(first.booking.status || '').toLowerCase()} reservation (${formatTime12(first.window.startTime)} – ${formatTime12(first.window.endTime)}) on ${formatScheduleDate(first.day.date)}.`
    );
  } else {
    setModalError('');
  }

  if (saveBtn) {
    const blocked =
      hasInvalidDayRange ||
      hasMissingDayTime ||
      Boolean(dateError) ||
      (hasConflict && !isSpecial);
    saveBtn.disabled = blocked;
    saveBtn.classList.toggle('opacity-50', blocked);
    saveBtn.classList.toggle('cursor-not-allowed', blocked);
  }
}

async function refreshAvailabilityForModal() {
  const facility = document.getElementById('newResFacility')?.value;
  const dateOfUse = document.getElementById('newResDate')?.value;
  const endDateOfUse = document.getElementById('newResEndDate')?.value || dateOfUse;

  if (!facility || !dateOfUse) {
    reservationState.dateBookings = [];
    renderAvailabilityStatus();
    return;
  }

  try {
    const params = new URLSearchParams({
      facility,
      date: dateOfUse,
      endDate: endDateOfUse,
    });
    if (window.editingReservationId) {
      params.set('excludeId', String(window.editingReservationId));
    }

    const res = await fetch(`${API_BASE}/api/reservations/availability?${params.toString()}`);
    const data = await res.json();
    reservationState.dateBookings = Array.isArray(data) ? data : [];
  } catch (err) {
    console.error('Availability check failed:', err);
    reservationState.dateBookings = [];
  }

  renderAvailabilityStatus();
}

function formatTableDate(value) {
  const key = normalizeScheduleDate(value);
  if (!key) return '—';
  const [year, month, day] = key.split('-').map(Number);
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date(year, month - 1, day));
}

function isMultiDayReservation(reservation) {
  const startDate = normalizeScheduleDate(reservation?.date_of_use);
  if (!startDate) return false;
  const endDate = normalizeScheduleDate(reservation?.end_date_of_use) || startDate;
  const days = getReservationScheduleDays(reservation);
  return endDate !== startDate || days.length > 1;
}

function getReservationDateCell(reservation) {
  const startDate = normalizeScheduleDate(reservation?.date_of_use);
  if (!startDate) return '<span class="text-slate-400">—</span>';

  if (!isMultiDayReservation(reservation)) {
    return `<span class="whitespace-nowrap">${escapeHtml(formatTableDate(startDate))}</span>`;
  }

  const days = getReservationScheduleDays(reservation);
  const segments = groupConsecutiveDates(days.map((day) => day.date));
  if (segments.length > 1) {
    // Split schedule (e.g. Jan 1 kept, Jan 5-8 moved after a special event).
    return segments
      .map(({ start, end }) => {
        const label =
          start === end
            ? formatTableDate(start)
            : `${formatTableDate(start)} → ${formatTableDate(end)}`;
        return `<span class="block whitespace-nowrap">${escapeHtml(label)}</span>`;
      })
      .join('');
  }

  const endDate = normalizeScheduleDate(reservation?.end_date_of_use) || startDate;
  const lastDate = endDate || days[days.length - 1]?.date || startDate;
  return `<span class="whitespace-nowrap">${escapeHtml(formatTableDate(startDate))} → ${escapeHtml(formatTableDate(lastDate))}</span>`;
}

function getReservationTimeCell(reservation) {
  if (!isMultiDayReservation(reservation)) {
    const startTime = normalizeScheduleTime(reservation?.start_time);
    const endTime = normalizeScheduleTime(reservation?.end_time);
    return `<span class="whitespace-nowrap">${escapeHtml(formatTime12(startTime))} – ${escapeHtml(formatTime12(endTime))}</span>`;
  }

  const days = getReservationScheduleDays(reservation);
  const dayCount = days.length || 1;
  const dayRows = days
    .map(
      (day) => `
        <li class="text-xs leading-snug">
          <span class="block font-semibold text-slate-500">${escapeHtml(formatScheduleDate(day.date))}</span>
          <span class="block font-bold text-slate-800">${escapeHtml(formatTime12(day.startTime))} – ${escapeHtml(formatTime12(day.endTime))}</span>
        </li>`
    )
    .join('');

  return `
    <details class="reservation-days">
      <summary class="reservation-days-toggle inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap font-semibold text-slate-700" title="Show the daily time schedule">
        <span>Daily schedule</span>
        <span class="inline-flex items-center rounded-full bg-blue-50 px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-blue-600">${escapeHtml(String(dayCount))} days</span>
        <svg class="reservation-days-chevron h-4 w-4 shrink-0 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m6 9 6 6 6-6"></path></svg>
      </summary>
      <div class="mt-2.5 rounded-xl border border-slate-200 bg-slate-50 p-2.5">
        <ul class="space-y-2">${dayRows}</ul>
      </div>
    </details>
  `;
}

export async function renderReservationsTable() {
  const tbody = document.getElementById('reservationsTableBody');
  if (!tbody) return;

  let reservations = [];

  try {
    reservations = await fetchReservations();
    if (!Array.isArray(reservations)) {
      reservations = [];
    }
  } catch (err) {
    console.error(err);
    tbody.innerHTML = `
      <tr>
        <td colspan="7" class="px-6 py-10 text-center text-sm text-rose-600">
          Unable to load reservations. Please check if the backend server is running.
        </td>
      </tr>
    `;
    return;
  }

  const filtered = reservations.filter((reservation) => {
    const matchesSearch = [
      reservation.res_id,
      reservation.res_fullname,
      reservation.contact,
      reservation.res_facility,
      reservation.purpose,
      reservation.control_number,
      reservation.status,
      isReservationFree(reservation) ? 'free package free rental free' : '',
      reservation.free_category,
      reservation.free_reason,
      isSpecialReservation(reservation) ? 'special important priority event' : '',
      reservation.special_event_name,
    ]
      .join(' ')
      .toLowerCase()
      .includes(reservationState.search.toLowerCase());

    const matchesStatus =
      reservationState.status === 'all' ||
      String(reservation.status || '').toLowerCase().trim() ===
        reservationState.status.toLowerCase().trim();

    return matchesSearch && matchesStatus;
  });

  if (filtered.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="7" class="px-6 py-12 text-center text-sm text-slate-500">
          No reservations match your current search or filter.
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = filtered
    .map((reservation) => {
      return `
      <tr class="table-row">
        <td class="px-3.5 py-3.5 align-top text-sm font-semibold text-slate-800 whitespace-nowrap">
          <span class="block">${escapeHtml(reservation.res_fullname || '—')}</span>
          ${isSpecialReservation(reservation) ? `<span class="mt-1 inline-flex max-w-[120px] items-center gap-1 rounded-full bg-violet-50 px-2 py-0.5 text-[10px] font-bold text-violet-700 ring-1 ring-inset ring-violet-200" title="${escapeHtml(reservation.special_event_name || 'Special event')}"><span aria-hidden="true">★</span><span class="min-w-0 truncate">${escapeHtml(reservation.special_event_name || 'Special Event')}</span></span>` : ''}
        </td>
        <td class="px-3.5 py-3.5 align-top text-sm font-medium text-slate-700 whitespace-nowrap">${escapeHtml(reservation.res_facility || '—')}</td>
        <td class="px-3.5 py-3.5 align-top text-sm text-slate-600 max-w-[160px] truncate" title="${escapeHtml(reservation.purpose || '')}">${escapeHtml(reservation.purpose || '—')}</td>
        <td class="px-3.5 py-3.5 align-top text-sm text-slate-700">${getReservationDateCell(reservation)}</td>
        <td class="px-3.5 py-3.5 align-top text-sm text-slate-600">${getReservationTimeCell(reservation)}</td>
        <td class="px-3.5 py-3.5 align-top whitespace-nowrap">
          <span class="${getStatusClass(reservation.status)}">
            ${escapeHtml(reservation.status || '')}
          </span>
        </td>
        <td class="px-3.5 py-3.5 align-top whitespace-nowrap">
          <div class="flex items-center gap-1.5">
            <button
              class="edit-btn inline-flex items-center rounded-lg bg-blue-50 px-2 py-1.5 text-xs font-semibold text-blue-700 ring-1 ring-inset ring-blue-200 hover:bg-blue-100 transition"
              data-id="${reservation.res_id}">
              Edit
            </button>
            ${String(reservation.status || '').trim().toLowerCase() === 'confirmed' ? `
            <button
              type="button"
              class="receipt-btn inline-flex items-center rounded-lg bg-emerald-50 px-2 py-1.5 text-xs font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200 hover:bg-emerald-100 transition"
              data-id="${reservation.res_id}">
              Receipt
            </button>` : ''}
            <button
              type="button"
              class="archive-btn inline-flex items-center rounded-lg bg-amber-50 px-2 py-1.5 text-xs font-semibold text-amber-700 ring-1 ring-inset ring-amber-200 hover:bg-amber-100 transition"
              data-id="${reservation.res_id}">
              Archive
            </button>
          </div>
        </td>
      </tr>
    `;
    })
    .join('');

  tbody.querySelectorAll('.receipt-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const reservation = filtered.find((r) => String(r.res_id) === String(btn.dataset.id));
      if (reservation && window.LguReceipt) {
        window.LguReceipt.openForReservation(reservation);
      }
    });
  });

  tbody.querySelectorAll('.archive-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.id;
      if (!confirm('Archive this reservation? It will be stored in the Archive section and will not be deleted automatically. You can restore it or delete it permanently from Archive.')) return;

      try {
        const response = await fetch(`${API_BASE}/api/reservations/${id}/archive`, {
          method: 'PUT',
        });
        const result = await response.json();

        if (result.success) {
          showToast('Reservation archived.', 'success');
          renderReservationsTable();
        } else {
          showToast(result.message || 'Failed to archive reservation.', 'error');
        }
      } catch (err) {
        console.error(err);
        showToast('Server error while archiving reservation.', 'error');
      }
    });
  });
}

function resetReservationForm() {
  window.editingReservationId = null;
  reservationState.dateBookings = [];
  reservationState.daySchedules = [];
  reservationState.scheduleGapDates = [];
  reservationState.gymConfig = createDefaultGymFeeConfig();
  reservationState.manualContextOverrides = { weekend: false, night: false };
  reservationState.editingWasFree = false;
  reservationState.editingHadSavedGym = false;
  setModalError('');

  const title = document.getElementById('reservationModalTitle');
  if (title) title.textContent = 'Add New Reservation';

  ['newResName', 'newResContact', 'newResFacility', 'newResPurpose', 'newResDate', 'newResEndDate', 'newResStart', 'newResEnd', 'newResControlNumber', 'newResFreeReason', 'newResSpecialName']
    .forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.value = '';
    });

  const freeCheckbox = document.getElementById('newResIsFree');
  if (freeCheckbox) freeCheckbox.checked = false;

  const specialCheckbox = document.getElementById('newResIsSpecial');
  if (specialCheckbox) specialCheckbox.checked = false;
  syncSpecialEventUi();

  const freeCategoryEl = document.getElementById('newResFreeCategory');
  if (freeCategoryEl) freeCategoryEl.value = freeCategoryEl.options[0]?.value || 'Government Event';

  const statusEl = document.getElementById('newResStatus');
  if (statusEl) {
    statusEl.querySelector('option[value="confirmed"]')?.remove();
    statusEl.value = 'pending';
  }

  setContactError(false);
  bindDateInputGuards();

  renderDailyScheduleSection();
  renderAvailabilityStatus();
  syncFreeUseUi();
}

async function saveReservation() {
  const facility = document.getElementById('newResFacility').value;
  const { startDate, endDate } = getSelectedDateRange();
  const isGym = isGymnasiumFacility(facility);
  const isFree = isFreeChecked() && isGym;
  const freeCategory = isFree ? (document.getElementById('newResFreeCategory')?.value || '').trim() : null;
  const freeReason = isFree ? (document.getElementById('newResFreeReason')?.value || '').trim() : null;
  const isSpecial = isSpecialChecked();
  const specialEventName = isSpecial
    ? (document.getElementById('newResSpecialName')?.value || '').trim()
    : '';
  const selectedStatus = document.getElementById('newResStatus').value;

  syncDaySchedulesFromInputs();
  const daySchedules = getActiveDaySchedules();
  const firstDay = daySchedules[0];
  const lastDay = daySchedules[daySchedules.length - 1];
  const derivedStartTime =
    firstDay?.startTime || normalizeScheduleTime(document.getElementById('newResStart')?.value);
  const derivedEndTime =
    lastDay?.endTime || normalizeScheduleTime(document.getElementById('newResEnd')?.value);

  const reservation = {
    res_fullname: document.getElementById('newResName').value.trim(),
    contact: document.getElementById('newResContact').value.trim().replace(/\D/g, ''),
    res_facility: facility,
    purpose: document.getElementById('newResPurpose').value.trim(),
    date_of_use: startDate,
    end_date_of_use: endDate,
    start_time: derivedStartTime,
    end_time: derivedEndTime,
    status: selectedStatus,
    control_number: document.getElementById('newResControlNumber').value.trim(),
    is_free: isFree ? 1 : 0,
    free_category: isFree ? freeCategory : null,
    free_reason: isFree ? (freeReason || null) : null,
    is_special_event: isSpecial ? 1 : 0,
    special_event_name: isSpecial ? (specialEventName || null) : null,
  };

  if (daySchedules.length) {
    reservation.day_schedules = buildDaySchedulesPayload(daySchedules);
  }

  if (isGym) {
    const days = daySchedules.length || countReservationDays(startDate, endDate);
    const breakdown = computeGymnasiumFeeBreakdown(reservationState.gymConfig, {
      days,
      waivePackage: isFree,
      startTime: derivedStartTime,
      endTime: derivedEndTime,
      daySchedules: daySchedules.length ? daySchedules : undefined,
    });

    if (isSuperAdmin()) {
      reservation.gym_fee_details = buildGymFeeDetailsPayload(breakdown);
      reservation.total_fee = breakdown.totalFee;
    } else if (isFree) {
      if (reservationState.editingHadSavedGym) {
        reservation.gym_fee_details = buildGymFeeDetailsPayload(breakdown);
      }
      reservation.total_fee = breakdown.totalFee;
    } else if (reservationState.editingWasFree && reservationState.editingHadSavedGym) {
      reservation.gym_fee_details = buildGymFeeDetailsPayload(breakdown);
      reservation.total_fee = breakdown.totalFee;
    }
  } else {
    reservation.gym_fee_details = null;
    reservation.total_fee = 0;
  }

  bindDateInputGuards();

  if (!reservation.res_fullname || !reservation.res_facility || !reservation.date_of_use || !reservation.start_time || !reservation.end_time) {
    const msg = 'Please fill in Fullname, Facility, Date of Use, Start Time, and End Time.';
    setModalError(msg);
    showToast(msg, 'error');
    return;
  }

  if (!validateContact(reservation.contact)) {
    const msg = 'Contact number must be exactly 11 digits and start with 09 (numbers only, no letters or special characters).';
    setContactError(true);
    setModalError(msg);
    showToast(msg, 'error');
    document.getElementById('newResContact')?.focus();
    return;
  }
  setContactError(false);

  if (!reservation.purpose) {
    const msg = 'Purpose is required. Please describe the purpose of the reservation.';
    setModalError(msg);
    showToast(msg, 'error');
    document.getElementById('newResPurpose')?.focus();
    return;
  }

  if (isSpecial && !specialEventName) {
    const msg = 'Please enter the name of the special/important event.';
    setModalError(msg);
    showToast(msg, 'error');
    document.getElementById('newResSpecialName')?.focus();
    return;
  }

  if (reservation.is_free) {
    if (!freeCategory) {
      const msg = 'Please select a free rental category.';
      setModalError(msg);
      showToast(msg, 'error');
      document.getElementById('newResFreeCategory')?.focus();
      return;
    }

    if (freeCategory.toLowerCase() === 'other' && !freeReason) {
      const msg = 'Please provide details for the free rental category "Other".';
      setModalError(msg);
      showToast(msg, 'error');
      document.getElementById('newResFreeReason')?.focus();
      return;
    }
  }

  const dateError = validateBookingDates(reservation.date_of_use, reservation.end_date_of_use);
  if (dateError) {
    setModalError(dateError);
    showToast(dateError, 'error');
    return;
  }

  if (!daySchedules.length) {
    const msg = 'Please select a reservation date and set the schedule for each day.';
    setModalError(msg);
    showToast(msg, 'error');
    return;
  }

  const incompleteDay = daySchedules.find((day) => !day.startTime || !day.endTime);
  if (incompleteDay) {
    const msg = `Please set both start and end time for ${formatScheduleDate(incompleteDay.date)}.`;
    setModalError(msg);
    showToast(msg, 'error');
    renderAvailabilityStatus();
    return;
  }

  const invalidDay = daySchedules.find(
    (day) => toSeconds(day.startTime) >= toSeconds(day.endTime)
  );
  if (invalidDay) {
    const msg = `End time must be later than start time on ${formatScheduleDate(invalidDay.date)}.`;
    setModalError(msg);
    showToast(msg, 'error');
    renderAvailabilityStatus();
    return;
  }

  let response;

  if (window.editingReservationId) {
    response = await fetch(
      `${API_BASE}/api/reservations/${window.editingReservationId}`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(reservation),
      }
    );
  } else {
    response = await fetch(`${API_BASE}/api/reservations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(reservation),
    });
  }

  const result = await response.json();

  if (result.success) {
    const addonSelectionKey = getAddonSelectionKey(
      result.control_number || document.getElementById('newResControlNumber')?.value || window.editingReservationId
    );
    saveAddonSelection(addonSelectionKey, collectSelectedAddonIds('reservationAddonsList'));

    const rescheduled = Array.isArray(result.rescheduled) ? result.rescheduled : [];
    if (rescheduled.length) {
      const movedSummary = rescheduled
        .slice(0, 3)
        .map((entry) => {
          const who = entry.res_fullname || 'Reservation';
          const keptDays = Array.isArray(entry.kept_days) ? entry.kept_days : [];
          if (keptDays.length && entry.moved_from_start && entry.moved_to_start) {
            const keptLabel = formatConsecutiveDateRanges(keptDays, { short: true });
            const movedFrom = `${formatShortScheduleDate(entry.moved_from_start)} – ${formatShortScheduleDate(entry.moved_from_end)}`;
            const movedTo = `${formatShortScheduleDate(entry.moved_to_start)} – ${formatShortScheduleDate(entry.moved_to_end)}`;
            return `${who}: kept ${keptLabel}; moved ${movedFrom} → ${movedTo}`;
          }
          const from = `${formatShortScheduleDate(entry.previous_start)} – ${formatShortScheduleDate(entry.previous_end)}`;
          const to = `${formatShortScheduleDate(entry.new_start)} – ${formatShortScheduleDate(entry.new_end)}`;
          return `${who}: ${from} → ${to}`;
        })
        .join('; ');
      const extra = rescheduled.length > 3 ? `; +${rescheduled.length - 3} more` : '';
      showToast(
        `Special event saved. Moved ${rescheduled.length} conflicting booking${rescheduled.length === 1 ? '' : 's'} — ${movedSummary}${extra}`,
        'success',
        8000
      );
    } else {
      showToast('Reservation saved successfully.', 'success');
    }

    const modal = document.getElementById('addReservationModal');
    modal.classList.add('hidden');
    modal.classList.remove('flex');
    resetReservationForm();

    renderReservationsTable();
  } else {
    setModalError(result.message || 'Unable to save reservation.');
    showToast(result.message || 'Unable to save reservation.', 'error');
    await refreshAvailabilityForModal();
  }
}

async function editReservation(id) {
  const res = await fetch(`${API_BASE}/api/reservations`);
  const reservations = await res.json();

  const reservation = reservations.find((r) => r.res_id == id);
  if (!reservation) return;

  window.editingReservationId = id;
  setModalError('');

  const title = document.getElementById('reservationModalTitle');
  if (title) title.textContent = 'Edit Reservation';

  document.getElementById('newResName').value = reservation.res_fullname ?? '';
  document.getElementById('newResContact').value = reservation.contact ?? '';
  document.getElementById('newResFacility').value = reservation.res_facility ?? '';
  document.getElementById('newResPurpose').value = reservation.purpose ?? '';
  document.getElementById('newResDate').value = reservation.date_of_use ?? '';
  const endDateEl = document.getElementById('newResEndDate');
  if (endDateEl) {
    endDateEl.value = reservation.end_date_of_use ?? reservation.date_of_use ?? '';
    if (endDateEl.value === (reservation.date_of_use ?? '')) endDateEl.value = '';
  }
  bindDateInputGuards();
  document.getElementById('newResStart').value = normalizeScheduleTime(reservation.start_time);
  document.getElementById('newResEnd').value = normalizeScheduleTime(reservation.end_time);

  const savedGym = parseGymFeeDetails(reservation.gym_fee_details);
  if (savedGym) {
    const { rateSnapshot: _storedRateSnapshot, ...savedGymConfig } = savedGym;
    reservationState.gymConfig = {
      ...createDefaultGymFeeConfig(),
      ...savedGymConfig,
    };
    reservationState.manualContextOverrides = { weekend: true, night: true };
  } else {
    reservationState.gymConfig = createDefaultGymFeeConfig();
    reservationState.manualContextOverrides = { weekend: false, night: false };
  }

  const savedDaySchedules = getReservationDaySchedules(reservation);
  const defaultMode = isDurationMode(reservationState.gymConfig.durationMode)
    ? reservationState.gymConfig.durationMode
    : 'whole_day';
  const editStartDate = normalizeScheduleDate(reservation.date_of_use);
  const editEndDate = normalizeScheduleDate(reservation.end_date_of_use) || editStartDate;
  // Preserve skipped days for split schedules (e.g. after a special event moved
  // the remaining days) so editing does not refill the occupied gap.
  reservationState.scheduleGapDates = computeScheduleGapDates(
    editStartDate,
    editEndDate,
    savedDaySchedules
  );
  reservationState.daySchedules = savedDaySchedules.map((day) => {
    const packageId = normalizeDayPackageId(day.packageId);
    return {
      date: day.date,
      startTime: day.startTime,
      endTime: day.endTime,
      durationMode: isDurationMode(day.durationMode) ? day.durationMode : defaultMode,
      ...(packageId ? { packageId } : {}),
    };
  });
  syncDaySchedulesFromInputs();
  syncScheduleContextFromInputs();
  renderDailyScheduleSection();

  reservationState.editingWasFree = isReservationFree(reservation);
  reservationState.editingHadSavedGym = Boolean(savedGym);

  const freeCheckbox = document.getElementById('newResIsFree');
  if (freeCheckbox) freeCheckbox.checked = reservationState.editingWasFree;

  const freeCategoryEl = document.getElementById('newResFreeCategory');
  if (freeCategoryEl) {
    const existingCategory = reservation.free_category || '';
    if (existingCategory && !Array.from(freeCategoryEl.options).some((o) => o.value === existingCategory)) {
      const categoryOption = document.createElement('option');
      categoryOption.value = existingCategory;
      categoryOption.textContent = existingCategory;
      freeCategoryEl.appendChild(categoryOption);
    }
    freeCategoryEl.value = existingCategory || 'Government Event';
  }

  const freeReasonEl = document.getElementById('newResFreeReason');
  if (freeReasonEl) freeReasonEl.value = reservation.free_reason ?? '';

  const specialCheckbox = document.getElementById('newResIsSpecial');
  if (specialCheckbox) specialCheckbox.checked = isSpecialReservation(reservation);
  const specialNameEl = document.getElementById('newResSpecialName');
  if (specialNameEl) specialNameEl.value = reservation.special_event_name ?? '';

  syncFreeUseUi();
  syncSpecialEventUi();

  const editStatusEl = document.getElementById('newResStatus');
  if (editStatusEl && reservation.status && !Array.from(editStatusEl.options).some((o) => o.value === reservation.status)) {
    const statusOption = document.createElement('option');
    statusOption.value = reservation.status;
    statusOption.textContent = reservation.status;
    editStatusEl.appendChild(statusOption);
  }
  if (editStatusEl) {
    editStatusEl.value = reservation.status ?? 'pending';
  }
  document.getElementById('newResControlNumber').value = reservation.control_number ?? '';

  const addonSelectionKey = getAddonSelectionKey(reservation.control_number || reservation.res_id);
  await loadReservationAddons(loadAddonSelection(addonSelectionKey));
  await refreshAvailabilityForModal();
  renderGymnasiumFeeSection();

  const modal = document.getElementById('addReservationModal');
  modal.classList.remove('hidden');
  modal.classList.add('flex');
}

async function loadFacilitiesDropdown() {
  const select = document.getElementById('newResFacility');
  if (!select) return;

  const res = await fetch(`${API_BASE}/api/facilities`);
  const facilities = await res.json();

  select.innerHTML =
    '<option value="">Select Facility</option>' +
    facilities.map((f) => `<option value="${escapeHtml(f.fac_name)}">${escapeHtml(f.fac_name)}</option>`).join('');
}

async function loadReservationAddons(selectedIds = []) {
  const container = document.getElementById('reservationAddonsList');
  if (!container) return;

  try {
    const addons = await fetchAddonCatalog({ activeOnly: true });
    container.innerHTML = buildAddonChecklistHtml(addons, selectedIds);
  } catch (error) {
    console.error('Failed to load add-ons:', error);
    container.innerHTML = '<p class="text-sm text-slate-500">Unable to load add-ons.</p>';
  }
}

export function initReservationsPage() {
  if (!document.getElementById('reservationsTableBody')) return;

  const params = new URLSearchParams(window.location.search);
  const initialStatus = params.get('status');
  const statusFilter = document.getElementById('reservationStatusFilter');
  if (initialStatus && statusFilter) {
    reservationState.status = initialStatus;
    statusFilter.value = initialStatus;
  }

  bindGymnasiumSectionEvents();
  bindDailyScheduleEvents();
  renderReservationsTable();
  loadFacilitiesDropdown();

  const saveBtn = document.getElementById('saveReservationBtn');
  const addBtn = document.getElementById('addReservationBtn');
  const modal = document.getElementById('addReservationModal');
  const closeBtn = document.getElementById('closeReservationModalBtn');
  const cancelBtn = document.getElementById('cancelReservationBtn');
  const searchInput = document.getElementById('reservationSearch');

  const facilityInput = document.getElementById('newResFacility');
  const dateInput = document.getElementById('newResDate');
  const endDateInput = document.getElementById('newResEndDate');
  const startInput = document.getElementById('newResStart');
  const endInput = document.getElementById('newResEnd');
  const freeCheckbox = document.getElementById('newResIsFree');
  const freeCategoryInput = document.getElementById('newResFreeCategory');

  bindDateInputGuards();

  const specialCheckbox = document.getElementById('newResIsSpecial');
  const specialNameInput = document.getElementById('newResSpecialName');

  freeCheckbox?.addEventListener('change', () => syncFreeUseUi());
  freeCategoryInput?.addEventListener('change', updateFreeReasonRequirement);
  syncFreeUseUi();

  specialCheckbox?.addEventListener('change', () => {
    syncSpecialEventUi();
    if (specialCheckbox.checked) specialNameInput?.focus();
    renderAvailabilityStatus();
  });
  specialNameInput?.addEventListener('input', () => {
    if (specialNameInput.value.trim()) setModalError('');
  });
  syncSpecialEventUi();

  facilityInput?.addEventListener('change', () => {
    syncDaySchedulesFromInputs();
    renderDailyScheduleSection();
    syncScheduleContextFromInputs();
    syncFreeUseUi();
    refreshAvailabilityForModal();
  });

  dateInput?.addEventListener('change', () => {
    bindDateInputGuards();
    syncDaySchedulesFromInputs();
    renderDailyScheduleSection();
    syncScheduleContextFromInputs();
    renderGymnasiumFeeSection();
    refreshAvailabilityForModal();
  });

  endDateInput?.addEventListener('change', () => {
    bindDateInputGuards();
    syncDaySchedulesFromInputs();
    renderDailyScheduleSection();
    syncScheduleContextFromInputs();
    renderGymnasiumFeeSection();
    refreshAvailabilityForModal();
  });

  startInput?.addEventListener('input', () => {
    syncDaySchedulesFromInputs({ resetTimes: true });
    renderDailyScheduleSection();
    syncScheduleContextFromInputs();
    renderGymnasiumFeeSection();
    renderAvailabilityStatus();
  });

  endInput?.addEventListener('input', () => {
    syncDaySchedulesFromInputs({ resetTimes: true });
    renderDailyScheduleSection();
    syncScheduleContextFromInputs();
    renderGymnasiumFeeSection();
    renderAvailabilityStatus();
  });

  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      reservationState.search = e.target.value;
      renderReservationsTable();
    });
  }

  if (statusFilter) {
    statusFilter.addEventListener('change', (e) => {
      reservationState.status = e.target.value;
      renderReservationsTable();
    });
  }

  if (saveBtn) {
    saveBtn.addEventListener('click', saveReservation);
  }

  if (addBtn && modal) {
    addBtn.addEventListener('click', () => {
      resetReservationForm();
      modal.classList.remove('hidden');
      modal.classList.add('flex');
    });
  }

  const closeReservationModal = () => {
    modal?.classList.add('hidden');
    modal?.classList.remove('flex');
    resetReservationForm();
  };

  closeBtn?.addEventListener('click', closeReservationModal);
  cancelBtn?.addEventListener('click', closeReservationModal);
  modal?.addEventListener('click', (e) => {
    if (e.target === modal) closeReservationModal();
  });
}

document.addEventListener('click', (e) => {
  // Only handle Edit buttons that belong to the Reservations table; this
  // module is imported on every dashboard page (e.g. Users has its own Edit).
  if (!document.getElementById('reservationsTableBody')) return;
  const editBtn = e.target.closest('.edit-btn');
  if (editBtn) {
    editReservation(editBtn.dataset.id);
  }
});
