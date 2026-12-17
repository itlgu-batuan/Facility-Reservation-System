import { renderOverviewCharts } from './charts.js';
import { initFacilityAddonsPage } from './facilityAddons.js';
import { initFacilitiesPage } from './facilities.js';
import { initPaymentCollectionPage } from './paymentCollection.js';
import { initReservationsPage } from './reservations.js';
import { initUsersPage } from './users.js?v=20261217-2';
import { loadDashboardStats } from './dashboardStats.js';
import { formatDate, escapeHtml, getStatusClass, showToast } from './utils.js';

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
      localStorage.removeItem('role');
      localStorage.removeItem('name');
      localStorage.removeItem('userId');
      localStorage.removeItem('username');
      localStorage.removeItem('profilePicUpdatedAt');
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
  const role = localStorage.getItem('role');
  const name = localStorage.getItem('name');

  const welcomeEl = document.getElementById('welcomeText');
  if (welcomeEl && name) {
    welcomeEl.textContent = getGreeting(name);
  }

  // Sidebar access by role — Admin is LIMITED, Super Admin is full:
  //   super admin:         Overview, Reservations, Facilities, Facility
  //                        Add-ons, Users, Payment Collection, History,
  //                        Archive, Reports (all 9)
  //   admin:               Overview, Reservations, Facilities, History,
  //                        Archive, Reports (6) — NO Facility Add-ons,
  //                        Users, or Payment Collection
  //   collecting officer:  Overview, Payment Collection, History, Archive
  // Unknown/no role keeps the default markup (login gate handles entry).
  const hiddenMenusByRole = {
    'admin': ['usersMenu', 'facilityAddonsMenu', 'paymentMenu'],
    'collecting officer': ['usersMenu', 'facilityAddonsMenu', 'reservationsMenu', 'facilitiesMenu', 'reportsMenu'],
  };
  (hiddenMenusByRole[role] || []).forEach((id) => document.getElementById(id)?.remove());

  // Page-level gate: hiding the button alone is not enough — block direct
  // URL / soft-nav entry to pages the role may not use, and send the user
  // to their home page instead of loading the restricted page's init code.
  const pageAccessByRole = {
    // page: roles allowed to open it
    'users': ['super admin'],
    'facility-addons': ['super admin'],
    'payment-collection': ['super admin', 'collecting officer'],
    'reservations': ['super admin', 'admin'],
    'facilities': ['super admin', 'admin'],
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

  initReservationsPage();
  initFacilitiesPage();
  initFacilityAddonsPage();
  initPaymentCollectionPage();
  initUsersPage();

  initPendingClick();
  initRecentConfirmedJump();

  await loadPendingCount();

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
      settings: 'System Settings',
    };

    pageTitle.textContent =
      titles[document.body.dataset.page] || pageTitle.textContent;
  }
}

document.addEventListener('DOMContentLoaded', () => {
  void initPage();
});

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
