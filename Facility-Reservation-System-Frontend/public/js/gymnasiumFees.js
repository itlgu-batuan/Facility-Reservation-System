export const GYMNASIUM_DEFAULT_CATALOG = {
  packages: [
    {
      id: 'pkg_1_1',
      name: 'Package 1.1',
      inclusions: 'Venue Only',
      residentRate: 1000,
      nonResidentRate: 1500,
    },
    {
      id: 'pkg_1_2',
      name: 'Package 1.2',
      inclusions: 'Venue, Industrial Fan',
      residentRate: 2000,
      nonResidentRate: 2500,
    },
    {
      id: 'pkg_1_3',
      name: 'Package 1.3',
      inclusions: 'Venue, Industrial Fan, Ordinary Lights',
      residentRate: 3000,
      nonResidentRate: 3500,
    },
    {
      id: 'pkg_2',
      name: 'Package 2',
      inclusions: 'Venue, Chairs, Bleachers, Lighting System, Built-in Sound System',
      residentRate: 4000,
      nonResidentRate: 5000,
    },
    {
      id: 'pkg_3',
      name: 'Package 3',
      inclusions: 'Package 2 FREE, Industrial Fan',
      residentRate: 5000,
      nonResidentRate: 6000,
    },
    {
      id: 'pkg_4',
      name: 'Package 4',
      inclusions: 'Package 3 FREE, Built-in Stage LED Wall Screen',
      residentRate: 15000,
      nonResidentRate: 17000,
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
  durationRates: {
    hourlyRate: 0,
    halfDayRate: 0,
  },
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
export const GYMNASIUM_DURATION_RATES = cloneCatalog(GYMNASIUM_DEFAULT_CATALOG.durationRates);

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
      return {
        id: def.id,
        name: toText(item.name, def.name, 120),
        inclusions: toText(item.inclusions, def.inclusions, 500),
        residentRate: toMoney(item.residentRate, def.residentRate),
        nonResidentRate: toMoney(item.nonResidentRate, def.nonResidentRate),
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
    durationRates: {
      hourlyRate: toMoney(source.durationRates?.hourlyRate, defaults.durationRates.hourlyRate),
      halfDayRate: toMoney(source.durationRates?.halfDayRate, defaults.durationRates.halfDayRate),
    },
  };
}

function replaceItems(target, items) {
  target.splice(0, target.length, ...items.map((item) => ({ ...item })));
}

function replaceObject(target, source) {
  Object.keys(target).forEach((key) => {
    delete target[key];
  });
  Object.assign(target, source);
}

export function applyGymFeeCatalog(raw) {
  const catalog = normalizeGymFeeCatalog(raw);
  replaceItems(GYMNASIUM_PACKAGES, catalog.packages);
  replaceItems(GYMNASIUM_STANDARD_FEES, catalog.standardFees);
  replaceItems(GYMNASIUM_ADDONS, catalog.addons);
  replaceItems(GYMNASIUM_PERSONNEL, catalog.personnel);
  replaceObject(GYMNASIUM_DURATION_RATES, catalog.durationRates);
  return catalog;
}

export function getGymFeeCatalog() {
  return cloneCatalog({
    packages: GYMNASIUM_PACKAGES,
    standardFees: GYMNASIUM_STANDARD_FEES,
    addons: GYMNASIUM_ADDONS,
    personnel: GYMNASIUM_PERSONNEL,
    durationRates: GYMNASIUM_DURATION_RATES,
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

  const parseHour = (t) => {
    if (!t) return null;
    const h = Number(String(t).split(':')[0]);
    return Number.isNaN(h) ? null : h;
  };

  const startHour = parseHour(startTime);
  const endHour = parseHour(endTime);
  const isNightOvertime =
    (startHour !== null && (startHour >= 18 || startHour < 6)) ||
    (endHour !== null && (endHour > 18 || (endHour === 18 && Number(String(endTime).split(':')[1] || 0) > 0)));

  return { isWeekend, isNightOvertime };
}

export function createDefaultGymFeeConfig() {
  return {
    residency: 'resident',
    packageId: 'pkg_1_1',
    durationMode: 'whole_day',
    standardFees: ['mayors_permit', 'police_cert', 'garbage_deposit'],
    addons: [],
    isWeekend: false,
    isHoliday: false,
    isNightOvertime: false,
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
  if (mode === 'by_hour') return `By Hour (${hours} ${hours === 1 ? 'hour' : 'hours'})`;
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
    packageName: breakdown.package.name,
    residencyLabel: breakdown.residencyLabel,
    packageAmount: breakdown.packageAmount,
    waivedPackageAmount: breakdown.waivedPackageAmount || 0,
    packageWaived: Boolean(breakdown.packageWaived),
    standardTotal: breakdown.standardTotal,
    addonTotal: breakdown.addonTotal,
    operatorsTotal: breakdown.operatorsTotal,
    durationMode: breakdown.durationMode,
    durationLabel: breakdown.durationLabel,
    billableHours: breakdown.billableHours ?? null,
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
    durationRates: GYMNASIUM_DURATION_RATES,
  });
}

export function computeGymnasiumFeeBreakdown(config, options = {}) {
  const safe = {
    ...createDefaultGymFeeConfig(),
    ...(config || {}),
    standardFees: Array.isArray(config?.standardFees)
      ? config.standardFees
      : createDefaultGymFeeConfig().standardFees,
    addons: Array.isArray(config?.addons) ? config.addons : [],
    operators: config?.operators && typeof config.operators === 'object' ? config.operators : {},
  };

  const providedDays = Number(options.days);
  let days;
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

  const catalog = resolveGymFeeCatalog(options, safe);
  const residency = safe.residency === 'non_resident' ? 'non_resident' : 'resident';
  const pkg = catalog.packages.find((p) => p.id === safe.packageId) || catalog.packages[0];
  const durationMode = DURATION_MODES.includes(safe.durationMode) ? safe.durationMode : 'whole_day';
  const billableHours = durationMode === 'by_hour' ? resolveBillableHours(options, safe) : null;

  // Every package rate covers one whole day (8 hours). Half Day and By Hour
  // replace the package rate for each reservation day.
  let dailyBaseAmount;
  if (durationMode === 'half_day') {
    dailyBaseAmount = catalog.durationRates.halfDayRate;
  } else if (durationMode === 'by_hour') {
    dailyBaseAmount = catalog.durationRates.hourlyRate * billableHours;
  } else {
    dailyBaseAmount = residency === 'non_resident' ? pkg.nonResidentRate : pkg.residentRate;
  }

  const originalPackageAmount = Math.round(dailyBaseAmount * days * 100) / 100;
  const packageWaived = Boolean(options.waivePackage ?? safe.packageWaived ?? safe.isFreePackage ?? safe.is_free);
  const packageAmount = packageWaived ? 0 : originalPackageAmount;
  const durationLabel = durationLabelFor(durationMode, billableHours);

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
        operatorItems.push({ label: `${person.label} (Night)`, amount: person.nightRate });
        operatorsTotal += person.nightRate;
      }
    });
  }

  const totalFee = packageAmount + standardTotal + addonTotal + operatorsTotal;

  const packageLineLabel = `${pkg.name} (${residency === 'non_resident' ? 'Non Resident' : 'Resident'}) — ${durationLabel} × ${days} ${days === 1 ? 'day' : 'days'}`;

  const lineItems = [
    {
      label: packageWaived ? `${packageLineLabel} — FREE` : packageLineLabel,
      amount: packageAmount,
    },
    ...standardLines,
    ...addonItems.map((item) => ({ label: item.label, amount: item.amount })),
    ...operatorItems,
  ];

  return {
    config: { ...safe, residency, packageId: pkg.id, days, packageWaived, durationMode },
    package: pkg,
    residencyLabel: residency === 'non_resident' ? 'Non Resident' : 'Resident',
    durationMode,
    durationLabel,
    billableHours,
    dailyBaseAmount: Math.round(dailyBaseAmount * 100) / 100,
    packageAmount,
    waivedPackageAmount: packageWaived ? originalPackageAmount : 0,
    packageWaived,
    days,
    standardTotal,
    addonTotal,
    operatorsEligible,
    operatorsTotal,
    totalFee,
    lineItems,
    rateSnapshot: cloneCatalog(catalog),
  };
}
