import { escapeHtml } from './utils.js';
import { isGymnasiumFacility } from './gymnasiumFees.js?v=20261229-07';

const API_BASE = window.API_BASE || window.location.origin;

let gymnasiumHistoryRecords = [];

async function fetchGymnasiumHistory() {
  const response = await fetch(`${API_BASE}/api/history`);

  if (!response.ok) {
    throw new Error('Failed to load gymnasium history');
  }

  const records = await response.json();
  if (!Array.isArray(records)) return [];

  return records.filter((record) => isGymnasiumFacility(record.res_facility));
}

function formatMoney(value) {
  const amount = Number(value) || 0;

  return new Intl.NumberFormat('en-PH', {
    style: 'currency',
    currency: 'PHP',
    minimumFractionDigits: 2,
  }).format(amount);
}

function formatDate(dateString) {
  if (!dateString) return '—';

  const [y, m, d] = String(dateString).slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return '—';

  return new Date(y, m - 1, d).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function formatDateRange(record) {
  const start = record.date_of_use;
  const end = record.end_date_of_use;
  if (end && end !== start) return `${formatDate(start)} → ${formatDate(end)}`;
  return formatDate(start);
}

function formatTime(time) {
  if (!time) return '—';

  const [h, m] = String(time).split(':');
  const hour = Number(h);
  if (Number.isNaN(hour)) return String(time);

  const minute = m || '00';
  const ampm = hour >= 12 ? 'PM' : 'AM';
  const formattedHour = hour % 12 || 12;

  return `${formattedHour}:${minute} ${ampm}`;
}

function formatTimeRange(record) {
  if (!record.start_time && !record.end_time) return '—';
  return `${formatTime(record.start_time)} - ${formatTime(record.end_time)}`;
}

function getStatusBadge(status) {
  const value = String(status || '').trim().toLowerCase();

  if (value === 'completed' || value === 'confirmed' || value === 'approved') {
    return `
      <span class="inline-flex px-3 py-1 text-xs font-semibold rounded-full bg-green-100 text-green-700">
        Completed
      </span>
    `;
  }

  if (value === 'cancelled' || value === 'canceled' || value === 'rejected') {
    return `
      <span class="inline-flex px-3 py-1 text-xs font-semibold rounded-full bg-red-100 text-red-700">
        Cancelled
      </span>
    `;
  }

  return `
    <span class="inline-flex px-3 py-1 text-xs font-semibold rounded-full bg-gray-100 text-gray-700">
      ${escapeHtml(status || '—')}
    </span>
  `;
}

function parseFlag(value) {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value === 1;
  return ['1', 'true', 'yes', 'on'].includes(String(value ?? '').trim().toLowerCase());
}

function isFreeRecord(record) {
  return parseFlag(record?.is_free) && !(Number(record?.amount_paid) > 0);
}

function renderHistoryRows(records) {
  const tbody = document.getElementById('gymnasiumHistoryTableBody');
  const countEl = document.getElementById('gymnasiumHistoryCount');

  if (!tbody) return;

  if (countEl) {
    countEl.textContent = `${records.length} record${records.length === 1 ? '' : 's'}`;
  }

  if (records.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="6" class="px-6 py-10 text-center text-slate-500">
          No gymnasium history records found.
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = records
    .map((record) => {
      const contact = String(record.contact || '').trim();

      return `
        <tr class="hover:bg-slate-50">
          <td class="px-6 py-4 text-sm font-mono text-slate-600">
            ${escapeHtml(record.control_number || '—')}
          </td>
          <td class="px-6 py-4">
            <p class="text-sm font-semibold text-slate-800">${escapeHtml(record.res_fullname || '—')}</p>
            ${contact ? `<p class="mt-0.5 text-xs text-slate-500">${escapeHtml(contact)}</p>` : ''}
          </td>
          <td class="px-6 py-4 text-sm text-slate-600 whitespace-nowrap">
            ${escapeHtml(formatDateRange(record))}
          </td>
          <td class="px-6 py-4 text-sm text-slate-600 whitespace-nowrap">
            ${escapeHtml(formatTimeRange(record))}
          </td>
          <td class="px-6 py-4 text-sm font-medium text-slate-800 whitespace-nowrap">
            ${isFreeRecord(record) ? '<span class="inline-flex items-center rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-wide text-emerald-700 ring-1 ring-inset ring-emerald-200">Package Free</span>' : escapeHtml(formatMoney(record.amount_paid))}
          </td>
          <td class="px-6 py-4">
            ${getStatusBadge(record.display_status || record.reservation_status)}
          </td>
        </tr>
      `;
    })
    .join('');
}

function applySearch() {
  const searchInput = document.getElementById('gymnasiumHistorySearch');
  const keyword = String(searchInput?.value || '').trim().toLowerCase();

  if (!keyword) {
    renderHistoryRows(gymnasiumHistoryRecords);
    return;
  }

  const filtered = gymnasiumHistoryRecords.filter((record) =>
    [
      record.control_number,
      record.res_fullname,
      record.contact,
      record.res_facility,
      record.date_of_use,
      record.end_date_of_use,
      record.purpose,
      record.display_status,
    ]
      .join(' ')
      .toLowerCase()
      .includes(keyword)
  );

  renderHistoryRows(filtered);
}

export async function initGymnasiumHistoryPage() {
  const tbody = document.getElementById('gymnasiumHistoryTableBody');
  if (!tbody) return;

  const searchInput = document.getElementById('gymnasiumHistorySearch');
  if (searchInput) {
    searchInput.value = '';
    searchInput.addEventListener('input', applySearch);
  }

  try {
    gymnasiumHistoryRecords = await fetchGymnasiumHistory();
    applySearch();
  } catch (error) {
    console.error(error);
    gymnasiumHistoryRecords = [];
    tbody.innerHTML = `
      <tr>
        <td colspan="6" class="px-6 py-10 text-center text-red-600">
          Failed to load gymnasium history records.
        </td>
      </tr>
    `;
  }
}
