export function formatDate(value) {
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  }).format(value);
}

export function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function getStatusClass(status) {
  const key = String(status || '').trim().toLowerCase();

  if (key === 'pending') {
    return 'status-badge bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-200';
  }

  if (key === 'approved for payment') {
    return 'status-badge bg-sky-50 text-sky-700 ring-1 ring-inset ring-sky-200';
  }

  if (key === 'confirmed' || key === 'approved' || key === 'completed' || key === 'available') {
    return 'status-badge bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200';
  }

  if (key === 'rejected' || key === 'cancelled') {
    return 'status-badge bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-200';
  }

  if (key === 'maintenance' || key === 'undermaintenance' || key === 'under maintenance') {
    return 'status-badge bg-orange-50 text-orange-700 ring-1 ring-inset ring-orange-200';
  }

  if (key === 'active') {
    return 'status-badge bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200';
  }

  if (key === 'inactive') {
    return 'status-badge bg-slate-100 text-slate-600 ring-1 ring-inset ring-slate-200';
  }

  return 'status-badge bg-slate-100 text-slate-700 ring-1 ring-inset ring-slate-200';
}

export function openModal(modal) {
  if (!modal) return;

  modal.classList.remove('hidden');
  modal.classList.add('flex');
}

export function closeModal(modal) {
  if (!modal) return;

  modal.classList.add('hidden');
  modal.classList.remove('flex');
}

export function nextItemId(prefix, items) {
  const highestNumber = items.reduce((currentMax, item) => {
    const match = String(item.id).match(/^(?:[A-Z]+-)(\d+)$/);
    if (!match) return currentMax;

    return Math.max(currentMax, Number.parseInt(match[1], 10));
  }, 0);

  return `${prefix}-${String(highestNumber + 1).padStart(3, '0')}`;
}

export function generatePassword(length = 12) {
  const charset = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*?';
  const values = new Uint32Array(length);
  window.crypto.getRandomValues(values);

  return Array.from(values, (value) => charset[value % charset.length]).join('');
}

export function formatDateOnly(dateStr) {
  if (!dateStr) return '';

  const [y, m, d] = dateStr.split('-');
  return `${y}-${m}-${d}`;
}

export function showToast(message, type = 'info', duration = 3200) {
  let container = document.getElementById('toastContainer');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toastContainer';
    container.className = 'toast-container';
    document.body.appendChild(container);
  }

  const toast = document.createElement('div');
  const variantClass =
    type === 'success' ? 'toast-success' : type === 'error' ? 'toast-error' : '';
  toast.className = `toast-item ${variantClass}`.trim();
  toast.textContent = message;

  container.appendChild(toast);

  window.setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(6px)';
    toast.style.transition = 'opacity 180ms ease, transform 180ms ease';
    window.setTimeout(() => toast.remove(), 200);
  }, duration);
}
