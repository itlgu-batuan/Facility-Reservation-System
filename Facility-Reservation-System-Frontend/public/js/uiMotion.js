/* =========================================================
   uiMotion.js — theme toggle, ripple, KPI count-up
   Additive only: observes existing DOM, changes no contracts.
   ========================================================= */
(function () {
  'use strict';

  var THEME_KEY = 'fyp-theme';

  var ICON_MOON =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>';
  var ICON_SUN =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"></circle><path d="M12 2v2"></path><path d="M12 20v2"></path><path d="m4.93 4.93 1.41 1.41"></path><path d="m17.66 17.66 1.41 1.41"></path><path d="M2 12h2"></path><path d="M20 12h2"></path><path d="m6.34 17.66-1.41 1.41"></path><path d="m19.07 4.93-1.41 1.41"></path></svg>';

  function storedTheme() {
    try { return localStorage.getItem(THEME_KEY); } catch (e) { return null; }
  }
  function systemTheme() {
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  function currentTheme() {
    return document.documentElement.getAttribute('data-theme') || storedTheme() || systemTheme();
  }
  function applyTheme(theme, animate) {
    var root = document.documentElement;
    if (animate) {
      root.classList.add('theme-switching');
      window.setTimeout(function () { root.classList.remove('theme-switching'); }, 420);
    }
    root.setAttribute('data-theme', theme);
    root.style.backgroundColor = theme === 'dark' ? '#0a1120' : '#eef2f5';
    document.querySelectorAll('[data-theme-toggle]').forEach(function (btn) {
      var dark = theme === 'dark';
      btn.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
      btn.setAttribute('aria-pressed', dark ? 'true' : 'false');
      btn.title = dark ? 'Switch to light mode' : 'Switch to dark mode';
    });
    window.dispatchEvent(new CustomEvent('app-theme-change', { detail: { theme: theme } }));
  }
  function toggleTheme() {
    var next = currentTheme() === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem(THEME_KEY, next); } catch (e) {}
    applyTheme(next, true);
  }

  function createToggle(extraClass) {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'theme-toggle' + (extraClass ? ' ' + extraClass : '');
    btn.setAttribute('data-theme-toggle', '');
    btn.innerHTML =
      '<span class="icon-moon">' + ICON_MOON + '</span>' +
      '<span class="icon-sun">' + ICON_SUN + '</span>';
    btn.addEventListener('click', toggleTheme);
    return btn;
  }

  function injectToggles() {
    // Login page: floating toggle on the hero
    var authPage = document.querySelector('.auth-page');
    if (authPage && !authPage.querySelector('[data-theme-toggle]')) {
      authPage.appendChild(createToggle('theme-toggle--floating'));
    }
    // Dashboard pages: toggle beside the date pill in the header
    var dateEl = document.getElementById('currentDate');
    if (dateEl) {
      var pill = dateEl.parentElement;
      var host = pill && pill.parentElement;
      var header = document.querySelector('body.dashboard-body header');
      if (host && header && !header.querySelector('[data-theme-toggle]')) {
        var wrap = document.createElement('div');
        wrap.className = 'flex items-center gap-2.5';
        host.insertBefore(wrap, pill);
        wrap.appendChild(createToggle());
        wrap.appendChild(pill);
      }
    }
  }

  /* Button ripple (progressive enhancement, pointer events only) */
  function initRipple() {
    document.addEventListener('pointerdown', function (event) {
      var target = event.target.closest('button, a');
      if (!target) return;
      var rect = target.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      var size = Math.max(rect.width, rect.height) * 2;
      var ripple = document.createElement('span');
      ripple.className = 'ui-ripple';
      ripple.style.width = ripple.style.height = size + 'px';
      ripple.style.left = (event.clientX - rect.left - size / 2) + 'px';
      ripple.style.top = (event.clientY - rect.top - size / 2) + 'px';
      if (getComputedStyle(target).position === 'static') target.style.position = 'relative';
      if (getComputedStyle(target).overflow === 'visible') target.style.overflow = 'hidden';
      target.appendChild(ripple);
      window.setTimeout(function () { ripple.remove(); }, 600);
    });
  }

  /* KPI count-up: animate numeric readouts when their value arrives */
  function animateCount(el, target) {
    var start = null, duration = 750;
    function step(ts) {
      if (!start) start = ts;
      var p = Math.min((ts - start) / duration, 1);
      var eased = 1 - Math.pow(1 - p, 3);
      el.textContent = String(Math.round(target * eased));
      if (p < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }
  function initCountUp() {
    ['todaySchedule', 'pendingCount'].forEach(function (id) {
      var el = document.getElementById(id);
      if (!el) return;
      var observer = new MutationObserver(function () {
        var value = parseInt(el.textContent, 10);
        if (!Number.isNaN(value)) {
          observer.disconnect();
          animateCount(el, value);
        }
      });
      observer.observe(el, { childList: true, characterData: true, subtree: true });
    });
  }

  function initPageProgress() {
    var bar = document.createElement('div');
    bar.className = 'page-progress';
    document.body.appendChild(bar);
    window.setTimeout(function () { bar.remove(); }, 1000);
  }

  function initSkeletonCells() {
    document.querySelectorAll('tbody td').forEach(function (td) {
      if (/loading/i.test(td.textContent || '')) td.classList.add('skeleton-cell');
    });
  }

  function initScrollReveal() {
    if (!('IntersectionObserver' in window)) return;
    var targets = [];
    document.querySelectorAll('main .table-card, main .content-card, main > section, main > article').forEach(function (el) {
      if (targets.indexOf(el) !== -1) return;
      if (el.getBoundingClientRect().top > window.innerHeight * 0.9) targets.push(el);
    });
    if (!targets.length) return;
    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-revealed');
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -8% 0px' });
    targets.forEach(function (el) {
      el.classList.add('reveal-init');
      observer.observe(el);
    });
  }

  /* Soft navigation: swap page content without a full reload.
     Falls back to a normal navigation if anything goes wrong. */
  var SOFT_FILES = ['dashboard.html', 'reservations.html', 'facilities.html', 'facility-addons.html', 'users.html', 'payment-collection.html', 'history.html', 'archive.html', 'reports.html', 'profile.html', 'settings.html'];
  var SOFT_PAGE_MODULES = {
    'history.html': ['/js/history.js', 'initHistoryPage'],
    'archive.html': ['/js/archive.js', 'initArchivePage'],
    'reports.html': ['/js/reports.js', 'initReportsPage'],
    'profile.html': ['/js/profile.js', 'initProfilePage']
  };

  function ensureScript(src, isReady) {
    return new Promise(function (resolve) {
      if (isReady && isReady()) return resolve();
      var base = src.split('/').pop();
      if (document.querySelector('script[src*="' + base + '"]')) return resolve();
      var s = document.createElement('script');
      s.src = src;
      s.onload = resolve;
      s.onerror = resolve;
      document.head.appendChild(s);
    });
  }

  async function ensureDashboardLibs() {
    /* Local vendored copies (js/vendor/) — works with no internet.
       FullCalendar's JS bundle injects its own styles; the old CDN CSS
       URL was a dead 404, so no stylesheet link is needed. */
    if (!window.Chart) {
      await ensureScript('/js/vendor/chart.umd.min.js', function () { return !!window.Chart; });
    }
    if (!window.FullCalendar) {
      await ensureScript('/js/vendor/fullcalendar.global.min.js', function () { return !!window.FullCalendar; });
    }
  }

  async function initSoftPage(file) {
    if (file === 'dashboard.html') await ensureDashboardLibs();
    /* Receipt preview (window.LguReceipt) must exist on every page —
       soft nav does not re-run classic <script> tags from the fetched
       page, so load it explicitly if the entry page did not have it. */
    if (!window.LguReceipt) {
      await ensureScript('/js/receiptLetter.js?v=20261229-03', function () { return !!window.LguReceipt; });
    }
    var dash = await import('/js/dashboard.js');
    if (dash && typeof dash.initPage === 'function') await dash.initPage();
    var conf = SOFT_PAGE_MODULES[file];
    if (conf) {
      var mod = await import(conf[0]);
      if (mod && typeof mod[conf[1]] === 'function') mod[conf[1]]();
    }
  }

  function rightColumnOf(shell) {
    if (!shell || !shell.firstElementChild) return null;
    var kids = Array.from(shell.firstElementChild.children);
    // The content column is the wide flex-1 wrapper (not the mobile backdrop, not the aside)
    return kids.find(function (el) {
      return el.classList.contains('min-w-0') && el.classList.contains('flex-1');
    }) || kids[kids.length - 1] || null;
  }

  async function softNavigate(url, opts) {
    opts = opts || {};
    var target = new URL(url, window.location.href);
    var file = target.pathname.split('/').pop() || 'dashboard.html';
    initPageProgress();
    try {
      var res = await fetch(target.href, { headers: { Accept: 'text/html' } });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      var doc = new DOMParser().parseFromString(await res.text(), 'text/html');
      var newShell = doc.getElementById('appShell');
      var curShell = document.getElementById('appShell');
      var curCol = rightColumnOf(curShell);
      var newCol = rightColumnOf(newShell);
      if (!curShell || !curCol || !newCol) throw new Error('Layout not found');

      curCol.parentElement.replaceChild(document.importNode(newCol, true), curCol);

      Array.from(document.body.children).forEach(function (el) {
        if (el !== curShell && el.tagName !== 'SCRIPT') el.remove();
      });
      Array.from(doc.body.children).forEach(function (el) {
        if (el.id !== 'appShell' && el.tagName !== 'SCRIPT') {
          document.body.appendChild(document.importNode(el, true));
        }
      });

      document.title = doc.title;
      document.body.dataset.page = doc.body.dataset.page || file.replace('.html', '');
      if (opts.push !== false) window.history.pushState({}, '', target.pathname + target.search);
      window.scrollTo(0, 0);
      document.body.classList.remove('sidebar-open');

      injectToggles();
      initSkeletonCells();
      initScrollReveal();
      initCountUp();
      await initSoftPage(file);
    } catch (err) {
      console.error('Soft navigation failed, falling back to full load:', err);
      window.location.href = target.href;
    }
  }

  function initSoftNav() {
    document.addEventListener('click', function (event) {
      var link = event.target.closest ? event.target.closest('a.nav-button[href$=".html"], a.sidebar-profile-card[href$=".html"]') : null;
      if (!link) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
      var href = link.getAttribute('href') || '';
      var file = href.split('#')[0].split('/').pop();
      if (SOFT_FILES.indexOf(file) === -1) return;
      event.preventDefault();
      if (window.location.pathname.endsWith('/' + file)) return;
      softNavigate(link.href);
    });
    window.addEventListener('popstate', function () {
      softNavigate(window.location.href, { push: false });
    });
  }

  function prefetchPages() {
    var run = function () {
      var seen = {};
      document.querySelectorAll('a.nav-button[href$=".html"]').forEach(function (a) {
        var file = (a.getAttribute('href') || '').split('/').pop();
        if (SOFT_FILES.indexOf(file) === -1 || seen[file]) return;
        seen[file] = true;
        fetch(a.href, { credentials: 'same-origin' }).catch(function () {});
      });
    };
    if ('requestIdleCallback' in window) window.requestIdleCallback(run, { timeout: 2500 });
    else window.setTimeout(run, 1200);
  }

  /* Date/time icons: open the native picker when the icon zone at the
     right edge of the field is clicked (native indicator hit areas vary
     by browser, so trigger showPicker() ourselves). */
  function initPickerIcons() {
    document.addEventListener('click', function (event) {
      var input = event.target.closest
        ? event.target.closest('input[type="date"], input[type="time"], input[type="datetime-local"], input[type="month"]')
        : null;
      if (!input || input.disabled || input.readOnly) return;
      var rect = input.getBoundingClientRect();
      var inIconZone = event.clientX >= rect.right - 56 && event.clientX <= rect.right;
      if (!inIconZone) return;
      if (typeof input.showPicker === 'function') {
        try {
          input.focus();
          input.showPicker();
        } catch (e) { /* picker already open or unsupported */ }
      }
    });
  }

  function initSplash() {
    var splash = document.querySelector('.login-splash');
    if (!splash) return;
    var done = false;
    function finish() {
      if (done) return;
      done = true;
      var cs = window.getComputedStyle(splash);
      var alreadyGone = cs.visibility === 'hidden' || parseFloat(cs.opacity) <= 0.05;
      if (!alreadyGone) splash.classList.add('is-dismissed');
      document.body.classList.remove('splash-active');
      window.setTimeout(function () { splash.remove(); }, alreadyGone ? 0 : 350);
    }
    splash.addEventListener('click', finish);
    window.setTimeout(finish, 1700);
  }

  /* Fallback sidebar toggle: on screens <1024px the nav panel is hidden
     off-canvas (-translate-x-full) and only appears via .sidebar-open.
     dashboard.js binds this too, but uses idempotent add/remove, so
     binding here as well is harmless — and keeps the hamburger working
     even if the dashboard module fails to load on a given device.
     Uses event capture-free delegation so soft-nav page swaps keep it. */
  function initSidebarFallback() {
    document.addEventListener('click', function (event) {
      var t = event.target;
      if (!t || !t.closest) return;
      if (t.closest('#sidebarToggle')) {
        document.body.classList.add('sidebar-open');
      } else if (t.closest('#sidebarBackdrop')) {
        document.body.classList.remove('sidebar-open');
      }
    });
    window.addEventListener('resize', function () {
      if (window.innerWidth >= 1024) document.body.classList.remove('sidebar-open');
    });
  }

  function init() {
    applyTheme(currentTheme(), false);
    initSplash();
    injectToggles();
    initRipple();
    initCountUp();
    initPageProgress();
    initSkeletonCells();
    initScrollReveal();
    initPickerIcons();
    initSoftNav();
    prefetchPages();
    initSidebarFallback();
    // Follow OS preference changes only when the user hasn't chosen manually
    if (window.matchMedia) {
      var mq = window.matchMedia('(prefers-color-scheme: dark)');
      var onChange = function (e) { if (!storedTheme()) applyTheme(e.matches ? 'dark' : 'light', true); };
      if (mq.addEventListener) mq.addEventListener('change', onChange);
      else if (mq.addListener) mq.addListener(onChange);
    }
  }

  window.AppTheme = { get: currentTheme, set: function (t) { try { localStorage.setItem(THEME_KEY, t); } catch (e) {} applyTheme(t, true); }, toggle: toggleTheme };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
