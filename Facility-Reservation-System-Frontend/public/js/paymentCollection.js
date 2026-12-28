import { buildAddonChecklistHtml, collectSelectedAddonIds, fetchAddonCatalog, getAddonSelectionKey, loadAddonSelection, saveAddonSelection } from './addonUtils.js';
import { closeModal, escapeHtml, openModal } from './utils.js';
import { parseGymFeeDetails, computeGymnasiumFeeBreakdown, countReservationDays, buildGymFeeDetailsPayload } from './gymnasiumFees.js?v=20261228-14';
import { getReservationDaySchedules } from './daySchedules.js?v=20261228-14';

const API_BASES = [window.API_BASE || window.location.origin];
const PAYMENT_STORAGE_KEY = 'paymentCollectionRecords';
const RECEIPT_NUMBER_ROLES = ['super admin', 'collecting officer'];
const RECEIPT_NUMBER_MAX_LENGTH = 20;

function getCurrentRole() {
  return String(localStorage.getItem('role') || '').trim().toLowerCase();
}

function canEditReceiptNumber() {
  return RECEIPT_NUMBER_ROLES.includes(getCurrentRole());
}

function sanitizeReceiptDigits(value) {
  return String(value || '').replace(/\D+/g, '').slice(0, RECEIPT_NUMBER_MAX_LENGTH);
}

function formatReceiptNumber(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  if (/^\d+$/.test(raw)) return `OR-${raw}`;
  return raw;
}

function applyReceiptNumberAccess() {
  const input = document.getElementById('paymentReceiptNumber');
  if (!input) return;

  const allowed = canEditReceiptNumber();
  input.readOnly = !allowed;
  input.classList.toggle('cursor-not-allowed', !allowed);
  input.placeholder = allowed ? '000001' : 'Restricted';

  if (!allowed) input.value = '';
}

const paymentState = {
  reservations: [],
  facilities: [],
  addons: [],
  selectedReservation: null,
  search: '',
};

function normalizeStatus(value) {
  return String(value || '').trim().toLowerCase();
}

function parseFlag(value) {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value === 1;
  return ['1', 'true', 'yes', 'on'].includes(String(value ?? '').trim().toLowerCase());
}

function isReservationFree(reservation) {
  return parseFlag(reservation?.is_free);
}

function formatMoney(value) {
  const amount = Number(value) || 0;
  return new Intl.NumberFormat('en-PH', {
    style: 'currency',
    currency: 'PHP',
    minimumFractionDigits: 2,
  }).format(amount);
}

function parseMoney(value) {
  if (value === null || value === undefined || value === '') return 0;

  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;

  const match = String(value).replace(/,/g, '').match(/-?\d+(?:\.\d+)?/);
  return match ? Number(match[0]) : 0;
}

function formatDisplayDate(value) {
  if (!value) return '—';

  const raw = String(value).trim();

  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const [year, month, day] = raw.split('-').map(Number);
    return new Date(year, month - 1, day).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  }

  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime())
    ? raw
    : parsed.toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      });
}

function formatDisplayTime(value) {
  if (!value) return '—';

  const parts = String(value).split(':').map((part) => Number(part));
  const hour = parts[0] ?? 0;
  const minute = parts[1] ?? 0;
  const displayHour = hour % 12 || 12;
  const suffix = hour >= 12 ? 'PM' : 'AM';

  return `${displayHour}:${String(minute).padStart(2, '0')} ${suffix}`;
}

function getReservationControlNumber(reservation) {
  return reservation.control_number ?? reservation.controlNo ?? reservation.control_number_no ?? '—';
}

function getReservationContact(reservation) {
  return reservation.contact ?? reservation.contact_number ?? reservation.res_contact ?? '—';
}

function getReservationFacilityName(reservation) {
  return reservation.res_facility ?? reservation.facility_name ?? reservation.facility ?? '—';
}

function getReservationAddonIds(reservation) {
  const values = [
    reservation.selected_addons,
    reservation.addon_ids,
    reservation.addon_ids_json,
    reservation.addons,
  ];

  for (const value of values) {
    if (!value) continue;

    if (Array.isArray(value)) {
      return value
        .map((item) => String(item.addon_id ?? item.id ?? item).trim())
        .filter(Boolean);
    }

    if (typeof value === 'string') {
      try {
        const parsed = JSON.parse(value);
        if (Array.isArray(parsed)) {
          return parsed.map((item) => String(item.addon_id ?? item.id ?? item).trim()).filter(Boolean);
        }
      } catch {
        return value.split(',').map((item) => item.trim()).filter(Boolean);
      }
    }
  }

  return loadAddonSelection(getAddonSelectionKey(reservation));
}

function getSelectedAddonCatalog(containerId) {
  const container = document.getElementById(containerId);
  if (!container) return [];

  const selectedIds = new Set(collectSelectedAddonIds(containerId));

  return paymentState.addons.filter((addon) => selectedIds.has(String(addon.addon_id)));
}

function calculateAddonTotalFromSelection(containerId) {
  return getSelectedAddonCatalog(containerId).reduce((sum, addon) => sum + (Number(addon.addon_rate) || 0), 0);
}

function renderPaymentAddonChecklist(reservation) {
  const container = document.getElementById('paymentAddonsList');
  if (!container) return;

  const selectedIds = getReservationAddonIds(reservation);
  container.innerHTML = buildAddonChecklistHtml(paymentState.addons, selectedIds);
}

function refreshPaymentTotals() {
  const facilityFee = getFacilityFee(paymentState.selectedReservation || {});
  const addonTotal = calculateAddonTotalFromSelection('paymentAddonsList');
  const totalDue = facilityFee + addonTotal;

  setTextValue('paymentFacilityFee', formatMoney(facilityFee));
  setTextValue('paymentAddonFeeTotal', formatMoney(addonTotal));
  setTextValue('paymentTotalDue', formatMoney(totalDue));
  setInputValue('paymentAmountPaid', totalDue.toFixed(2));
}

function buildStoredGymnasiumBreakdown(gymDetails, days, packageWaived) {
  const lineItems = Array.isArray(gymDetails.lineItems)
    ? gymDetails.lineItems.map((item) => ({
        label: String(item?.label ?? ''),
        amount: Number(item?.amount) || 0,
      }))
    : [];
  const packageAmount = Number(gymDetails.packageAmount) || 0;
  const waivedPackageAmount = Number(gymDetails.waivedPackageAmount) || 0;
  const standardTotal = Number(gymDetails.standardTotal) || 0;
  const addonTotal = Number(gymDetails.addonTotal) || 0;
  const operatorsTotal = Number(gymDetails.operatorsTotal) || 0;
  const storedTotal = Number(gymDetails.totalFee);
  const fallbackTotal =
    (packageWaived ? 0 : packageAmount) + standardTotal + addonTotal + operatorsTotal;
  const totalFee =
    Number.isFinite(storedTotal) && storedTotal > 0
      ? storedTotal
      : lineItems.reduce((sum, item) => sum + item.amount, 0) || fallbackTotal;

  return {
    config: { ...gymDetails, days, packageWaived },
    package: {
      id: gymDetails.packageId || '',
      name: gymDetails.packageName || 'Gymnasium Package',
    },
    residencyLabel:
      gymDetails.residencyLabel ||
      (gymDetails.residency === 'non_resident' ? 'Non Resident' : 'Resident'),
    durationMode: gymDetails.durationMode || 'whole_day',
    durationLabel: gymDetails.durationLabel || 'Whole Day (8 hrs)',
    billableHours: gymDetails.billableHours ?? null,
    daySchedules: Array.isArray(gymDetails.daySchedules) ? gymDetails.daySchedules : null,
    packageAmount: packageWaived ? 0 : packageAmount,
    waivedPackageAmount: packageWaived ? waivedPackageAmount || packageAmount : 0,
    packageWaived,
    days,
    standardTotal,
    addonTotal,
    operatorsEligible: Boolean(
      gymDetails.isWeekend || gymDetails.isHoliday || gymDetails.isNightOvertime
    ),
    operatorsTotal,
    totalFee,
    lineItems,
    rateSnapshot: null,
  };
}

function getGymnasiumBreakdown(reservation) {
  const gymDetails = parseGymFeeDetails(reservation?.gym_fee_details);
  if (!gymDetails) return null;
  const days = countReservationDays(
    reservation?.date_of_use ?? reservation?.reservation_date,
    reservation?.end_date_of_use ?? reservation?.date_of_use ?? reservation?.reservation_date
  );
  const isFree = isReservationFree(reservation);
  const packageWaived = isFree || Boolean(gymDetails.packageWaived);
  const daySchedules = getReservationDaySchedules(reservation);
  const scheduleOption = daySchedules.length ? { daySchedules } : {};
  const hasRateSnapshot = Boolean(
    gymDetails.rateSnapshot &&
      typeof gymDetails.rateSnapshot === 'object' &&
      !gymDetails.rateSnapshot.durationRates &&
      gymDetails.durationMode
  );

  if (!hasRateSnapshot) {
    // Legacy reservations saved before rate snapshots existed, or saved with the
    // old flat duration rates, keep the amounts that were quoted to them; later
    // price changes only apply to new bookings.
    const hasWaivedDetails =
      Boolean(gymDetails.packageWaived) || Number(gymDetails.waivedPackageAmount) > 0;
    if (isFree && !hasWaivedDetails) {
      return computeGymnasiumFeeBreakdown(gymDetails, {
        days,
        waivePackage: true,
        ...scheduleOption,
      });
    }
    return buildStoredGymnasiumBreakdown(gymDetails, days, packageWaived);
  }

  return computeGymnasiumFeeBreakdown(gymDetails, {
    days,
    waivePackage: packageWaived,
    startTime: reservation?.start_time,
    endTime: reservation?.end_time,
    ...scheduleOption,
  });
}

function getFacilityFee(reservation) {
  if (isReservationFree(reservation)) {
    const breakdown = getGymnasiumBreakdown(reservation);
    if (breakdown) return breakdown.totalFee;
    const gymDetails = parseGymFeeDetails(reservation?.gym_fee_details);
    const storedFee = Number(reservation?.total_fee ?? gymDetails?.totalFee ?? 0);
    if (storedFee > 0) return storedFee;
    return (Number(gymDetails?.standardTotal) || 0)
      + (Number(gymDetails?.addonTotal) || 0)
      + (Number(gymDetails?.operatorsTotal) || 0);
  }

  const breakdown = getGymnasiumBreakdown(reservation);
  if (breakdown && breakdown.totalFee > 0) return breakdown.totalFee;
  const gymDetails = parseGymFeeDetails(reservation?.gym_fee_details);
  const customFee = Number(reservation?.total_fee ?? gymDetails?.totalFee ?? 0);
  if (customFee > 0) return customFee;
  const facilityName = String(getReservationFacilityName(reservation)).trim().toLowerCase();
  const facility = paymentState.facilities.find((item) => String(item.fac_name || '').trim().toLowerCase() === facilityName);

  return parseMoney(facility?.fac_cost ?? facility?.facility_cost ?? facility?.amount ?? 0);
}

function extractAddonFees(reservation) {
  const candidateKeys = [
    'add_on_fees',
    'addon_fees',
    'add_on_fee',
    'addon_fee',
    'additional_fee',
    'additional_fees',
    'other_fee',
    'other_fees',
  ];

  const collected = [];

  for (const key of candidateKeys) {
    const value = reservation[key];
    if (value === undefined || value === null || value === '') continue;

    if (Array.isArray(value)) {
      value.forEach((entry, index) => {
        if (entry === undefined || entry === null || entry === '') return;

        if (typeof entry === 'object') {
          collected.push({
            label: entry.name ?? entry.label ?? `Add-on ${index + 1}`,
            amount: parseMoney(entry.amount ?? entry.fee ?? entry.value),
          });
          return;
        }

        collected.push({
          label: `Add-on ${index + 1}`,
          amount: parseMoney(entry),
        });
      });
      continue;
    }

    if (typeof value === 'object') {
      Object.entries(value).forEach(([label, amount]) => {
        collected.push({ label, amount: parseMoney(amount) });
      });
      continue;
    }

    collected.push({ label: key.replace(/_/g, ' '), amount: parseMoney(value) });
  }

  return collected.filter((item) => item.amount > 0 || String(item.label).trim().length > 0);
}

function getTotalAddonAmount(reservation) {
  return extractAddonFees(reservation).reduce((sum, item) => sum + item.amount, 0);
}

async function requestJson(path, options = {}) {
  let lastError = null;

  for (const base of API_BASES) {
    const url = `${base}${path}`;

    try {
      const response = await fetch(url, options);

      if (response.ok) {
        return await response.json();
      }

      if (response.status !== 404) {
        const text = await response.text().catch(() => '');
        throw new Error(text || `Request failed with status ${response.status}`);
      }
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError ?? new Error(`Unable to reach ${path}`);
}

function getPaymentModal() {
  return document.getElementById('paymentCollectionModal');
}

function setInputValue(id, value) {
  const element = document.getElementById(id);
  if (element) element.value = value ?? '';
}

function setTextValue(id, value) {
  const element = document.getElementById(id);
  if (element) element.textContent = value;
}

function renderGymnasiumBreakdownInPayment(reservation) {
  const list = document.getElementById('paymentAddonFeesList');
  if (!list) return;
  const breakdown = getGymnasiumBreakdown(reservation);
  const gymDetails = parseGymFeeDetails(reservation?.gym_fee_details);
  const items = Array.isArray(breakdown?.lineItems)
    ? breakdown.lineItems
    : (Array.isArray(gymDetails?.lineItems) ? gymDetails.lineItems : []);
  if (items.length === 0) {
    list.innerHTML = '<p class="text-slate-500">No itemized Gymnasium fees.</p>';
    return;
  }
  list.innerHTML = items.map((item) => `
    <div class="flex items-center justify-between gap-3 rounded-lg bg-white px-3 py-1.5">
      <span class="truncate text-slate-600">${escapeHtml(String(item.label))}</span>
      <span class="font-semibold text-slate-900">${escapeHtml(formatMoney(item.amount))}</span>
    </div>
  `).join('');
}

function renderAddonFees(reservation) {
  const list = document.getElementById('paymentAddonFeesList');
  const total = document.getElementById('paymentAddonFeeTotal');

  if (!list || !total) return;

  const addonFees = extractAddonFees(reservation);
  const addonTotal = addonFees.reduce((sum, item) => sum + item.amount, 0);

  total.textContent = formatMoney(addonTotal);

  if (addonFees.length === 0) {
    list.innerHTML = '<p class="text-slate-500">No add-on fees available.</p>';
    return;
  }

  list.innerHTML = addonFees.map((fee) => `
    <div class="flex items-center justify-between gap-3 rounded-xl bg-white px-3 py-2">
      <span class="truncate text-slate-600">${escapeHtml(String(fee.label))}</span>
      <span class="font-semibold text-slate-900">${escapeHtml(formatMoney(fee.amount))}</span>
    </div>
  `).join('');
}

function populatePaymentModal(reservation) {
  paymentState.selectedReservation = reservation;

  setInputValue('paymentReservationId', reservation.res_id ?? '');
  setInputValue('paymentControlNumber', getReservationControlNumber(reservation));
  setInputValue('paymentFullName', reservation.res_fullname ?? reservation.full_name ?? '');
  setInputValue('paymentContactNumber', getReservationContact(reservation));
  setInputValue('paymentFacilityName', getReservationFacilityName(reservation));
  setInputValue('paymentPurpose', reservation.purpose ?? '');
  setInputValue('paymentStatus', reservation.status ?? 'Approved for Payment');
  setInputValue('paymentDateOfUse', formatDisplayDate(reservation.date_of_use ?? reservation.reservation_date));
  setInputValue('paymentStartTime', formatDisplayTime(reservation.start_time));
  setInputValue('paymentEndTime', formatDisplayTime(reservation.end_time));

  renderPaymentAddonChecklist(reservation);
  renderGymnasiumBreakdownInPayment(reservation);
  refreshPaymentTotals();

  const today = new Date().toISOString().slice(0, 10);
  setInputValue('paymentDate', today);

  const collectorName = localStorage.getItem('name') || '';
  setInputValue('paymentCollectorName', collectorName);

  applyReceiptNumberAccess();
  setInputValue('paymentReceiptNumber', '');
}

function openPaymentModal(reservation) {
  populatePaymentModal(reservation);
  openModal(getPaymentModal());
}

function closePaymentModal() {
  closeModal(getPaymentModal());
  paymentState.selectedReservation = null;
}

function storePaymentLocally(record) {
  try {
    const existing = JSON.parse(localStorage.getItem(PAYMENT_STORAGE_KEY) || '[]');
    const updated = Array.isArray(existing) ? [...existing, record] : [record];
    localStorage.setItem(PAYMENT_STORAGE_KEY, JSON.stringify(updated));
  } catch (error) {
    console.warn('Unable to save payment locally:', error);
  }
}

async function savePaymentRecord(record) {
  try {
    await requestJson('/api/payments', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-User-Role': getCurrentRole(),
      },
      body: JSON.stringify(record),
    });
  } catch (error) {
    console.warn('Payment API unavailable, saving locally instead:', error);
    storePaymentLocally(record);
  }
}

async function updateReservationStatus(reservation, gymFeeDetailsPayload) {
  const updatedReservation = {
    ...reservation,
    status: 'Confirmed',
    ...(gymFeeDetailsPayload
      ? { gym_fee_details: gymFeeDetailsPayload, total_fee: gymFeeDetailsPayload.totalFee }
      : {}),
  };

  await requestJson(`/api/reservations/${reservation.res_id}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(updatedReservation),
  });
}

function getPaymentSearchKeyword() {
  const searchInput = document.getElementById('paymentSearch');
  return String(searchInput?.value ?? paymentState.search ?? '').trim().toLowerCase();
}

function matchesPaymentSearch(reservation, keyword) {
  if (!keyword) return true;

  return [
    reservation.res_fullname,
    reservation.contact,
    reservation.control_number,
    reservation.res_facility,
    reservation.purpose,
    reservation.date_of_use,
  ]
    .join(' ')
    .toLowerCase()
    .includes(keyword);
}

function renderPaymentCollectionTable() {
  const tbody = document.getElementById('paymentCollectionTableBody');
  if (!tbody) return;

  const approvedReservations = paymentState.reservations.filter(
    (reservation) => normalizeStatus(reservation.status) === 'approved for payment'
  );
  const keyword = getPaymentSearchKeyword();
  const filteredReservations = approvedReservations.filter((reservation) => matchesPaymentSearch(reservation, keyword));
  const countEl = document.getElementById('paymentCollectionCount');

  if (countEl) {
    countEl.textContent = `${filteredReservations.length} reservation${filteredReservations.length === 1 ? '' : 's'}`;
  }

  if (approvedReservations.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="10" class="px-6 py-10 text-center text-sm text-slate-500">No reservations are currently approved for payment.</td>
      </tr>
    `;
    return;
  }

  if (filteredReservations.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="10" class="px-6 py-10 text-center text-sm text-slate-500">No reservations match your search.</td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = filteredReservations.map((reservation) => `
    <tr>
      <td class="px-6 py-4 font-semibold text-slate-700">${escapeHtml(String(getReservationControlNumber(reservation)))}</td>
      <td class="px-6 py-4 text-slate-700">${escapeHtml(reservation.res_fullname ?? '')}</td>
      <td class="px-6 py-4 text-slate-700">${escapeHtml(String(getReservationContact(reservation)))}</td>
      <td class="px-6 py-4 text-slate-700">${escapeHtml(String(getReservationFacilityName(reservation)))}</td>
      <td class="px-6 py-4 text-slate-700">${escapeHtml(reservation.purpose ?? '')}</td>
      <td class="px-6 py-4 text-slate-700">${escapeHtml(formatDisplayDate(reservation.date_of_use ?? reservation.reservation_date))}</td>
      <td class="px-6 py-4 text-slate-700">${escapeHtml(formatDisplayTime(reservation.start_time))}</td>
      <td class="px-6 py-4 text-slate-700">${escapeHtml(formatDisplayTime(reservation.end_time))}</td>
      <td class="px-6 py-4"><span class="status-badge bg-sky-100 text-sky-700">Approved for Payment</span></td>
      <td class="px-6 py-4 whitespace-nowrap">
        <button class="collect-payment-btn inline-flex items-center rounded-full bg-blue-100 px-3 py-1 text-xs font-semibold text-blue-700 transition hover:bg-blue-200" data-id="${escapeHtml(String(reservation.res_id ?? ''))}">Collect Payment</button>
      </td>
    </tr>
  `).join('');
}

async function loadPaymentCollectionData() {
  const tbody = document.getElementById('paymentCollectionTableBody');
  if (!tbody) return;

  try {
    const [reservations, facilities, addons] = await Promise.all([
  requestJson('/api/reservations'),
  requestJson('/api/facilities'),
  fetchAddonCatalog({ activeOnly: false }),
]);

paymentState.reservations = Array.isArray(reservations) ? reservations : [];
paymentState.facilities = Array.isArray(facilities) ? facilities : [];
paymentState.addons = Array.isArray(addons) ? addons : [];

    renderPaymentCollectionTable();
  } catch (error) {
    console.error('Failed to load payment collection data:', error);
    tbody.innerHTML = `
      <tr>
        <td colspan="10" class="px-6 py-10 text-center text-sm text-rose-600">Unable to load payment collection records.</td>
      </tr>
    `;
  }
}

async function confirmPayment() {
  if (!paymentState.selectedReservation) return;

  const receiptDigits = sanitizeReceiptDigits(document.getElementById('paymentReceiptNumber')?.value);
  const receiptNumber = receiptDigits ? `OR-${receiptDigits}` : '';
  const amountPaid = parseMoney(document.getElementById('paymentAmountPaid')?.value);
  const paymentDate = document.getElementById('paymentDate')?.value;
  const collectorName = document.getElementById('paymentCollectorName')?.value.trim();

const addonIds = collectSelectedAddonIds('paymentAddonsList');

const selectedAddons = paymentState.addons.filter((addon) =>
  addonIds.includes(String(addon.addon_id))
);

const addonDetails = selectedAddons.map(addon => ({
  name: addon.addon_name || addon.name,
  price: Number(addon.addon_rate || 0)
}));

const facilityFee = getFacilityFee(paymentState.selectedReservation);
const addonTotal = selectedAddons.reduce((sum, addon) => sum + (Number(addon.addon_rate) || 0), 0);
const totalDue = facilityFee + addonTotal;
const gymBreakdown = getGymnasiumBreakdown(paymentState.selectedReservation);
const gymFeeDetailsPayload = buildGymFeeDetailsPayload(gymBreakdown);

  if (!canEditReceiptNumber()) {
    alert('Only the Collecting Officer or Super Admin can enter the Official Receipt number.');
    return;
  }

  if (!receiptDigits) {
    alert('Please enter the Official Receipt number using digits only.');
    return;
  }

  if (!paymentDate || !collectorName) {
    alert('Please complete the payment information fields.');
    return;
  }

  if (amountPaid < totalDue) {
    alert('Amount paid must be equal to or greater than the total amount due.');
    return;
  }

  const paymentRecord = {
  reservation_id: paymentState.selectedReservation.res_id,
  control_number: getReservationControlNumber(paymentState.selectedReservation),
  full_name: paymentState.selectedReservation.res_fullname ?? '',
  contact_number: getReservationContact(paymentState.selectedReservation),
  facility: getReservationFacilityName(paymentState.selectedReservation),
  purpose: paymentState.selectedReservation.purpose ?? '',
  date_of_use: paymentState.selectedReservation.date_of_use ?? paymentState.selectedReservation.reservation_date ?? '',
  end_date_of_use: paymentState.selectedReservation.end_date_of_use ?? paymentState.selectedReservation.date_of_use ?? paymentState.selectedReservation.reservation_date ?? '',
  start_time: paymentState.selectedReservation.start_time ?? '',
  end_time: paymentState.selectedReservation.end_time ?? '',

  facility_fee: facilityFee,
  addon_fee_total: addonTotal,
  total_amount_due: totalDue,
  gym_fee_details: gymFeeDetailsPayload,

 selected_addons: addonDetails,

  official_receipt_number: receiptNumber,
  amount_paid: amountPaid,
  payment_date: paymentDate,
  collector_name: collectorName,
  created_at: new Date().toISOString(),
};

await savePaymentRecord(paymentRecord);
saveAddonSelection(paymentState.selectedReservation, addonIds);
await updateReservationStatus(paymentState.selectedReservation, gymFeeDetailsPayload);

alert('Payment confirmed successfully.');

printReceipt(paymentRecord);

closePaymentModal();
await loadPaymentCollectionData();
}
function numberToWords(num) {

    const ones = [
        '', 'ONE', 'TWO', 'THREE', 'FOUR',
        'FIVE', 'SIX', 'SEVEN', 'EIGHT', 'NINE',
        'TEN', 'ELEVEN', 'TWELVE', 'THIRTEEN',
        'FOURTEEN', 'FIFTEEN', 'SIXTEEN',
        'SEVENTEEN', 'EIGHTEEN', 'NINETEEN'
    ];

    const tens = [
        '', '', 'TWENTY', 'THIRTY', 'FORTY',
        'FIFTY', 'SIXTY', 'SEVENTY', 'EIGHTY', 'NINETY'
    ];

    if (num === 0) return 'ZERO';

    if (num < 20) return ones[num];

    if (num < 100) {
        return tens[Math.floor(num / 10)] +
            (num % 10 ? ' ' + ones[num % 10] : '');
    }

    if (num < 1000) {
        return ones[Math.floor(num / 100)] +
            ' HUNDRED' +
            (num % 100 ? ' ' + numberToWords(num % 100) : '');
    }

    if (num < 1000000) {
        return numberToWords(Math.floor(num / 1000)) +
            ' THOUSAND' +
            (num % 1000 ? ' ' + numberToWords(num % 1000) : '');
    }

    if (num < 1000000000) {
        return numberToWords(Math.floor(num / 1000000)) +
            ' MILLION' +
            (num % 1000000 ? ' ' + numberToWords(num % 1000000) : '');
    }

    return '';
}

export function printReceipt(payment) {

  if (window.LguReceipt) {
    window.LguReceipt.openForPayment(payment);
    return;
  }

  console.log("PRINT RECEIPT:", payment);
  console.log("SELECTED ADDONS:", payment.selected_addons);

let addonList = [];

if (Array.isArray(payment.selected_addons)) {

    addonList = payment.selected_addons;

} else if (typeof payment.selected_addons === 'string') {

    try {

        addonList = JSON.parse(payment.selected_addons);

    } catch {

        addonList = payment.selected_addons
            .split('<br>')
            .map(item => {

                const parts = item.split(' - ₱');

                return {
                    name: parts[0],
                    price: Number(parts[1] || 0)
                };

            });

    }

}

const addonText = addonList
  .map(a => a.name)
  .join('<br>');

const addonAmounts = addonList
  .map(a => Number(a.price).toFixed(2))
  .join('<br>');

const formattedDate = new Date(payment.payment_date).toLocaleDateString('en-US', {
  year: 'numeric',
  month: 'long',
  day: 'numeric'
});

  console.log("Original payment_date:", payment.payment_date);
  console.log("Formatted date:", formattedDate);

  console.log("FACILITY FEE:", payment.facility_fee);
  console.log("PAYMENT:", payment);

  const printWindow = window.open('', '_blank');

  console.log("printWindow =", printWindow);

  if (!printWindow) {
    alert("Popup blocked! Please allow popups.");
    return;
  }

  printWindow.document.write(`

  <html>
  <head>
    <title>Official Receipt</title>

    <style>

      body{
        margin:0;
        font-family: Arial, sans-serif;
      }

.receipt{
    position:relative;
    width:800px;
    height:1100px;
    margin:auto;
}

      .field{
        position:absolute;
        font-size:14px;
      }

      /* DATE */
      .date{
        top:145px;
        left:150px;
      }

      /* OR NUMBER */
      .orno{
        top:145px;
        left:470px;
        font-weight:bold;
      }

      /* PAYOR */
      .payor{
        top:205px;
        left:120px;
        width:420px;
      }

      /* NATURE OF COLLECTION */
      .nature{
        top:285px;
        left:120px;
        width:250px;
      }

      /* ACCOUNT CODE */
      .account{
        top:285px;
        left:390px;
      }

      /* AMOUNT */
      .amount{
        top:285px;
        left:560px;
      }

      /* TOTAL */
      .total{
        top:610px;
        left:560px;
        font-weight:bold;
      }

      /* AMOUNT IN WORDS */
      .words{
        top:650px;
        left:220px;
        width:400px;
      }

      /* COLLECTING OFFICER */
      .collector{
        top:910px;
        left:500px;
        text-align:center;
      }

@media print{

    @page{
        size:108mm 203mm;
        margin:0;
    }

    html,
    body{
        margin:0;
        padding:0;
        width:108mm;
        height:203mm;
        overflow:hidden;
    }

    .receipt{
        position:relative;
        width:800px;
        height:1100px;

        transform:scale(0.60);
        transform-origin:top left;
    }

}

    </style>
  </head>

  <body>

    <div class="receipt">

      <div class="field date">
        ${formattedDate}
      </div>

      <div class="field orno">
        ${formatReceiptNumber(payment.or_number || payment.official_receipt_number) || '—'}
      </div>

<div class="field payor">
  ${payment.res_fullname || payment.full_name}
</div>

<div class="field nature">
  ${payment.res_facility || payment.facility}<br>
  ${addonText}
</div>

<div class="field account">
  -
</div>

<div class="field amount">
  ${Number(payment.facility_fee).toFixed(2)}<br>
  ${addonAmounts}
</div>

      <div class="field total">
        ${Number(payment.amount_paid).toFixed(2)}
      </div>

<div class="field words">
  ${numberToWords(parseInt(payment.amount_paid))} PESOS ONLY
</div>

      <div class="field collector">
        ${payment.collector_name}
      </div>

    </div>

    <script>
      window.onload = function(){
        window.print();
      }
    </script>

  </body>
  </html>
  `);

  printWindow.document.close();
}

function bindPaymentModalControls() {
  const modal = getPaymentModal();
  const closeBtn = document.getElementById('closePaymentModalBtn');
  const cancelBtn = document.getElementById('cancelPaymentBtn');
  const confirmBtn = document.getElementById('confirmPaymentBtn');

  if (modal && !modal.dataset.bound) {
    modal.dataset.bound = 'true';
    modal.addEventListener('click', (event) => {
      if (event.target === modal) closePaymentModal();
    });
  }

  if (closeBtn && !closeBtn.dataset.bound) {
    closeBtn.dataset.bound = 'true';
    closeBtn.addEventListener('click', closePaymentModal);
  }

  if (cancelBtn && !cancelBtn.dataset.bound) {
    cancelBtn.dataset.bound = 'true';
    cancelBtn.addEventListener('click', closePaymentModal);
  }

  if (confirmBtn && !confirmBtn.dataset.bound) {
    confirmBtn.dataset.bound = 'true';
    confirmBtn.addEventListener('click', () => {
      void confirmPayment();
    });
  }

  if (modal && !modal.dataset.addonChangeBound) {
    modal.dataset.addonChangeBound = 'true';
    modal.addEventListener('change', (event) => {
      if (event.target.closest('#paymentAddonsList')) {
        refreshPaymentTotals();
      }
    });
  }

  if (!window.__paymentModalEscapeBound) {
    window.__paymentModalEscapeBound = true;
    window.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') closePaymentModal();
    });
  }
}

function handlePaymentClicks(event) {
  const button = event.target.closest('.collect-payment-btn');
  if (!button) return;

  const reservation = paymentState.reservations.find((item) => String(item.res_id) === String(button.dataset.id));
  if (!reservation) return;

  openPaymentModal(reservation);
}

export function initPaymentCollectionPage() {
  if (!document.getElementById('paymentCollectionTableBody')) return;

  const searchInput = document.getElementById('paymentSearch');
  if (searchInput) {
    searchInput.value = '';
    paymentState.search = '';
    if (!searchInput.dataset.bound) {
      searchInput.dataset.bound = 'true';
      searchInput.addEventListener('input', () => {
        paymentState.search = searchInput.value;
        renderPaymentCollectionTable();
      });
    }
  }

  loadPaymentCollectionData();
  bindPaymentModalControls();

  document.removeEventListener('click', handlePaymentClicks);
  document.addEventListener('click', handlePaymentClicks);

  const paymentDate = document.getElementById('paymentDate');
  if (paymentDate && !paymentDate.value) {
    paymentDate.value = new Date().toISOString().slice(0, 10);
  }

 const collectorInput = document.getElementById('paymentCollectorName');

if (collectorInput) {
  collectorInput.value = localStorage.getItem('name') || '';
  collectorInput.readOnly = true;
}

  const receiptInput = document.getElementById('paymentReceiptNumber');
  if (receiptInput) {
    applyReceiptNumberAccess();
    if (!receiptInput.dataset.digitsBound) {
      receiptInput.dataset.digitsBound = 'true';
      receiptInput.addEventListener('input', () => {
        const digits = sanitizeReceiptDigits(receiptInput.value);
        if (receiptInput.value !== digits) receiptInput.value = digits;
      });
    }
  }
}