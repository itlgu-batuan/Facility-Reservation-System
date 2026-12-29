import { renderOverviewCharts } from './charts.js';
import { initFacilityAddonsPage } from './facilityAddons.js';
import { initFacilitiesPage } from './facilities.js';
import { loadGymFeeCatalog } from './gymnasiumFees.js?v=20261229-06';
import { initGymnasiumHistoryPage } from './gymnasiumHistory.js?v=20261229-06';
import { initGymnasiumSchedulePage } from './gymnasiumSchedule.js?v=20261229-06';
import { initGymnasiumUsersPage } from './gymnasiumUsers.js?v=20261229-06';
import { initPaymentCollectionPage } from './paymentCollection.js?v=20261229-06';
import { initReservationsPage } from './reservations.js?v=20261229-06';
import { initSettingsPage } from './settings.js?v=20261229-06';
import { initUsersPage } from './users.js?v=20261229-06';
import { loadDashboardStats } from './dashboardStats.js?v=20261229-06';
import { formatDate, escapeHtml, getStatusClass, showToast } from './utils.js';

const IDLE_TIMEOUT_MS = 10 * 60 * 1000;
const IDLE_WARNING_MS = 60 * 1000;
const IDLE_ACTIVITY_EVENTS = [
  'mousemove',
  'mousedown',
  'pointerdown',
  'keydown',
  'scroll',
  'touchstart',
  'wheel',
  'input',
  'click',
];

let idleLogoutStarted = false;

function clearAuthStorage() {
  ['role', 'name', 'userId', 'username', 'profilePicUpdatedAt'].forEach((key) => {
    localStorage.removeItem(key);
  });
}

function initIdleLogout() {
  if (idleLogoutStarted) return;
  if (!localStorage.getItem('role')) return;
  idleLogoutStarted = true;

  let lastActivityAt = Date.now();
  let warningDeadline = null;
  let warningEls = null;
  let checkTimer = null;

  function ensureWarningModal() {
    if (warningEls) return warningEls;

    const overlay = document.createElement('div');
    overlay.id = 'idleLogoutWarning';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'idleLogoutTitle');
    overlay.style.cssText = [
      'position:fixed',
      'inset:0',
      'z-index:10000',
      'display:none',
      'align-items:center',
      'justify-content:center',
      'padding:16px',
      'background:rgba(15,23,42,0.6)',
      'backdrop-filter:blur(2px)',
    ].join(';') + ';';
    overlay.innerHTML = `
      <div style="width:100%;max-width:420px;border-radius:20px;background:#ffffff;color:#0f172a;padding:24px;box-shadow:0 24px 60px rgba(15,23,42,0.35);font-family:inherit;">
        <p style="margin:0 0 6px;font-size:11px;font-weight:800;letter-spacing:0.14em;text-transform:uppercase;color:#b45309;">Session timeout</p>
        <h2 id="idleLogoutTitle" style="margin:0 0 8px;font-size:20px;font-weight:800;color:#0f172a;">Still there?</h2>
        <p style="margin:0 0 16px;font-size:14px;line-height:1.5;color:#475569;">
          You have been inactive for a while. You will be automatically signed out in
          <strong id="idleLogoutCountdown" style="color:#b91c1c;">60</strong> second(s).
        </p>
        <div style="display:flex;justify-content:flex-end;gap:10px;">
          <button type="button" id="idleLogoutStayBtn" style="border:0;border-radius:12px;background:#2563eb;color:#ffffff;padding:10px 18px;font-size:14px;font-weight:700;cursor:pointer;">Stay signed in</button>
        </div>
      </div>`;

    document.body.appendChild(overlay);

    const stayBtn = overlay.querySelector('#idleLogoutStayBtn');
    stayBtn.addEventListener('click', () => {
      lastActivityAt = Date.now();
      hideWarning();
      stayBtn.blur();
    });

    warningEls = {
      overlay,
      countdown: overlay.querySelector('#idleLogoutCountdown'),
      stayBtn,
    };
    return warningEls;
  }

  function showWarning(remainingMs) {
    const els = ensureWarningModal();
    els.countdown.textContent = String(Math.max(1, Math.ceil(remainingMs / 1000)));
    els.overlay.style.display = 'flex';
    els.stayBtn.focus({ preventScroll: true });
  }

  function hideWarning() {
    warningDeadline = null;
    if (warningEls) warningEls.overlay.style.display = 'none';
  }

  function logoutForInactivity() {
    if (checkTimer) window.clearInterval(checkTimer);
    hideWarning();
    try {
      sessionStorage.setItem('logoutReason', 'inactivity');
    } catch (error) {
      // sessionStorage unavailable; continue with logout
    }
    clearAuthStorage();
    window.location.replace('login.html');
  }

  function recordActivity() {
    if (warningDeadline !== null) hideWarning();
    lastActivityAt = Date.now();
  }

  IDLE_ACTIVITY_EVENTS.forEach((eventName) => {
    document.addEventListener(eventName, recordActivity, { passive: true, capture: true });
  });

  checkTimer = window.setInterval(() => {
    if (!localStorage.getItem('role')) return;

    const now = Date.now();

    if (warningDeadline !== null) {
      const remaining = warningDeadline - now;
      if (remaining <= 0) {
        logoutForInactivity();
        return;
      }
      if (warningEls) {
        warningEls.countdown.textContent = String(Math.max(1, Math.ceil(remaining / 1000)));
      }
      return;
    }

    const idleFor = now - lastActivityAt;
    if (idleFor >= IDLE_TIMEOUT_MS) {
      logoutForInactivity();
      return;
    }
    if (idleFor >= IDLE_TIMEOUT_MS - IDLE_WARNING_MS) {
      warningDeadline = lastActivityAt + IDLE_TIMEOUT_MS;
      showWarning(warningDeadline - now);
    }
  }, 500);
}

function getGreeting(name) {
  const hour = new Date().getHours();
  let timeGreeting = 'Good evening';

  if (hour < 12) {
    timeGreeting = 'Good morning';
  } else if (hour < 18) {
    timeGreeting = 'Good afternoon';
  }

  return `${timeGreeting}, ${name}`;
}

const roleMap = {
  'super admin': 'Super Admin',
  'admin': 'Admin',
  'collecting officer': 'Collecting Officer',
  'gymnasium user': 'Gymnasium User',
};

export function setCurrentDate() {
  const currentDate = document.getElementById('currentDate');
  if (currentDate) {
    currentDate.textContent = formatDate(new Date());
  }
}

export function setActiveNav() {
  const page = document.body.dataset.page;

  document.querySelectorAll('[data-nav-link]').forEach((link) => {
    link.classList.toggle('is-active', link.dataset.navLink === page);
  });
}

function ensureSettingsNav() {
  const role = String(localStorage.getItem('role') || '').trim().toLowerCase();
  if (role !== 'super admin') return;
  if (document.getElementById('settingsMenu')) return;

  const navList = document.querySelector('#sidebar nav .space-y-1\\.5');
  if (!navList) return;

  const link = document.createElement('a');
  link.id = 'settingsMenu';
  link.href = 'settings.html';
  link.dataset.navLink = 'settings';
  link.className =
    'nav-button flex w-full items-center gap-3 rounded-xl border border-transparent px-3.5 py-2.5 text-left text-sm font-semibold';
  link.innerHTML = `
    <span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="h-4 w-4">
        <circle cx="12" cy="12" r="3"></circle>
        <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.09a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.09a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.09a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path>
      </svg>
    </span>
    <span>Settings</span>
  `;

  const reportsLink = document.getElementById('reportsMenu');
  if (reportsLink && reportsLink.parentElement === navList) {
    reportsLink.insertAdjacentElement('afterend', link);
  } else {
    navList.appendChild(link);
  }
}

export function initSidebarControls() {
  const sidebarToggle = document.getElementById('sidebarToggle');
  const sidebarBackdrop = document.getElementById('sidebarBackdrop');
  const sidebarFooter = document.querySelector('#sidebar .border-t.border-slate-200.p-5');

  sidebarToggle?.addEventListener('click', () => {
    document.body.classList.add('sidebar-open');
  });

  sidebarBackdrop?.addEventListener('click', () => {
    document.body.classList.remove('sidebar-open');
  });

  // Tapping the profile card (avatar + name, above Sign Out) opens Profile Settings.
  const profileCard = sidebarFooter?.querySelector(':scope > div');
  if (profileCard && profileCard.tagName !== 'A') {
    const profileCardLink = document.createElement('a');
    profileCardLink.href = 'profile.html';
    profileCardLink.className = `sidebar-profile-card block ${profileCard.className}`;
    profileCardLink.dataset.profileCard = 'true';
    profileCardLink.title = 'Profile Settings';
    profileCardLink.setAttribute('aria-label', 'Open profile settings');
    while (profileCard.firstChild) {
      profileCardLink.appendChild(profileCard.firstChild);
    }
    profileCard.replaceWith(profileCardLink);
  }

  if (sidebarFooter && !sidebarFooter.querySelector('[data-logout-link]')) {
    const logoutLink = document.createElement('a');
    logoutLink.href = 'login.html';
    logoutLink.className = 'dashboard-logout mt-3';
    logoutLink.dataset.logoutLink = 'true';
    logoutLink.innerHTML = `
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="h-4 w-4">
        <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path>
        <polyline points="16 17 21 12 16 7"></polyline>
        <line x1="21" y1="12" x2="9" y2="12"></line>
      </svg>
      <span>Sign Out</span>
    `;
    logoutLink.addEventListener('click', () => {
      clearAuthStorage();
    });
    sidebarFooter.appendChild(logoutLink);
  }

  window.addEventListener('resize', () => {
    if (window.innerWidth >= 1024) {
      document.body.classList.remove('sidebar-open');
    }
  });
}

export function initSettingsAction() {
  const saveButton = document.getElementById('saveSettingsButton');
  const settingsStatus = document.getElementById('settingsStatus');

  saveButton?.addEventListener('click', () => {
    if (!settingsStatus) return;

    settingsStatus.textContent = 'Settings saved locally.';
    settingsStatus.classList.remove('text-slate-500');
    settingsStatus.classList.add('text-emerald-600');
  });
}

function initRecentConfirmedJump() {
  document.querySelectorAll('[data-quick-action="recent-confirmed"]').forEach((link) => {
    if (link.dataset.bound) return;
    link.dataset.bound = 'true';
    link.addEventListener('click', (event) => {
      const section = document.getElementById('recentConfirmedSection');
      if (!section) return;
      event.preventDefault();
      section.scrollIntoView({ behavior: 'smooth', block: 'start' });
      window.history.replaceState({}, '', '#recentConfirmedSection');
    });
  });
}

function initPendingClick() {
  const card = document.getElementById('pendingRequestsCard');
  if (!card) return;

  card.addEventListener('click', () => {
    const role = localStorage.getItem('role');

    if (role === 'collecting officer') {
      showToast('Access denied for Collecting Officer role.', 'error');
      return;
    }

    window.location.href = 'reservations.html?status=pending';
  });
}

async function loadPendingCount() {
  try {
    const res = await fetch(window.API_BASE + '/api/reservations/dashboard/pending-count');
    const data = await res.json();

    const el = document.getElementById('pendingCount');
    if (el) {
      el.textContent = data.count ?? 0;
    }
  } catch (err) {
    console.error('Failed to load pending count:', err);
  }
}

export async function initPage() {
  initIdleLogout();

  const role = localStorage.getItem('role');
  const name = localStorage.getItem('name');

  const gymnasiumRolePages = ['gymnasium-schedule', 'gymnasium-history', 'gymnasium-users'];
  if (role === 'gymnasium user' && !gymnasiumRolePages.includes(document.body.dataset.page)) {
    window.location.href = 'gymnasium-schedule.html';
    return;
  }

  const welcomeEl = document.getElementById('welcomeText');
  if (welcomeEl && name) {
    welcomeEl.textContent = getGreeting(name);
  }

  // Sidebar access by role — Admin is LIMITED, Super Admin is full:
  //   super admin:         Overview, Reservations, Facilities, Facility
  //                        Add-ons, Users, Payment Collection, History,
  //                        Archive, Reports, Settings (all 10)
  //   admin:               Overview, Reservations, Facilities, History,
  //                        Archive, Reports (6) — NO Facility Add-ons,
  //                        Users, Payment Collection, or Settings
  //   collecting officer:  Overview, Payment Collection, History, Archive
  // Unknown/no role keeps the default markup (login gate handles entry).
  const hiddenMenusByRole = {
    'admin': ['usersMenu', 'facilityAddonsMenu', 'paymentMenu', 'settingsMenu'],
    'collecting officer': ['usersMenu', 'facilityAddonsMenu', 'reservationsMenu', 'facilitiesMenu', 'reportsMenu', 'settingsMenu'],
    'gymnasium user': ['reservationsMenu', 'facilitiesMenu', 'facilityAddonsMenu', 'usersMenu', 'paymentMenu', 'archiveMenu', 'reportsMenu', 'settingsMenu'],
  };
  (hiddenMenusByRole[role] || []).forEach((id) => document.getElementById(id)?.remove());

  // Page-level gate: hiding the button alone is not enough — block direct
  // URL / soft-nav entry to pages the role may not use, and send the user
  // to their home page instead of loading the restricted page's init code.
  const pageAccessByRole = {
    // page: roles allowed to open it
    'users': ['super admin'],
    'facility-addons': ['super admin'],
    'settings': ['super admin'],
    'payment-collection': ['super admin', 'collecting officer'],
    'reservations': ['super admin', 'admin'],
    'facilities': ['super admin', 'admin'],
    'gymnasium-schedule': ['gymnasium user', 'super admin', 'admin'],
    'gymnasium-history': ['gymnasium user', 'super admin', 'admin'],
    'gymnasium-users': ['gymnasium user', 'super admin', 'admin'],
    // 'reports' is intentionally not redirected: reports.js already shows
    // its access-denied notice for non-admin roles.
  };
  const currentPage = document.body.dataset.page;
  const allowedRoles = pageAccessByRole[currentPage];
  if (allowedRoles && role && !allowedRoles.includes(role)) {
    showToast(`Access denied: the ${currentPage} page is not available for your role.`, 'error');
    window.location.href = role === 'collecting officer' ? 'payment-collection.html' : 'dashboard.html';
    return;
  }

  ensureSettingsNav();

  if (role === 'collecting officer') {

    const quickBtns = document.getElementById('quickActionsBtns');
    const quickSubtitle = document.getElementById('quickActionsSubtitle');
    const viewAll = document.getElementById('recentConfirmedViewAll');
    if (quickBtns) {
      quickBtns.innerHTML = `
        <a href="#recentConfirmedSection" data-quick-action="recent-confirmed" class="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-blue-700">
          <span>Recent Confirmed Reservations</span>
        </a>
        <a href="payment-collection.html" data-quick-action="collect-payment" class="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50">
          <span>Collect Payment</span>
        </a>
        <a href="history.html" data-quick-action="view-history" class="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50">
          <span>View History</span>
        </a>
      `;
    }
    if (quickSubtitle) {
      quickSubtitle.textContent = 'Jump to confirmed bookings and collections';
    }
    if (viewAll) {
      viewAll.href = '#recentConfirmedSection';
    }
  }

  const roleLabel = document.getElementById('userRoleLabel');
  const nameLabel = document.getElementById('userNameLabel');
  const initialsEl = document.getElementById('userInitials');

  if (roleLabel) {
    roleLabel.textContent = roleMap[role] || 'Guest';
  }

  if (nameLabel) {
    nameLabel.textContent = name || 'Not signed in';
  }

  if (initialsEl && name) {
    const initials = name
      .split(' ')
      .filter(Boolean)
      .map((n) => n[0])
      .join('')
      .toUpperCase()
      .slice(0, 2);

    initialsEl.textContent = initials || 'GU';
  }

  const savedUserId = localStorage.getItem('userId');
  if (initialsEl && savedUserId) {
    const picVersion = localStorage.getItem('profilePicUpdatedAt') || '';
    const pic = new Image();
    pic.alt = 'Profile picture';
    pic.onload = () => {
      pic.className = 'h-full w-full rounded-xl object-cover';
      initialsEl.innerHTML = '';
      initialsEl.appendChild(pic);
    };
    pic.src = `${window.API_BASE}/api/users/${savedUserId}/profile-picture${picVersion ? `?v=${picVersion}` : ''}`;
  }

  setCurrentDate();
  setActiveNav();
  initSidebarControls();
  initSettingsAction();

  await loadGymFeeCatalog({ force: document.body.dataset.page === 'settings' });

  initReservationsPage();
  initFacilitiesPage();
  initFacilityAddonsPage();
  initGymnasiumSchedulePage();
  initGymnasiumHistoryPage();
  initGymnasiumUsersPage();
  initPaymentCollectionPage();
  initSettingsPage();
  initUsersPage();

  initPendingClick();
  initRecentConfirmedJump();

  if (role !== 'gymnasium user') {
    await loadPendingCount();
  }

  if (document.body.dataset.page === 'dashboard') {
    const overviewData = await loadDashboardStats();
    renderOverviewCharts(overviewData?.reservations ?? []);

    try {
      const res = await fetch(window.API_BASE + '/api/reservations/recent-confirmed');
      const confirmed = await res.json();
      renderRecentConfirmedTable(Array.isArray(confirmed) ? confirmed : []);
    } catch (err) {
      console.error(err);
      renderRecentConfirmedTable([]);
    }
  }

  const pageTitle = document.getElementById('pageTitle');
  if (pageTitle) {
    const titles = {
      dashboard: 'Dashboard Overview',
      reservations: 'Reservation Management',
      facilities: 'Facility Management',
      'facility-addons': 'Facility Add-ons',
      'payment-collection': 'Payment Collection',
      history: 'Reservation History',
      archive: 'Archive',
      reports: 'Reports',
      profile: 'Profile Settings',
      users: 'User Management',
      'gymnasium-schedule': 'Gymnasium Schedule',
      'gymnasium-history': 'Gymnasium History',
      'gymnasium-users': 'Gym Users',
      settings: 'System Settings',
    };

    pageTitle.textContent =
      titles[document.body.dataset.page] || pageTitle.textContent;
  }
}

document.addEventListener('DOMContentLoaded', () => {
  void initPage();
});

function isReservationFree(item) {
  const value = item?.is_free;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value === 1;
  return ['1', 'true', 'yes', 'on'].includes(String(value ?? '').trim().toLowerCase());
}

function renderRecentConfirmedTable(items) {
  const tbody = document.getElementById('recentConfirmedTableBody');
  if (!tbody) return;

  if (!Array.isArray(items) || items.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="5" class="px-6 py-10 text-center text-sm text-slate-500">
          No confirmed reservations found yet.
        </td>
      </tr>
    `;
    return;
  }

  function parseToLocalDate(dateStr) {
    if (!dateStr) return null;

    const s = String(dateStr).trim();

    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
      const [y, m, d] = s.split('-').map(Number);
      return new Date(y, m - 1, d);
    }

    if (/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(s)) {
      const [m, d, y] = s.split('/').map(Number);
      return new Date(y, m - 1, d);
    }

    if (s.includes('T')) {
      const d = new Date(s);
      return new Date(d.getFullYear(), d.getMonth(), d.getDate());
    }

    const parsed = new Date(s);
    return Number.isNaN(parsed.getTime())
      ? null
      : new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
  }

  const role = String(localStorage.getItem('role') || '').trim().toLowerCase();
  const canOpenPermit = role === 'super admin' || role === 'admin';
  const canOpenReceipt = role === 'super admin' || role === 'collecting officer';

  tbody.innerHTML = items.map((item) => {
    const dt = parseToLocalDate(item.date_of_use);
    const dateText = dt
      ? dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
      : '—';

    const resId = escapeHtml(String(item.res_id ?? ''));
    const actionButtons = [];
    if (canOpenPermit) {
      actionButtons.push(
        `<button type="button" class="permit-btn inline-flex items-center gap-1.5 rounded-lg bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-700 ring-1 ring-inset ring-amber-200 transition hover:bg-amber-100" data-id="${resId}">
          Mayor's Permit
        </button>`
      );
    }
    if (canOpenReceipt) {
      actionButtons.push(
        `<button type="button" class="receipt-btn inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200 transition hover:bg-emerald-100" data-id="${resId}">
          Receipt
        </button>`
      );
    }

    return `
      <tr class="table-row">
        <td class="px-6 py-3.5 text-center text-sm font-semibold text-slate-800">
          ${escapeHtml(item.res_fullname || '')}
        </td>
        <td class="px-6 py-3.5 text-center text-sm text-slate-600">
          ${escapeHtml(item.res_facility || '')}
        </td>
        <td class="px-6 py-3.5 text-center text-sm text-slate-600 whitespace-nowrap">
          ${escapeHtml(dateText)}
        </td>
        <td class="px-6 py-3.5 text-center">
          <span class="${getStatusClass(item.status || '')}">
            ${escapeHtml(item.status || '')}
          </span>
          ${isReservationFree(item) ? `<span class="ml-1 inline-flex items-center rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-emerald-700 ring-1 ring-inset ring-emerald-200" title="${escapeHtml([item.free_category, item.free_reason].filter(Boolean).join(' · '))}">Package Free</span>` : ''}
        </td>
        <td class="w-[1%] whitespace-nowrap px-6 py-3.5">
          <div class="flex flex-nowrap items-center gap-2 whitespace-nowrap">
            ${actionButtons.join('')}
          </div>
        </td>
      </tr>
    `;
  }).join('');

  tbody.querySelectorAll('.permit-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const item = items.find((i) => String(i.res_id) === String(btn.dataset.id));
      if (item && window.LguReceipt) {
        window.LguReceipt.openPermitForReservation(item);
      }
    });
  });

  tbody.querySelectorAll('.receipt-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const item = items.find((i) => String(i.res_id) === String(btn.dataset.id));
      if (item && window.LguReceipt) {
        window.LguReceipt.openReceiptForReservation(item);
      }
    });
  });
}
