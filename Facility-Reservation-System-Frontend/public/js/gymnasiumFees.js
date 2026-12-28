export const GYMNASIUM_DEFAULT_CATALOG = {
  packages: [
    {
      id: 'pkg_1_1',
      name: 'Package 1.1',
      inclusions: 'Venue Only',
      residentRate: 1000,
      nonResidentRate: 1500,
      halfDayResidentRate: 500,
      halfDayNonResidentRate: 750,
      hourlyResidentRate: 125,
      hourlyNonResidentRate: 187.5,
    },
    {
      id: 'pkg_1_2',
      name: 'Package 1.2',
      inclusions: 'Venue, Industrial Fan',
      residentRate: 2000,
      nonResidentRate: 2500,
      halfDayResidentRate: 1000,
      halfDayNonResidentRate: 1250,
      hourlyResidentRate: 250,
      hourlyNonResidentRate: 312.5,
    },
    {
      id: 'pkg_1_3',
      name: 'Package 1.3',
      inclusions: 'Venue, Industrial Fan, Ordinary Lights',
      residentRate: 3000,
      nonResidentRate: 3500,
      halfDayResidentRate: 1500,
      halfDayNonResidentRate: 1750,
      hourlyResidentRate: 375,
      hourlyNonResidentRate: 437.5,
    },
    {
      id: 'pkg_2',
      name: 'Package 2',
      inclusions: 'Venue, Chairs, Bleachers, Lighting System, Built-in Sound System',
      residentRate: 4000,
      nonResidentRate: 5000,
      halfDayResidentRate: 2000,
      halfDayNonResidentRate: 2500,
      hourlyResidentRate: 500,
      hourlyNonResidentRate: 625,
    },
    {
      id: 'pkg_3',
      name: 'Package 3',
      inclusions: 'Package 2 FREE, Industrial Fan',
      residentRate: 5000,
      nonResidentRate: 6000,
      halfDayResidentRate: 2500,
      halfDayNonResidentRate: 3000,
      hourlyResidentRate: 625,
      hourlyNonResidentRate: 750,
    },
    {
      id: 'pkg_4',
      name: 'Package 4',
      inclusions: 'Package 3 FREE, Built-in Stage LED Wall Screen',
      residentRate: 15000,
      nonResidentRate: 17000,
      halfDayResidentRate: 7500,
      halfDayNonResidentRate: 8500,
      hourlyResidentRate: 1875,
      hourlyNonResidentRate: 2125,
    },
  ],
  standardFees: [
    { id: 'mayors_permit', label: "Mayor's Permit", amount: 200, perDay: true },
    { id: 'police_cert', label: 'Police Certification', amount: 100 },
    { id: 'garbage_deposit', label: 'Garbage Fee (Deposit)', amount: 1000 },
  ],
  addons: [
    {
      id: 'scoreboard_timer',
      label: 'Digital Shoot, Clock, Score Board and Timer',
      amount: 200,
    },
  ],
  personnel: [
    { id: 'caretaker', label: 'Caretaker', dayRate: 500, nightRate: 500 },
    { id: 'led_wall', label: 'LED Wall', dayRate: 500, nightRate: 500 },
    { id: 'stage_lighting', label: 'Stage Lighting System', dayRate: 500, nightRate: 500 },
    { id: 'sound_system', label: 'Sound System', dayRate: 500, nightRate: 500 },
    { id: 'utility', label: 'Utility', dayRate: 500, nightRate: 500 },
  ],
};

function cloneCatalog(catalog) {
  return JSON.parse(JSON.stringify(catalog));
}

// Live catalog: mutated in place by applyGymFeeCatalog() so every module that
// imports these arrays sees updates made on the Settings page.
export const GYMNASIUM_STANDARD_FEES = cloneCatalog(GYMNASIUM_DEFAULT_CATALOG.standardFees);
export const GYMNASIUM_PACKAGES = cloneCatalog(GYMNASIUM_DEFAULT_CATALOG.packages);
export const GYMNASIUM_ADDONS = cloneCatalog(GYMNASIUM_DEFAULT_CATALOG.addons);
export const GYMNASIUM_PERSONNEL = cloneCatalog(GYMNASIUM_DEFAULT_CATALOG.personnel);

function toMoney(value, fallback) {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0) return fallback;
  return Math.round(amount * 100) / 100;
}

function toText(value, fallback, maxLength) {
  const text = String(value ?? '').trim();
  return text ? text.slice(0, maxLength) : fallback;
}

function findCatalogItem(list, id) {
  return Array.isArray(list)
    ? list.find((item) => item && String(item.id) === id)
    : null;
}

export function normalizeGymFeeCatalog(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const defaults = GYMNASIUM_DEFAULT_CATALOG;

  return {
    packages: defaults.packages.map((def) => {
      const item = findCatalogItem(source.packages, def.id) || {};
      const residentRate = toMoney(item.residentRate, def.residentRate);
      const nonResidentRate = toMoney(item.nonResidentRate, def.nonResidentRate);
      return {
        id: def.id,
        name: toText(item.name, def.name, 120),
        inclusions: toText(item.inclusions, def.inclusions, 500),
        residentRate,
        nonResidentRate,
        halfDayResidentRate: toMoney(item.halfDayResidentRate, roundMoney(residentRate / 2)),
        halfDayNonResidentRate: toMoney(item.halfDayNonResidentRate, roundMoney(nonResidentRate / 2)),
        hourlyResidentRate: toMoney(item.hourlyResidentRate, roundMoney(residentRate / 8)),
        hourlyNonResidentRate: toMoney(item.hourlyNonResidentRate, roundMoney(nonResidentRate / 8)),
      };
    }),
    standardFees: defaults.standardFees.map((def) => {
      const item = findCatalogItem(source.standardFees, def.id) || {};
      return {
        id: def.id,
        label: toText(item.label, def.label, 150),
        amount: toMoney(item.amount, def.amount),
        perDay: Boolean(def.perDay),
      };
    }),
    addons: defaults.addons.map((def) => {
      const item = findCatalogItem(source.addons, def.id) || {};
      return {
        id: def.id,
        label: toText(item.label, def.label, 200),
        amount: toMoney(item.amount, def.amount),
      };
    }),
    personnel: defaults.personnel.map((def) => {
      const item = findCatalogItem(source.personnel, def.id) || {};
      return {
        id: def.id,
        label: toText(item.label, def.label, 120),
        dayRate: toMoney(item.dayRate, def.dayRate),
        nightRate: toMoney(item.nightRate, def.nightRate),
      };
    }),
  };
}

function replaceItems(target, items) {
  target.splice(0, target.length, ...items.map((item) => ({ ...item })));
}

export function applyGymFeeCatalog(raw) {
  const catalog = normalizeGymFeeCatalog(raw);
  replaceItems(GYMNASIUM_PACKAGES, catalog.packages);
  replaceItems(GYMNASIUM_STANDARD_FEES, catalog.standardFees);
  replaceItems(GYMNASIUM_ADDONS, catalog.addons);
  replaceItems(GYMNASIUM_PERSONNEL, catalog.personnel);
  return catalog;
}

export function getGymFeeCatalog() {
  return cloneCatalog({
    packages: GYMNASIUM_PACKAGES,
    standardFees: GYMNASIUM_STANDARD_FEES,
    addons: GYMNASIUM_ADDONS,
    personnel: GYMNASIUM_PERSONNEL,
  });
}

export function getDefaultGymFeeCatalog() {
  return normalizeGymFeeCatalog(GYMNASIUM_DEFAULT_CATALOG);
}

let catalogLoaded = false;
let catalogPromise = null;
let catalogUpdatedAt = null;

function settingsApiBase() {
  if (typeof window === 'undefined') return '';
  return window.API_BASE || window.location.origin;
}

export function getGymFeeSettingsUpdatedAt() {
  return catalogUpdatedAt;
}

export async function loadGymFeeCatalog({ force = false } = {}) {
  if (catalogLoaded && !force) return getGymFeeCatalog();
  if (catalogPromise && !force) return catalogPromise;

  catalogPromise = (async () => {
    try {
      const response = await fetch(`${settingsApiBase()}/api/settings/gym-fees`, {
        headers: { Accept: 'application/json' },
      });
      if (response.ok) {
        const data = await response.json();
        applyGymFeeCatalog(data?.catalog || data);
        catalogUpdatedAt = data?.updatedAt || null;
      }
    } catch (err) {
      console.warn('Unable to load price settings; using default prices.', err);
    } finally {
      catalogLoaded = true;
      catalogPromise = null;
    }
    return getGymFeeCatalog();
  })();

  return catalogPromise;
}

export async function saveGymFeeCatalog(catalog) {
  const role = typeof localStorage !== 'undefined' ? String(localStorage.getItem('role') || '') : '';
  const response = await fetch(`${settingsApiBase()}/api/settings/gym-fees`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      'X-User-Role': role,
    },
    body: JSON.stringify({ catalog }),
  });
  const data = await response.json().catch(() => ({}));

  if (!response.ok || !data.success) {
    throw new Error(data.message || `Unable to save price settings (${response.status}).`);
  }

  const saved = applyGymFeeCatalog(data.catalog || catalog);
  catalogLoaded = true;
  catalogUpdatedAt = new Date().toISOString();
  return saved;
}

export function isGymnasiumFacility(facilityName) {
  return /gymnasium/i.test(String(facilityName || ''));
}

export function formatPeso(amount) {
  return new Intl.NumberFormat('en-PH', {
    style: 'currency',
    currency: 'PHP',
    minimumFractionDigits: 2,
  }).format(Number(amount) || 0);
}

export function detectScheduleContext(dateStr, startTime, endTime) {
  let isWeekend = false;
  if (dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    const [y, m, d] = dateStr.split('-').map(Number);
    const day = new Date(y, m - 1, d).getDay();
    isWeekend = day === 0 || day === 6;
  }

  const parseMinutes = (t) => {
    if (!t) return null;
    const match = String(t).trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
    if (!match) return null;
    const hours = Number(match[1]);
    const minutes = Number(match[2]);
    if (!Number.isFinite(hours) || !Number.isFinite(minutes) || hours > 23 || minutes > 59) {
      return null;
    }
    return hours * 60 + minutes;
  };

  const startMinutes = parseMinutes(startTime);
  const endMinutes = parseMinutes(endTime);
  const nightStartMinutes = 18 * 60;
  const isNightOvertime =
    startMinutes !== null &&
    endMinutes !== null &&
    endMinutes > startMinutes &&
    endMinutes > nightStartMinutes;

  return { isWeekend, isNightOvertime };
}

function scheduleHasNightOvertime(startTime, endTime) {
  return detectScheduleContext('', startTime, endTime).isNightOvertime;
}

export function createDefaultGymFeeConfig() {
  return {
    residency: 'resident',
    packageId: 'pkg_1_1',
    durationMode: 'whole_day',
    customPackagePerDay: false,
    standardFees: ['mayors_permit', 'police_cert', 'garbage_deposit'],
    addons: [],
    isWeekend: false,
    isHoliday: false,
    isNightOvertime: false,
    nightOvertimePerDay: true,
    operators: {},
  };
}

const DURATION_MODES = ['whole_day', 'half_day', 'by_hour'];

function parseTimeToSeconds(value) {
  const parts = String(value ?? '').trim().split(':').map(Number);
  if (parts.length < 2 || parts.some((part) => !Number.isFinite(part))) return null;
  return parts[0] * 3600 + parts[1] * 60 + (parts[2] || 0);
}

export function calculateBillableHours(startTime, endTime) {
  const start = parseTimeToSeconds(startTime);
  const end = parseTimeToSeconds(endTime);
  if (start === null || end === null) return 1;
  let diff = end - start;
  if (diff <= 0) diff += 24 * 3600;
  const hours = Math.ceil(diff / 3600);
  return Math.min(Math.max(hours, 1), 8);
}

function resolveBillableHours(options, safe) {
  const startTime = options.startTime ?? safe.startTime ?? safe.start_time;
  const endTime = options.endTime ?? safe.endTime ?? safe.end_time;
  if (startTime && endTime) return calculateBillableHours(startTime, endTime);
  const saved = Number(safe.billableHours);
  if (Number.isFinite(saved) && saved > 0) return Math.min(Math.max(Math.round(saved), 1), 8);
  return 1;
}

function durationLabelFor(mode, hours) {
  if (mode === 'half_day') return 'Half Day (4 hrs)';
  if (mode === 'by_hour') {
    return Number.isFinite(hours) && hours > 0
      ? `By Hour (${hours} ${hours === 1 ? 'hour' : 'hours'})`
      : 'By Hour (per day)';
  }
  if (mode === 'mixed') return 'Per-Day Schedule';
  return 'Whole Day (8 hrs)';
}

export function parseGymFeeDetails(raw) {
  if (!raw) return null;
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function countReservationDays(startDate, endDate) {
  const parseDate = (value) => {
    const match = String(value || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!match) return null;
    const time = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    return Number.isFinite(time) ? time : null;
  };

  const start = parseDate(startDate);
  if (start === null) return 1;

  const end = parseDate(endDate) ?? start;
  if (end < start) return 1;

  return Math.floor((end - start) / 86400000) + 1;
}

export function buildGymFeeDetailsPayload(breakdown) {
  if (!breakdown) return null;
  return {
    ...breakdown.config,
    days: breakdown.days,
    packageName: breakdown.packageName || breakdown.package.name,
    residencyLabel: breakdown.residencyLabel,
    packageAmount: breakdown.packageAmount,
    waivedPackageAmount: breakdown.waivedPackageAmount || 0,
    packageWaived: Boolean(breakdown.packageWaived),
    standardTotal: breakdown.standardTotal,
    addonTotal: breakdown.addonTotal,
    nightDays: breakdown.nightDays ?? 0,
    operatorsTotal: breakdown.operatorsTotal,
    durationMode: breakdown.durationMode,
    durationLabel: breakdown.durationLabel,
    billableHours: breakdown.billableHours ?? null,
    daySchedules: Array.isArray(breakdown.daySchedules) ? breakdown.daySchedules : null,
    lineItems: breakdown.lineItems,
    rateSnapshot: breakdown.rateSnapshot,
    totalFee: breakdown.totalFee,
  };
}

function resolveGymFeeCatalog(options, safe) {
  if (options.catalog && typeof options.catalog === 'object') {
    return normalizeGymFeeCatalog(options.catalog);
  }
  if (safe.rateSnapshot && typeof safe.rateSnapshot === 'object') {
    return normalizeGymFeeCatalog(safe.rateSnapshot);
  }
  return normalizeGymFeeCatalog({
    packages: GYMNASIUM_PACKAGES,
    standardFees: GYMNASIUM_STANDARD_FEES,
    addons: GYMNASIUM_ADDONS,
    personnel: GYMNASIUM_PERSONNEL,
  });
}

function roundMoney(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

function shortScheduleDateLabel(value) {
  const match = String(value ?? '').trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return '';
  const months = [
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
  const monthLabel = months[Number(match[2]) - 1] || '';
  return `${monthLabel} ${Number(match[3])}`.trim();
}

export function computeGymnasiumFeeBreakdown(config, options = {}) {
  const configHasNightPerDayFlag = Boolean(
    config &&
      typeof config === 'object' &&
      Object.prototype.hasOwnProperty.call(config, 'nightOvertimePerDay')
  );
  const perDayNightBilling = configHasNightPerDayFlag ? Boolean(config.nightOvertimePerDay) : false;
  const safe = {
    ...createDefaultGymFeeConfig(),
    ...(config || {}),
    standardFees: Array.isArray(config?.standardFees)
      ? config.standardFees
      : createDefaultGymFeeConfig().standardFees,
    addons: Array.isArray(config?.addons) ? config.addons : [],
    operators: config?.operators && typeof config.operators === 'object' ? config.operators : {},
    nightOvertimePerDay: perDayNightBilling,
  };

  const catalog = resolveGymFeeCatalog(options, safe);
  const residency = safe.residency === 'non_resident' ? 'non_resident' : 'resident';
  const pkg = catalog.packages.find((p) => p.id === safe.packageId) || catalog.packages[0];
  const isNonResident = residency === 'non_resident';
  const packageWaived = Boolean(
    options.waivePackage ?? safe.packageWaived ?? safe.isFreePackage ?? safe.is_free
  );
  const fallbackMode = DURATION_MODES.includes(safe.durationMode) ? safe.durationMode : 'whole_day';
  const residencyLabel = isNonResident ? 'Non Resident' : 'Resident';

  const ratesForPackage = (targetPkg) => ({
    packageRate: isNonResident ? targetPkg.nonResidentRate : targetPkg.residentRate,
    halfDayRate: isNonResident ? targetPkg.halfDayNonResidentRate : targetPkg.halfDayResidentRate,
    hourlyRate: isNonResident ? targetPkg.hourlyNonResidentRate : targetPkg.hourlyResidentRate,
  });
  const masterRates = ratesForPackage(pkg);

  // Whole Day uses the package rate for the day, and By Hour is the package's
  // hourly rate times the billed hours. Half Day is kept only for legacy
  // reservations saved before the option was removed from the reservation form.
  const dailyBaseFor = (rates, mode, hours) => {
    if (mode === 'half_day') return roundMoney(rates.halfDayRate);
    if (mode === 'by_hour') return roundMoney(rates.hourlyRate * hours);
    return roundMoney(rates.packageRate);
  };

  const rawScheduleDays = Array.isArray(options.daySchedules)
    ? options.daySchedules.filter((entry) => entry && typeof entry === 'object')
    : [];
  const hasDaySchedules = rawScheduleDays.length > 0;
  const customPackagePerDay =
    Boolean(safe.customPackagePerDay) && hasDaySchedules && rawScheduleDays.length > 1;
  safe.customPackagePerDay = customPackagePerDay;

  let days;
  if (hasDaySchedules) {
    days = rawScheduleDays.length;
  } else {
    const providedDays = Number(options.days);
    if (Number.isFinite(providedDays) && providedDays > 0) {
      days = Math.floor(providedDays);
    } else {
      const startDate = options.dateOfUse ?? safe.dateOfUse ?? safe.date_of_use;
      const endDate = options.endDateOfUse ?? safe.endDateOfUse ?? safe.end_date_of_use;
      if (startDate) {
        days = countReservationDays(startDate, endDate);
      } else {
        const configDays = Number(safe.days);
        days = Number.isFinite(configDays) && configDays > 0 ? Math.floor(configDays) : 1;
      }
    }
  }

  let scheduleDays = null;
  let durationMode = fallbackMode;
  let durationLabel;
  let billableHours = null;
  let dailyBaseAmount = null;
  let originalPackageAmount = 0;
  let packageLineItems = [];

  if (hasDaySchedules) {
    scheduleDays = rawScheduleDays.map((entry) => {
      const mode = DURATION_MODES.includes(entry.durationMode)
        ? entry.durationMode
        : fallbackMode;
      const startTime = String(entry.startTime ?? entry.start_time ?? '').trim();
      const endTime = String(entry.endTime ?? entry.end_time ?? '').trim();
      const hours =
        mode === 'by_hour'
          ? startTime && endTime
            ? calculateBillableHours(startTime, endTime)
            : resolveBillableHours({}, { ...safe, billableHours: entry.billableHours })
          : null;
      const requestedPackageId = String(entry.packageId ?? entry.package_id ?? '').trim();
      const dayPkg = customPackagePerDay
        ? catalog.packages.find((candidate) => candidate.id === requestedPackageId) || pkg
        : pkg;
      const base = dailyBaseFor(ratesForPackage(dayPkg), mode, hours);
      return {
        date: String(entry.date ?? '').trim(),
        startTime,
        endTime,
        durationMode: mode,
        ...(customPackagePerDay
          ? { packageId: dayPkg.id, packageName: dayPkg.name }
          : {}),
        durationLabel: durationLabelFor(mode, hours),
        billableHours: hours,
        dailyBaseAmount: base,
        amount: packageWaived ? 0 : base,
      };
    });

    const modes = new Set(scheduleDays.map((day) => day.durationMode));
    durationMode = modes.size === 1 ? Array.from(modes)[0] : 'mixed';
    if (durationMode === 'mixed') {
      durationLabel = 'Per-Day Schedule';
    } else if (durationMode === 'by_hour') {
      const hoursSet = new Set(scheduleDays.map((day) => day.billableHours));
      if (hoursSet.size === 1) {
        billableHours = Array.from(hoursSet)[0];
        durationLabel = durationLabelFor('by_hour', billableHours);
      } else {
        durationLabel = durationLabelFor('by_hour', null);
      }
    } else {
      durationLabel = durationLabelFor(durationMode, null);
    }

    const bases = new Set(scheduleDays.map((day) => day.dailyBaseAmount));
    dailyBaseAmount = bases.size === 1 ? scheduleDays[0].dailyBaseAmount : null;
    originalPackageAmount = roundMoney(
      scheduleDays.reduce((sum, day) => sum + day.dailyBaseAmount, 0)
    );

    packageLineItems = scheduleDays.map((day) => {
      const dateLabel = shortScheduleDateLabel(day.date);
      const dayPackageName = day.packageName || pkg.name;
      const baseLabel = `${dayPackageName} (${residencyLabel})${dateLabel ? ` — ${dateLabel}` : ''} · ${day.durationLabel}`;
      return {
        label: packageWaived ? `${baseLabel} — FREE` : baseLabel,
        amount: day.amount,
        date: day.date,
        startTime: day.startTime,
        endTime: day.endTime,
        durationMode: day.durationMode,
        ...(day.packageId
          ? { packageId: day.packageId, packageName: day.packageName }
          : {}),
        durationLabel: day.durationLabel,
        billableHours: day.billableHours,
        dailyBaseAmount: day.dailyBaseAmount,
      };
    });
  } else {
    durationMode = fallbackMode;
    billableHours = durationMode === 'by_hour' ? resolveBillableHours(options, safe) : null;
    dailyBaseAmount = dailyBaseFor(masterRates, durationMode, billableHours);
    originalPackageAmount = roundMoney(dailyBaseAmount * days);
    durationLabel = durationLabelFor(durationMode, billableHours);
    const packageLineLabel = `${pkg.name} (${residencyLabel}) — ${durationLabel} × ${days} ${days === 1 ? 'day' : 'days'}`;
    packageLineItems = [
      {
        label: packageWaived ? `${packageLineLabel} — FREE` : packageLineLabel,
        amount: packageWaived ? 0 : originalPackageAmount,
      },
    ];
  }

  const packageAmount = packageWaived ? 0 : originalPackageAmount;
  const packageName = customPackagePerDay
    ? (() => {
        const names = new Set(scheduleDays.map((day) => day.packageName));
        return names.size === 1 ? scheduleDays[0].packageName : 'Customized per Day';
      })()
    : pkg.name;

  const nightDays = scheduleDays
    ? scheduleDays.filter((day) => scheduleHasNightOvertime(day.startTime, day.endTime)).length
    : scheduleHasNightOvertime(
        options.startTime ?? safe.startTime ?? safe.start_time,
        options.endTime ?? safe.endTime ?? safe.end_time
      )
      ? days
      : 0;
  const nightOvertimeEligible = nightDays > 0;

  const standardLines = catalog.standardFees
    .filter((f) => safe.standardFees.includes(f.id))
    .map((fee) => {
      const quantity = fee.perDay ? days : 1;
      const label = fee.perDay
        ? `${fee.label} (${days} ${days === 1 ? 'day' : 'days'})`
        : fee.label;
      return { label, amount: fee.amount * quantity };
    });
  const standardTotal = standardLines.reduce((sum, item) => sum + item.amount, 0);

  const addonItems = catalog.addons.filter((a) => safe.addons.includes(a.id));
  const addonTotal = addonItems.reduce((sum, a) => sum + a.amount, 0);

  const operatorsEligible = Boolean(safe.isWeekend || safe.isHoliday || safe.isNightOvertime);
  const operatorItems = [];
  let operatorsTotal = 0;

  if (operatorsEligible) {
    catalog.personnel.forEach((person) => {
      const sel = safe.operators[person.id] || {};
      if (sel.day) {
        operatorItems.push({ label: `${person.label} (Day)`, amount: person.dayRate });
        operatorsTotal += person.dayRate;
      }
      if (sel.night) {
        if (!perDayNightBilling) {
          operatorItems.push({ label: `${person.label} (Night)`, amount: person.nightRate });
          operatorsTotal += person.nightRate;
        } else if (nightOvertimeEligible) {
          const amount = roundMoney(person.nightRate * nightDays);
          operatorItems.push({
            label:
              nightDays === 1
                ? `${person.label} (Night)`
                : `${person.label} (Night) × ${nightDays} days`,
            amount,
          });
          operatorsTotal += amount;
        }
      }
    });
  }

  const totalFee = packageAmount + standardTotal + addonTotal + operatorsTotal;
  const lineItems = [
    ...packageLineItems,
    ...standardLines,
    ...addonItems.map((item) => ({ label: item.label, amount: item.amount })),
    ...operatorItems,
  ];

  return {
    config: {
      ...safe,
      residency,
      packageId: pkg.id,
      days,
      packageWaived,
      durationMode,
      customPackagePerDay,
    },
    package: pkg,
    packageName,
    residencyLabel,
    durationMode,
    durationLabel,
    billableHours,
    dailyBaseAmount,
    packageAmount,
    waivedPackageAmount: packageWaived ? originalPackageAmount : 0,
    packageWaived,
    days,
    standardTotal,
    addonTotal,
    nightDays,
    nightOvertimeEligible,
    operatorsEligible,
    operatorsTotal,
    totalFee,
    lineItems,
    daySchedules: scheduleDays,
    rateSnapshot: cloneCatalog(catalog),
  };
}
