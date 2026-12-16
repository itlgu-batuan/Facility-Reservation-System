export const GYMNASIUM_STANDARD_FEES = [
  { id: 'mayors_permit', label: "Mayor's Permit", amount: 200 },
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

export function computeGymnasiumFeeBreakdown(config) {
  const safe = {
    ...createDefaultGymFeeConfig(),
    ...(config || {}),
    standardFees: Array.isArray(config?.standardFees)
      ? config.standardFees
      : createDefaultGymFeeConfig().standardFees,
    addons: Array.isArray(config?.addons) ? config.addons : [],
    operators: config?.operators && typeof config.operators === 'object' ? config.operators : {},
  };

  const residency = safe.residency === 'non_resident' ? 'non_resident' : 'resident';
  const pkg = GYMNASIUM_PACKAGES.find((p) => p.id === safe.packageId) || GYMNASIUM_PACKAGES[0];
  const packageAmount = residency === 'non_resident' ? pkg.nonResidentRate : pkg.residentRate;

  const standardItems = GYMNASIUM_STANDARD_FEES.filter((f) => safe.standardFees.includes(f.id));
  const standardTotal = standardItems.reduce((sum, f) => sum + f.amount, 0);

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
      label: `${pkg.name} (${residency === 'non_resident' ? 'Non Resident' : 'Resident'})`,
      amount: packageAmount,
    },
    ...standardItems.map((item) => ({ label: item.label, amount: item.amount })),
    ...addonItems.map((item) => ({ label: item.label, amount: item.amount })),
    ...operatorItems,
  ];

  return {
    config: { ...safe, residency, packageId: pkg.id },
    package: pkg,
    residencyLabel: residency === 'non_resident' ? 'Non Resident' : 'Resident',
    packageAmount,
    standardTotal,
    addonTotal,
    operatorsEligible,
    operatorsTotal,
    totalFee,
    lineItems,
  };
}
