import { closeModal, escapeHtml, generatePassword, openModal, showToast } from './utils.js';

const userState = {
  search: '',
  status: 'all',
};

function getRoleBadgeClass(role) {
  const key = String(role || '').toLowerCase();
  if (key === 'super admin') {
    return 'status-badge bg-violet-50 text-violet-700 ring-1 ring-inset ring-violet-200';
  }
  if (key === 'admin') {
    return 'status-badge bg-blue-50 text-blue-700 ring-1 ring-inset ring-blue-200';
  }
  if (key === 'collecting officer') {
    return 'status-badge bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-200';
  }
  if (key === 'gymnasium user') {
    return 'status-badge bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200';
  }
  return 'status-badge bg-slate-100 text-slate-700 ring-1 ring-inset ring-slate-200';
}

function getInitials(name) {
  return (String(name || '')
    .split(' ')
    .filter(Boolean)
    .map((n) => n[0])
    .join('')
    .toUpperCase()
    .slice(0, 2)) || 'GU';
}

function initUserFilters() {
  const userSearch = document.getElementById('userSearch');
  const userStatusFilter = document.getElementById('userStatusFilter');

  if (userSearch) {
    userSearch.addEventListener('input', (event) => {
      userState.search = event.target.value;
      renderUsersTable();
    });
  }

  if (userStatusFilter) {
    userStatusFilter.addEventListener('change', (event) => {
      userState.status = event.target.value;
      renderUsersTable();
    });
  }
}

function getCurrentUserIdentity() {
  return {
    id: String(localStorage.getItem('userId') || '').trim(),
    username: String(localStorage.getItem('username') || '').trim().toLowerCase(),
  };
}

function isLoggedInUser(user) {
  const current = getCurrentUserIdentity();
  const userId = String(user?.user_id ?? '').trim();
  const userName = String(user?.user_name ?? '').trim().toLowerCase();

  if (current.id && userId && current.id === userId) return true;
  if (current.username && userName && current.username === userName) return true;
  return false;
}

export async function renderUsersTable() {
  const tbody = document.getElementById('usersTableBody');
  if (!tbody) return;

  try {
    const res = await fetch(window.API_BASE + '/api/users');
    const users = await res.json();
    const list = Array.isArray(users) ? users : [];

    const filtered = list.filter((user) => {
      const matchesSearch = [user.user_fullname, user.user_name, user.user_type]
        .join(' ')
        .toLowerCase()
        .includes(userState.search.toLowerCase());

      const matchesStatus =
        userState.status === 'all' || user.user_type === userState.status;

      return matchesSearch && matchesStatus;
    });

    if (filtered.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="6" class="px-6 py-12 text-center text-sm text-slate-500">
            No users found matching your search.
          </td>
        </tr>
      `;
      return;
    }

    tbody.innerHTML = filtered
      .map((user) => {
        const isCurrentUserRow = isLoggedInUser(user);
        const deleteBtnHtml = isCurrentUserRow
          ? ''
          : `<button class="delete-btn inline-flex items-center rounded-lg bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 ring-1 ring-inset ring-rose-200 hover:bg-rose-100 transition" data-id="${user.user_id}" data-username="${escapeHtml(user.user_name)}">Delete</button>`;
        const actionsWrapperClass = isCurrentUserRow
          ? 'flex w-full items-center gap-2'
          : 'flex items-center gap-2';
        const editBtnClass = isCurrentUserRow
          ? 'edit-btn inline-flex flex-1 items-center justify-center rounded-lg bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 ring-1 ring-inset ring-blue-200 hover:bg-blue-100 transition'
          : 'edit-btn inline-flex items-center rounded-lg bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 ring-1 ring-inset ring-blue-200 hover:bg-blue-100 transition';

        return `
        <tr class="table-row">
          <td class="px-6 py-4 text-sm font-bold text-slate-700">#${escapeHtml(user.user_id)}</td>
          <td class="px-6 py-4">
            <div class="flex items-center gap-3">
              <span class="relative inline-flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-blue-600 text-xs font-extrabold text-white shadow-sm">
                <span>${escapeHtml(getInitials(user.user_fullname))}</span>
                <img src="${window.API_BASE}/api/users/${escapeHtml(user.user_id)}/profile-picture" alt="" loading="lazy" class="absolute inset-0 h-full w-full object-cover" onerror="this.remove()">
              </span>
              <span class="text-sm font-semibold text-slate-800">${escapeHtml(user.user_fullname)}</span>
            </div>
          </td>
          <td class="px-6 py-4 text-sm font-mono text-slate-600">${escapeHtml(user.user_name)}</td>
          <td class="px-6 py-4">
            <span class="${getRoleBadgeClass(user.user_type)}">${escapeHtml(user.user_type)}</span>
          </td>
          <td class="px-6 py-4">
            <div class="inline-flex items-center gap-2">
              <span
                class="user-password-mask font-mono text-xs text-slate-500"
                data-masked="true"
                data-secret="${escapeHtml(user.password || '')}"
              >••••••••</span>
              <button
                type="button"
                class="toggle-row-password rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-100 transition"
              >Show</button>
            </div>
          </td>
          <td class="px-6 py-4 whitespace-nowrap">
            <div class="${actionsWrapperClass}">
              <button class="${editBtnClass}" data-id="${user.user_id}">Edit</button>
              ${deleteBtnHtml}
            </div>
          </td>
        </tr>
      `;
      })
      .join('');
  } catch (err) {
    console.error(err);
    tbody.innerHTML = `
      <tr>
        <td colspan="6" class="px-6 py-10 text-center text-sm text-rose-600">Failed to load users.</td>
      </tr>
    `;
  }
}

export function initUserModal() {
  const addButton = document.getElementById('addUserBtn');
  const modal = document.getElementById('addUserModal');
  const closeButton = document.getElementById('closeModalBtn');
  const cancelButton = document.getElementById('cancelUserBtn');
  const saveButton = document.getElementById('saveUserBtn');
  const generatePasswordButton = document.getElementById('generatePasswordBtn');
  const passwordInput = document.getElementById('newPassword');
  const modalTitle = document.getElementById('userModalTitle');

  if (!addButton || !modal) return;

  const closeUserModal = () => {
    window.editingUserId = null;
    if (modalTitle) modalTitle.textContent = 'Add New User';

    document.getElementById('newFullname').value = '';
    document.getElementById('newUsername').value = '';
    document.getElementById('newPassword').value = '';
    document.getElementById('newUserType').value = '';

    closeModal(modal);
  };

  addButton.addEventListener('click', () => {
    window.editingUserId = null;
    if (modalTitle) modalTitle.textContent = 'Add New User';

    document.getElementById('newFullname').value = '';
    document.getElementById('newUsername').value = '';
    document.getElementById('newPassword').value = '';
    document.getElementById('newUserType').value = '';

    openModal(modal);
  });

  closeButton?.addEventListener('click', closeUserModal);
  cancelButton?.addEventListener('click', closeUserModal);

  generatePasswordButton?.addEventListener('click', () => {
    if (!passwordInput) return;
    passwordInput.type = 'text';
    passwordInput.value = generatePassword();
    passwordInput.focus();
    passwordInput.select();
  });

  modal.addEventListener('click', (event) => {
    if (event.target === modal) closeUserModal();
  });

  saveButton?.addEventListener('click', async () => {
    const full_name = document.getElementById('newFullname')?.value.trim();
    const username = document.getElementById('newUsername')?.value.trim();
    const password = document.getElementById('newPassword')?.value.trim();
    const user_type = document.getElementById('newUserType')?.value;

    if (!window.editingUserId) {
      if (!full_name || !username || !password || !user_type) {
        showToast('Please complete all required fields.', 'error');
        return;
      }
    } else if (!full_name || !username || !user_type) {
      showToast('Please complete Full Name, Username, and User Type.', 'error');
      return;
    }

    try {
      let res;

      if (window.editingUserId) {
        res = await fetch(`${window.API_BASE}/api/users/${window.editingUserId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            user_fullname: full_name,
            user_name: username,
            user_type,
          }),
        });
        window.editingUserId = null;
      } else {
        res = await fetch(window.API_BASE + '/api/users', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            user_fullname: full_name,
            user_name: username,
            password,
            user_type,
          }),
        });
      }

      const data = await res.json();

      if (data.success) {
        showToast('User saved successfully.', 'success');
        closeUserModal();
        renderUsersTable();
      } else {
        showToast(data.message || 'Failed to save user.', 'error');
      }
    } catch (err) {
      console.error(err);
      showToast('Server error while saving user.', 'error');
    }
  });
}

export function initUsersPage() {
  if (!document.getElementById('usersTableBody') && !document.getElementById('addUserBtn')) {
    return;
  }

  initUserFilters();

  const userSearch = document.getElementById('userSearch');
  if (userSearch) {
    userSearch.value = '';
    userState.search = '';
  }

  initUserModal();
  renderUsersTable();
}

async function deleteUser(id, username) {
  const current = getCurrentUserIdentity();
  const isCurrentUserAccount =
    (current.id && String(id) === current.id) ||
    (current.username && String(username || '').trim().toLowerCase() === current.username);

  if (isCurrentUserAccount) {
    showToast('You cannot delete your own currently logged-in account. Another Super Admin must delete it.', 'error');
    return;
  }

  const confirmDelete = confirm('Are you sure you want to delete this user?');
  if (!confirmDelete) return;

  try {
    const headers = {};
    if (current.id) headers['X-Actor-Id'] = current.id;

    const res = await fetch(`${window.API_BASE}/api/users/${id}`, {
      method: 'DELETE',
      headers,
    });
    const data = await res.json();

    if (res.ok && data.success) {
      showToast('User deleted successfully.', 'success');
      renderUsersTable();
    } else {
      showToast(data.message || 'Failed to delete user.', 'error');
    }
  } catch (err) {
    console.error(err);
    showToast('Server error while deleting user.', 'error');
  }
}

async function editUser(id) {
  const res = await fetch(`${window.API_BASE}/api/users/${id}`);
  const user = await res.json();

  window.editingUserId = id;
  const modalTitle = document.getElementById('userModalTitle');
  if (modalTitle) modalTitle.textContent = 'Edit User';

  document.getElementById('newFullname').value = user.user_fullname ?? '';
  document.getElementById('newUsername').value = user.user_name ?? '';
  document.getElementById('newUserType').value = user.user_type ?? '';

  openModal(document.getElementById('addUserModal'));
}

document.addEventListener('click', (e) => {
  // This page-level handler lives in a module loaded on every dashboard page;
  // ignore clicks when the Users table is not part of the current page.
  if (!document.getElementById('usersTableBody')) return;

  const toggleBtn = e.target.closest('.toggle-row-password');
  if (toggleBtn) {
    const cell = toggleBtn.parentElement;
    const maskEl = cell?.querySelector('.user-password-mask');
    if (maskEl) {
      const isMasked = maskEl.dataset.masked === 'true';
      maskEl.textContent = isMasked ? maskEl.dataset.secret || '—' : '••••••••';
      maskEl.dataset.masked = isMasked ? 'false' : 'true';
      toggleBtn.textContent = isMasked ? 'Hide' : 'Show';
    }
    return;
  }

  const deleteBtn = e.target.closest('.delete-btn');
  if (deleteBtn) {
    deleteUser(deleteBtn.dataset.id, deleteBtn.dataset.username);
    return;
  }

  const editBtn = e.target.closest('.edit-btn');
  if (editBtn) {
    editUser(editBtn.dataset.id);
  }
});
