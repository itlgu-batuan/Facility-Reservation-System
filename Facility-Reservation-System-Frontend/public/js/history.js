import { escapeHtml } from './utils.js';
import { printReceipt } from './paymentCollection.js';

const API_BASE = window.API_BASE || window.location.origin;

async function fetchHistory() {
  const response = await fetch(`${API_BASE}/api/history`);

  if (!response.ok) {
    throw new Error('Failed to load history');
  }

  return await response.json();
}

function formatMoney(value) {
  const amount = Number(value) || 0;

  return new Intl.NumberFormat('en-PH', {
    style: 'currency',
    currency: 'PHP',
    minimumFractionDigits: 2
  }).format(amount);
}

function formatDate(dateString) {
  if (!dateString) return '—';

  const date = new Date(dateString);

  return date.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric'
  });
}

function formatDateRange(record) {
  const start = record.date_of_use;
  const end = record.end_date_of_use;
  if (end && end !== start) return `${formatDate(start)} → ${formatDate(end)}`;
  return formatDate(start);
}

function getStatusBadge(status) {
  const value = String(status || '').toLowerCase();

  if (value === 'completed') {
    return `
      <span class="inline-flex px-3 py-1 text-xs font-semibold rounded-full bg-green-100 text-green-700">
        Completed
      </span>
    `;
  }

  if (value === 'cancelled') {
    return `
      <span class="inline-flex px-3 py-1 text-xs font-semibold rounded-full bg-red-100 text-red-700">
        Cancelled
      </span>
    `;
  }

  return `
    <span class="inline-flex px-3 py-1 text-xs font-semibold rounded-full bg-gray-100 text-gray-700">
      ${escapeHtml(status)}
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

async function loadHistory() {
  const tbody = document.getElementById('historyTableBody');

  if (!tbody) return;

  try {
    const records = await fetchHistory();
   console.log(records[0]);

    if (!Array.isArray(records) || records.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="8" class="px-6 py-10 text-center text-slate-500">
            No history records found.
          </td>
        </tr>
      `;
      return;
    }

    tbody.innerHTML = records.map(record => `
      <tr class="hover:bg-slate-50">
        <td class="px-6 py-4">
          ${escapeHtml(record.control_number || '—')}
        </td>

        <td class="px-6 py-4">
          ${escapeHtml(record.res_fullname || '—')}
        </td>

        <td class="px-6 py-4">
          ${escapeHtml(record.res_facility || '—')}
        </td>

        <td class="px-6 py-4">
          ${formatDateRange(record)}
        </td>

        <td class="px-6 py-4 font-medium">
          ${isFreeRecord(record) ? '<span class="inline-flex items-center rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-wide text-emerald-700 ring-1 ring-inset ring-emerald-200">Package Free</span>' : formatMoney(record.amount_paid)}
        </td>

        <td class="px-6 py-4">
          ${isFreeRecord(record) ? escapeHtml([record.free_category, record.free_reason].filter(Boolean).join(' · ') || 'Package Free') : escapeHtml(record.collector_name || '—')}
        </td>

<td class="px-6 py-4">
  ${getStatusBadge(record.display_status)}
</td>

<td class="px-6 py-4">
  ${record.payment_id ? `
  <button
    type="button"
    class="receipt-btn inline-flex items-center rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200 hover:bg-emerald-100 transition"
    onclick="reprintReceipt(${record.payment_id})"
    title="Open Letter-size Mayor's Permit & Receipt">
    Receipt
  </button>` : isFreeRecord(record) ? '<span class="text-xs font-semibold text-emerald-700">Package Free</span>' : '<span class="text-xs font-medium text-slate-400">No payment</span>'}
</td>
      </tr>
    `).join('');

  } catch (error) {
    console.error(error);

    tbody.innerHTML = `
      <tr>
        <td colspan="8" class="px-6 py-10 text-center text-red-600">
          Failed to load history records.
        </td>
      </tr>
    `;
  }
}

export function initHistoryPage() {
  const tbody = document.getElementById('historyTableBody');
  const searchInput = document.getElementById('historySearch');

  if (!tbody) return;

  loadHistory();

  // ✅ SEARCH FEATURE (ADD HERE)
  if (searchInput) {
    searchInput.addEventListener('input', () => {
      const keyword = searchInput.value.toLowerCase();
      const rows = tbody.querySelectorAll('tr');

      rows.forEach(row => {
        const text = row.innerText.toLowerCase();

        if (text.includes(keyword)) {
          row.style.display = '';
        } else {
          row.style.display = 'none';
        }
      });
    });
  }
}

window.reprintReceipt = async function(paymentId) {

  console.log("CLICKED ID:", paymentId);

  if (!paymentId) {
    alert("Walay payment ID!");
    return;
  }

  const res = await fetch(`${window.API_BASE}/api/payments/${paymentId}`);

  console.log("STATUS:", res.status);

  const data = await res.json();

  console.log("DATA:", data);

  printReceipt(data);
};

document.addEventListener('DOMContentLoaded', initHistoryPage);