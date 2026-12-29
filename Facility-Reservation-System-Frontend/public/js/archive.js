import { escapeHtml, formatDateOnly, showToast } from './utils.js';
import { formatPeso, parseGymFeeDetails } from './gymnasiumFees.js?v=20261229-06';

const API_BASE = window.API_BASE || window.location.origin;

function formatTimestamp(ts) {
  if (!ts) return '—';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-PH', {
    month: 'short', day: 'numeric', year: 'numeric',
    hour: 'numeric', minute: '2-digit', hour12: true,
  });
}

function formatTime12(timeStr) {
  if (!timeStr) return '—';
  const parts = String(timeStr).split(':').map(Number);
  if (Number.isNaN(parts[0])) return escapeHtml(timeStr);
  const h = parts[0], min = parts[1] || 0;
  const suffix = h >= 12 ? 'PM' : 'AM';
  return `${h % 12 || 12}:${String(min).padStart(2, '0')} ${suffix}`;
}

function formatDateRange(r) {
  const start = formatDateOnly(r.date_of_use || '');
  const end = r.end_date_of_use ? formatDateOnly(r.end_date_of_use) : '';
  return end && end !== start ? `${start} → ${end}` : start;
}

function renderFee(r) {
  const isFree = r?.is_free === true || r?.is_free === 1 || String(r?.is_free ?? '').trim().toLowerCase() === '1' || String(r?.is_free ?? '').trim().toLowerCase() === 'true';
  const parsed = parseGymFeeDetails(r.gym_fee_details);
  let total = Number(r.total_fee ?? parsed?.totalFee ?? 0);
  if (isFree && !(total > 0) && parsed && !parsed.packageWaived) {
    total = (Number(parsed.standardTotal) || 0) + (Number(parsed.addonTotal) || 0) + (Number(parsed.operatorsTotal) || 0);
  }

  if (isFree) {
    const subtitle = [r.free_category, r.free_reason].filter(Boolean).join(' · ');
    return `
      <div class="whitespace-nowrap">
        <span class="text-sm font-bold text-slate-800">${escapeHtml(formatPeso(total))}</span>
        <span class="ml-1 inline-flex items-center rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-emerald-700 ring-1 ring-inset ring-emerald-200" title="${escapeHtml(subtitle)}">Package Free</span>
      </div>
    `;
  }

  return total > 0
    ? `<span class="text-sm font-bold text-slate-800">${escapeHtml(formatPeso(total))}</span>`
    : '<span class="text-xs text-slate-400">—</span>';
}

async function loadArchive() {
  const tbody = document.getElementById('archiveTableBody');
  if (!tbody) return;
  try {
    const res = await fetch(`${API_BASE}/api/reservations?status=archived`);
    if (!res.ok) throw new Error(`Failed to load archive: ${res.status}`);
    const rows = await res.json();
    const items = Array.isArray(rows) ? rows : [];
    if (!items.length) {
      tbody.innerHTML = `<tr><td colspan="11" class="px-6 py-12 text-center text-sm text-slate-500">No archived reservations yet. Use Archive on a reservation and it will be stored here safely.</td></tr>`;
      return;
    }
    tbody.innerHTML = items.map((r) => `
      <tr class="table-row">
        <td class="px-5 py-3.5 text-sm font-bold text-slate-700 whitespace-nowrap">#${escapeHtml(r.res_id)}</td>
        <td class="px-5 py-3.5 text-xs text-slate-500 whitespace-nowrap">${escapeHtml(formatTimestamp(r.archived_at))}</td>
        <td class="px-5 py-3.5 text-sm font-semibold text-slate-800 whitespace-nowrap">${escapeHtml(r.res_fullname || '')}</td>
        <td class="px-5 py-3.5 text-sm text-slate-600 whitespace-nowrap">${escapeHtml(r.contact || '—')}</td>
        <td class="px-5 py-3.5 text-sm text-slate-600 whitespace-nowrap">${escapeHtml(r.res_facility || '')}</td>
        <td class="px-5 py-3.5 text-sm text-slate-600 max-w-[200px] truncate" title="${escapeHtml(r.purpose || '')}">${escapeHtml(r.purpose || '—')}</td>
        <td class="px-5 py-3.5 text-sm text-slate-700 whitespace-nowrap">${escapeHtml(formatDateRange(r))}</td>
        <td class="px-5 py-3.5 text-sm text-slate-600 whitespace-nowrap">${formatTime12(r.start_time)} – ${formatTime12(r.end_time)}</td>
        <td class="px-5 py-3.5">${renderFee(r)}</td>
        <td class="px-5 py-3.5 text-xs font-mono font-semibold text-slate-600 whitespace-nowrap">${escapeHtml(r.control_number || '—')}</td>
        <td class="px-5 py-3.5 whitespace-nowrap">
          <div class="flex items-center gap-2">
            <button type="button" class="restore-btn inline-flex items-center rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200 hover:bg-emerald-100 transition" data-id="${r.res_id}">Restore</button>
            <button type="button" class="perm-delete-btn inline-flex items-center rounded-lg bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 ring-1 ring-inset ring-rose-200 hover:bg-rose-100 transition" data-id="${r.res_id}">Delete</button>
          </div>
        </td>
      </tr>`).join('');
  } catch (err) {
    console.error(err);
    tbody.innerHTML = `<tr><td colspan="11" class="px-6 py-10 text-center text-sm text-rose-600">Unable to load archived reservations. Please check if the backend server is running.</td></tr>`;
  }
}

async function restoreReservation(id) {
  const res = await fetch(`${API_BASE}/api/reservations/${id}/restore`, { method: 'PUT' });
  const result = await res.json().catch(() => ({}));
  if (res.ok && result.success !== false) {
    showToast('Reservation restored.', 'success');
    loadArchive();
  } else {
    showToast(result.message || 'Failed to restore reservation.', 'error');
  }
}

async function deletePermanently(id) {
  if (!confirm('Permanently delete this archived reservation? This cannot be undone.')) return;
  const res = await fetch(`${API_BASE}/api/reservations/${id}`, { method: 'DELETE' });
  const result = await res.json().catch(() => ({}));
  if (res.ok && result.success !== false) {
    showToast('Archived reservation deleted permanently.', 'success');
    loadArchive();
  } else {
    showToast(result.message || 'Failed to delete reservation.', 'error');
  }
}

export function initArchivePage() {
  const tbody = document.getElementById('archiveTableBody');
  if (!tbody) return;
  loadArchive();

  tbody.addEventListener('click', (e) => {
    const restoreBtn = e.target.closest('.restore-btn');
    if (restoreBtn) { restoreReservation(restoreBtn.dataset.id); return; }
    const deleteBtn = e.target.closest('.perm-delete-btn');
    if (deleteBtn) { deletePermanently(deleteBtn.dataset.id); }
  });

  const search = document.getElementById('archiveSearch');
  search?.addEventListener('input', () => {
    const q = search.value.toLowerCase();
    tbody.querySelectorAll('tr').forEach((row) => {
      row.style.display = row.innerText.toLowerCase().includes(q) ? '' : 'none';
    });
  });
}

document.addEventListener('DOMContentLoaded', initArchivePage);
