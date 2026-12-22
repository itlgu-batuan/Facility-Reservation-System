import { escapeHtml } from './utils.js';

const API_BASE = (window.API_BASE || window.location.origin) + '/api';

let gymnasiumUsers = [];

async function fetchGymnasiumUsers() {
  const response = await fetch(`${API_BASE}/users/role/gymnasium`);

  if (!response.ok) {
    throw new Error('Failed to load gymnasium users');
  }

  const users = await response.json();
  return Array.isArray(users) ? users : [];
}

function formatDate(dateString) {
  if (!dateString) return '—';

  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) return '—';

  return date.toLocaleDateString('en-US', {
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
        <td colspan="5" class="px-6 py-10 text-center text-slate-500">
          No gymnasium users found.
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = users
    .map((user, index) => `
      <tr class="hover:bg-slate-50">
        <td class="px-6 py-4 text-sm font-bold text-slate-500">#${index + 1}</td>
        <td class="px-6 py-4">
          <div class="flex items-center gap-3">
            <span class="relative inline-flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-emerald-600 text-xs font-extrabold text-white shadow-sm">
              <span>${escapeHtml(getInitials(user.user_fullname))}</span>
              <img src="${API_BASE}/users/${escapeHtml(user.user_id)}/profile-picture" alt="" loading="lazy" class="absolute inset-0 h-full w-full object-cover" onerror="this.remove()">
            </span>
            <span class="text-sm font-semibold text-slate-800">${escapeHtml(user.user_fullname || '—')}</span>
          </div>
        </td>
        <td class="px-6 py-4 text-sm font-mono text-slate-600">${escapeHtml(user.user_name || '—')}</td>
        <td class="px-6 py-4">
          <span class="status-badge bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200">Gymnasium User</span>
        </td>
        <td class="px-6 py-4 text-sm text-slate-600 whitespace-nowrap">${escapeHtml(formatDate(user.created_at))}</td>
      </tr>
    `)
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
    [user.user_fullname, user.user_name].join(' ').toLowerCase().includes(keyword)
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
        <td colspan="5" class="px-6 py-10 text-center text-red-600">
          Failed to load gymnasium users.
        </td>
      </tr>
    `;
  }
}
