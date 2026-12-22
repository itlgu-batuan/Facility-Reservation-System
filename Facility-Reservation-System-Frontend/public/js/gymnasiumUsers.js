import { escapeHtml, getStatusClass } from './utils.js';
import { isGymnasiumFacility } from './gymnasiumFees.js';

const API_BASE = (window.API_BASE || window.location.origin) + '/api';

let gymnasiumUsers = [];

async function fetchJsonList(url) {
  try {
    const response = await fetch(url);
    if (!response.ok) return [];
    const data = await response.json();
    return Array.isArray(data) ? data : [];
  } catch (error) {
    console.error(error);
    return [];
  }
}

function getNormalizedKey(name, contact) {
  const normalizedName = String(name || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
  const normalizedContact = String(contact || '').replace(/\D/g, '');
  return `${normalizedName}|${normalizedContact}`;
}

function getRecordDate(record) {
  return String(record.end_date_of_use || record.date_of_use || record.reservation_date || '').slice(0, 10);
}

function getRecordStatus(record) {
  return String(record.reservation_status ?? record.status ?? record.display_status ?? '')
    .trim()
    .toLowerCase();
}

function getStatusInfo(status) {
  if (status === 'completed') return { key: 'completed', label: 'Completed' };
  if (status === 'confirmed' || status === 'approved') return { key: 'confirmed', label: 'Confirmed' };
  if (status === 'pending') return { key: 'pending', label: 'Pending' };
  if (status === 'approved for payment') return { key: 'approved for payment', label: 'Approved for Payment' };
  if (status === 'archived') return { key: 'archived', label: 'Archived' };
  if (status === 'cancelled' || status === 'canceled' || status === 'rejected') {
    return { key: 'cancelled', label: 'Cancelled' };
  }
  if (!status) return { key: '', label: '—' };
  return { key: status, label: status.charAt(0).toUpperCase() + status.slice(1) };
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

function getInitials(name) {
  return (
    String(name || '')
      .split(' ')
      .filter(Boolean)
      .map((part) => part[0])
      .join('')
      .toUpperCase()
      .slice(0, 2) || 'GU'
  );
}

async function fetchGymnasiumUsers() {
  const [active, history, archived] = await Promise.all([
    fetchJsonList(`${API_BASE}/reservations`),
    fetchJsonList(`${API_BASE}/history`),
    fetchJsonList(`${API_BASE}/reservations?status=archived`),
  ]);

  const uniqueReservations = new Map();

  [...active, ...history, ...archived].forEach((record) => {
    if (!isGymnasiumFacility(record.res_facility)) return;

    const recordKey =
      record.res_id != null
        ? `id:${record.res_id}`
        : `raw:${record.res_fullname}|${record.date_of_use}|${record.start_time}`;

    if (!uniqueReservations.has(recordKey)) {
      uniqueReservations.set(recordKey, record);
    }
  });

  const users = new Map();

  uniqueReservations.forEach((record) => {
    const name = String(record.res_fullname || '').trim();
    if (!name) return;

    const contact = String(record.contact || '').trim();
    const key = getNormalizedKey(name, contact);
    const date = getRecordDate(record);
    const status = getRecordStatus(record);

    const existing = users.get(key);
    if (!existing) {
      users.set(key, {
        name,
        contact,
        count: 1,
        lastDate: date,
        lastStatus: status,
      });
      return;
    }

    existing.count += 1;
    if (!existing.contact && contact) existing.contact = contact;
    if (date && (!existing.lastDate || date > existing.lastDate)) {
      existing.lastDate = date;
      existing.lastStatus = status;
    }
  });

  return Array.from(users.values()).sort((left, right) => {
    if (left.lastDate !== right.lastDate) {
      return String(right.lastDate || '').localeCompare(String(left.lastDate || ''));
    }
    return left.name.localeCompare(right.name);
  });
}

function renderUserRows(users) {
  const tbody = document.getElementById('gymnasiumUsersTableBody');
  const countEl = document.getElementById('gymnasiumUsersCount');

  if (!tbody) return;

  if (countEl) {
    countEl.textContent = `${users.length} user${users.length === 1 ? '' : 's'}`;
  }

  if (users.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="6" class="px-6 py-10 text-center text-slate-500">
          No gymnasium users found.
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = users
    .map((user, index) => {
      const statusInfo = getStatusInfo(user.lastStatus);

      return `
        <tr class="hover:bg-slate-50">
          <td class="px-6 py-4 text-sm font-bold text-slate-500">#${index + 1}</td>
          <td class="px-6 py-4">
            <div class="flex items-center gap-3">
              <span class="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-xs font-extrabold text-white shadow-sm">
                ${escapeHtml(getInitials(user.name))}
              </span>
              <span class="text-sm font-semibold text-slate-800">${escapeHtml(user.name)}</span>
            </div>
          </td>
          <td class="px-6 py-4 text-sm text-slate-600">${escapeHtml(user.contact || '—')}</td>
          <td class="px-6 py-4 text-sm font-semibold text-slate-800">${user.count}</td>
          <td class="px-6 py-4 text-sm text-slate-600 whitespace-nowrap">${escapeHtml(formatDate(user.lastDate))}</td>
          <td class="px-6 py-4">
            <span class="${getStatusClass(statusInfo.key)}">${escapeHtml(statusInfo.label)}</span>
          </td>
        </tr>
      `;
    })
    .join('');
}

function applySearch() {
  const searchInput = document.getElementById('gymnasiumUsersSearch');
  const keyword = String(searchInput?.value || '').trim().toLowerCase();

  if (!keyword) {
    renderUserRows(gymnasiumUsers);
    return;
  }

  const filtered = gymnasiumUsers.filter((user) =>
    [user.name, user.contact].join(' ').toLowerCase().includes(keyword)
  );

  renderUserRows(filtered);
}

export async function initGymnasiumUsersPage() {
  const tbody = document.getElementById('gymnasiumUsersTableBody');
  if (!tbody) return;

  const searchInput = document.getElementById('gymnasiumUsersSearch');
  if (searchInput) {
    searchInput.value = '';
    searchInput.addEventListener('input', applySearch);
  }

  try {
    gymnasiumUsers = await fetchGymnasiumUsers();
    applySearch();
  } catch (error) {
    console.error(error);
    gymnasiumUsers = [];
    tbody.innerHTML = `
      <tr>
        <td colspan="6" class="px-6 py-10 text-center text-red-600">
          Failed to load gymnasium users.
        </td>
      </tr>
    `;
  }
}
