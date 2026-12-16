import { closeModal, escapeHtml, getStatusClass, openModal, showToast } from './utils.js';

const facilityState = {
  search: '',
  status: 'all',
};

function formatPeso(value) {
  return new Intl.NumberFormat('en-PH', {
    style: 'currency',
    currency: 'PHP',
    minimumFractionDigits: 2,
  }).format(Number(value) || 0);
}

export async function renderFacilitiesTable() {
  const tbody = document.getElementById('facilitiesTableBody');
  if (!tbody) return;

  try {
    const res = await fetch('http://' + window.location.hostname + ':3001/api/facilities');
    const facilities = await res.json();
    const list = Array.isArray(facilities) ? facilities : [];

    const filtered = list.filter((f) => {
      const matchesSearch = [f.fac_id, f.fac_name, f.fac_cost]
        .join(' ')
        .toLowerCase()
        .includes(facilityState.search.toLowerCase());

      const matchesStatus =
        facilityState.status === 'all' ||
        String(f.fac_status || '').toLowerCase() === facilityState.status.toLowerCase();

      return matchesSearch && matchesStatus;
    });

    if (filtered.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="5" class="px-6 py-12 text-center text-sm text-slate-500">
            No facilities found. Click "+ Add Facility" to register one.
          </td>
        </tr>
      `;
      return;
    }

    tbody.innerHTML = filtered
      .map((f) => `
        <tr class="table-row">
          <td class="px-6 py-4 text-sm font-bold text-slate-700">#${escapeHtml(f.fac_id)}</td>
          <td class="px-6 py-4 text-sm font-semibold text-slate-800">${escapeHtml(f.fac_name)}</td>
          <td class="px-6 py-4 text-sm font-semibold text-slate-700">${escapeHtml(formatPeso(f.fac_cost))}</td>
          <td class="px-6 py-4">
            <span class="${getStatusClass(f.fac_status || '')}">
              ${escapeHtml(f.fac_status === 'UnderMaintenance' ? 'Under Maintenance' : f.fac_status || '')}
            </span>
          </td>
          <td class="px-6 py-4 whitespace-nowrap">
            <div class="flex items-center gap-2">
              <button
                class="edit-facility inline-flex items-center rounded-lg bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 ring-1 ring-inset ring-blue-200 hover:bg-blue-100 transition"
                data-id="${f.fac_id}">
                Edit
              </button>
              <button
                class="delete-facility inline-flex items-center rounded-lg bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 ring-1 ring-inset ring-rose-200 hover:bg-rose-100 transition"
                data-id="${f.fac_id}">
                Delete
              </button>
            </div>
          </td>
        </tr>
      `)
      .join('');
  } catch (err) {
    console.error(err);
    tbody.innerHTML = `
      <tr>
        <td colspan="5" class="px-6 py-10 text-center text-sm text-rose-600">Error loading facilities.</td>
      </tr>
    `;
  }
}

function resetFacilityForm() {
  window.editingFacilityId = null;
  const title = document.getElementById('facilityModalTitle');
  if (title) title.textContent = 'Add New Facility';

  const nameEl = document.getElementById('newFacilityName');
  const costEl = document.getElementById('newFacilityCost');
  const statusEl = document.getElementById('newFacilityStatus');
  if (nameEl) nameEl.value = '';
  if (costEl) costEl.value = '';
  if (statusEl) statusEl.value = 'Available';
}

export function initFacilityModal() {
  const addBtn = document.getElementById('addFacilityBtn');
  const modal = document.getElementById('addFacilityModal');
  const closeBtn = document.getElementById('closeFacilityModalBtn');
  const cancelBtn = document.getElementById('cancelFacilityBtn');
  const saveBtn = document.getElementById('saveFacilityBtn');

  if (!addBtn || !modal) return;

  const close = () => {
    closeModal(modal);
    resetFacilityForm();
  };

  addBtn.addEventListener('click', () => {
    resetFacilityForm();
    openModal(modal);
  });
  closeBtn?.addEventListener('click', close);
  cancelBtn?.addEventListener('click', close);

  modal.addEventListener('click', (e) => {
    if (e.target === modal) close();
  });

  saveBtn?.addEventListener('click', async () => {
    const name = document.getElementById('newFacilityName')?.value.trim();
    const cost = document.getElementById('newFacilityCost')?.value.trim();
    const status = document.getElementById('newFacilityStatus')?.value || 'Available';

    if (!name || !cost) {
      showToast('Please enter both facility name and cost.', 'error');
      return;
    }

    try {
      let res;

      if (window.editingFacilityId) {
        res = await fetch(`http://${window.location.hostname}:3001/api/facilities/${window.editingFacilityId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fac_name: name,
            fac_cost: cost,
            fac_status: status,
          }),
        });
        window.editingFacilityId = null;
      } else {
        res = await fetch('http://' + window.location.hostname + ':3001/api/facilities', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fac_name: name,
            fac_cost: cost,
            fac_status: status,
          }),
        });
      }

      const data = await res.json();

      if (data.success) {
        showToast('Facility saved successfully.', 'success');
        close();
        renderFacilitiesTable();
      } else {
        showToast(data.message || 'Failed to save facility.', 'error');
      }
    } catch (err) {
      console.error(err);
      showToast('Server error while saving facility.', 'error');
    }
  });
}

async function deleteFacility(id) {
  const ok = confirm('Delete this facility?');
  if (!ok) return;

  try {
    await fetch(`http://${window.location.hostname}:3001/api/facilities/${id}`, {
      method: 'DELETE',
    });
    showToast('Facility deleted.', 'success');
    renderFacilitiesTable();
  } catch (err) {
    console.error(err);
    showToast('Failed to delete facility.', 'error');
  }
}

async function editFacility(id) {
  const res = await fetch(`http://${window.location.hostname}:3001/api/facilities/${id}`);
  const f = await res.json();

  const title = document.getElementById('facilityModalTitle');
  if (title) title.textContent = 'Edit Facility';

  document.getElementById('newFacilityName').value = f.fac_name ?? '';
  document.getElementById('newFacilityCost').value = f.fac_cost ?? '';
  document.getElementById('newFacilityStatus').value = f.fac_status ?? 'Available';

  openModal(document.getElementById('addFacilityModal'));
  window.editingFacilityId = id;
}

export function initFacilitiesPage() {
  if (!document.getElementById('facilitiesTableBody')) return;

  renderFacilitiesTable();
  initFacilityModal();

  const searchInput = document.getElementById('facilitySearch');
  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      facilityState.search = e.target.value;
      renderFacilitiesTable();
    });
  }

  const statusFilter = document.getElementById('facilityStatusFilter');
  if (statusFilter) {
    statusFilter.addEventListener('change', (e) => {
      facilityState.status = e.target.value;
      renderFacilitiesTable();
    });
  }

  document.removeEventListener('click', handleFacilityClicks);
  document.addEventListener('click', handleFacilityClicks);
}

function handleFacilityClicks(e) {
  const del = e.target.closest('.delete-facility');
  if (del) deleteFacility(del.dataset.id);

  const edit = e.target.closest('.edit-facility');
  if (edit) editFacility(edit.dataset.id);
}
