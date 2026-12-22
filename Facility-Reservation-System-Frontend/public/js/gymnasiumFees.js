export const GYMNASIUM_STANDARD_FEES = [
  { id: 'mayors_permit', label: "Mayor's Permit", amount: 200, perDay: true },
  { id: 'police_cert', label: 'Police Certification', amount: 100 },
  { id: 'garbage_deposit', label: 'Garbage Fee (Deposit)', amount: 1000 },
];

export const GYMNASIUM_PACKAGES = [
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
];

export const GYMNASIUM_ADDONS = [
  {
    id: 'scoreboard_timer',
    label: 'Digital Shoot, Clock, Score Board and Timer',
    amount: 200,
  },
];

export const GYMNASIUM_PERSONNEL = [
  { id: 'caretaker', label: 'Caretaker', dayRate: 500, nightRate: 500 },
  { id: 'led_wall', label: 'LED Wall', dayRate: 500, nightRate: 500 },
  { id: 'stage_lighting', label: 'Stage Lighting System', dayRate: 500, nightRate: 500 },
  { id: 'sound_system', label: 'Sound System', dayRate: 500, nightRate: 500 },
  { id: 'utility', label: 'Utility', dayRate: 500, nightRate: 500 },
];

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
    standardFees: ['mayors_permit', 'police_cert', 'garbage_deposit'],
    addons: [],
    isWeekend: false,
    isHoliday: false,
    isNightOvertime: false,
    operators: {},
  };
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
    lineItems: breakdown.lineItems,
    totalFee: breakdown.totalFee,
  };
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

  const residency = safe.residency === 'non_resident' ? 'non_resident' : 'resident';
  const pkg = GYMNASIUM_PACKAGES.find((p) => p.id === safe.packageId) || GYMNASIUM_PACKAGES[0];
  const originalPackageAmount = residency === 'non_resident' ? pkg.nonResidentRate : pkg.residentRate;
  const packageWaived = Boolean(options.waivePackage ?? safe.packageWaived ?? safe.isFreePackage ?? safe.is_free);
  const packageAmount = packageWaived ? 0 : originalPackageAmount;

  const standardLines = GYMNASIUM_STANDARD_FEES
    .filter((f) => safe.standardFees.includes(f.id))
    .map((fee) => {
      const quantity = fee.perDay ? days : 1;
      const label = fee.perDay
        ? `${fee.label} (${days} ${days === 1 ? 'day' : 'days'})`
        : fee.label;
      return { label, amount: fee.amount * quantity };
    });
  const standardTotal = standardLines.reduce((sum, item) => sum + item.amount, 0);

  const addonItems = GYMNASIUM_ADDONS.filter((a) => safe.addons.includes(a.id));
  const addonTotal = addonItems.reduce((sum, a) => sum + a.amount, 0);

  const operatorsEligible = Boolean(safe.isWeekend || safe.isHoliday || safe.isNightOvertime);
  const operatorItems = [];
  let operatorsTotal = 0;

  if (operatorsEligible) {
    GYMNASIUM_PERSONNEL.forEach((person) => {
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

  const lineItems = [
    {
      label: packageWaived
        ? `${pkg.name} (${residency === 'non_resident' ? 'Non Resident' : 'Resident'}) — FREE`
        : `${pkg.name} (${residency === 'non_resident' ? 'Non Resident' : 'Resident'})`,
      amount: packageAmount,
    },
    ...standardLines,
    ...addonItems.map((item) => ({ label: item.label, amount: item.amount })),
    ...operatorItems,
  ];

  return {
    config: { ...safe, residency, packageId: pkg.id, days, packageWaived },
    package: pkg,
    residencyLabel: residency === 'non_resident' ? 'Non Resident' : 'Resident',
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
  };
}
