// Shared authenticated shell: navigation, month switcher, theme, sign out.
const state = {
  user: null,
  profile: null,
  name: '',
  currency: getStored('pf_currency', 'USD'),
  month: getStored('pf_month', currentMonthKey()),
};

const monthListeners = new Set();

function onMonthChange(callback) {
  monthListeners.add(callback);
  return () => monthListeners.delete(callback);
}

function setMonth(monthKey) {
  state.month = monthKey;
  setStored('pf_month', monthKey);
  const label = $('#monthLabel');
  if (label) label.textContent = monthLabel(monthKey);
  monthListeners.forEach((callback) => callback(monthKey));
}

const ICONS = {
  dashboard: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="10" width="7" height="11" rx="1"/><rect x="3" y="12" width="7" height="9" rx="1"/>',
  transactions: '<path d="M4 7h16M4 12h16M4 17h10"/><path d="m17 15 3 2-3 2"/>',
  budgets: '<path d="M4 20V10m6 10V4m6 16v-7m6 7V8"/>',
  categories: '<path d="M4 5h6l2 3h8v11H4z"/><path d="M4 5v14"/>',
  insights: '<path d="M21 12a8 8 0 0 1-8 8H7l-4 2 1-5a8 8 0 1 1 17-5Z"/><path d="M9 11h6M9 15h4"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-2.8 2.8-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.6V21h-4v-.1a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1-2.8-2.8.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.6-1H3v-4h.1a1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.3-1.9l-.1-.1 2.8-2.8.1.1a1.7 1.7 0 0 0 1.9.3 1.7 1.7 0 0 0 1-1.6V3h4v.1a1.7 1.7 0 0 0 1 1.6 1.7 1.7 0 0 0 1.9-.3l.1-.1 2.8 2.8-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.6 1H21v4h-.1a1.7 1.7 0 0 0-1.5 1Z"/>',
};

function icon(name) {
  return `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] ?? ''}</svg>`;
}

function shellHtml() {
  const links = [
    ['dashboard', 'index.html', 'Overview'],
    ['transactions', 'transactions.html', 'Transactions'],
    ['budgets', 'budgets.html', 'Budgets'],
    ['categories', 'categories.html', 'Categories'],
    ['insights', 'insights.html', 'Ask AI'],
    ['settings', 'settings.html', 'Settings'],
  ];
  const active = document.body.dataset.page || 'dashboard';
  return `
    <aside class="sidebar" id="sidebar">
      <a class="brand" href="index.html">
        <span class="brand__mark">PF</span>
        <span class="brand__text">Finance <small>Insight Tracker</small></span>
      </a>
      <nav class="side-nav" aria-label="Main navigation">
        ${links.map(([key, href, label]) => `
          <a href="${href}" class="side-link ${key === active ? 'is-active' : ''}" ${key === active ? 'aria-current="page"' : ''}>
            ${icon(key)}<span>${label}</span>
          </a>`).join('')}
      </nav>
      <div class="side-foot">
        <span class="side-foot__dot"></span> Your data stays in your Supabase project
      </div>
    </aside>
    <div class="nav-overlay" id="navOverlay" hidden></div>
    <header class="topbar">
      <button class="icon-btn menu-btn" id="sidebarToggle" type="button" aria-label="Open navigation" aria-expanded="false">
        <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>
      </button>
      <div class="month-nav">
        <button class="icon-btn" id="prevMonth" type="button" aria-label="Previous month">&lsaquo;</button>
        <span class="month-nav__label" id="monthLabel">${monthLabel(state.month)}</span>
        <button class="icon-btn" id="nextMonth" type="button" aria-label="Next month">&rsaquo;</button>
      </div>
      <div class="topbar__spacer"></div>
      <button class="icon-btn" id="themeToggle" type="button" aria-label="Toggle dark mode" title="Toggle dark mode"></button>
      <div class="user-menu">
        <button class="user-menu__button" id="userMenuBtn" type="button" aria-haspopup="true" aria-expanded="false" aria-controls="userMenuDropdown">
          <span class="user-menu__avatar" id="userAvatar" aria-hidden="true"></span>
          <span class="user-menu__name" id="userMenuName"></span>
        </button>
        <div class="user-menu__dropdown" id="userMenuDropdown" hidden>
          <div class="user-menu__identity">
            <strong id="userName"></strong>
            <span class="user-email" id="userEmail"></span>
          </div>
          <a class="user-menu__link" href="settings.html">Settings</a>
          <button class="btn btn--ghost btn--sm" id="logoutBtn" type="button">Log out</button>
        </div>
      </div>
    </header>`;
}

function applyTheme(isDark) {
  document.documentElement.classList.toggle('dark', isDark);
  setStored('pf_theme', isDark ? 'dark' : 'light');
  const toggle = $('#themeToggle');
  if (toggle) {
    toggle.setAttribute('aria-label', isDark ? 'Switch to light mode' : 'Switch to dark mode');
    toggle.innerHTML = isDark
      ? '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5M17.5 17.5 19 19M19 5l-1.5 1.5M6.5 17.5 5 19"/></svg>'
      : '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5Z"/></svg>';
  }
}

function closeSidebar() {
  document.body.classList.remove('sidebar-open');
  const overlay = $('#navOverlay');
  if (overlay) overlay.hidden = true;
  const toggle = $('#sidebarToggle');
  if (toggle) toggle.setAttribute('aria-expanded', 'false');
}

async function init() {
  const user = await requireAuth();
  if (!user) return;
  state.user = user;

  try {
    state.profile = await getProfile();
    state.currency = state.profile?.currency || 'USD';
    setStored('pf_currency', state.currency);
  } catch {
    state.currency = getStored('pf_currency', 'USD');
  }
  state.name = state.profile?.full_name || user.user_metadata?.full_name || user.email?.split('@')[0] || 'My account';

  const shell = $('#shell');
  if (shell) shell.innerHTML = shellHtml();
  applyTheme(getStored('pf_theme', 'light') === 'dark');

  const name = $('#userName');
  if (name) name.textContent = state.name;
  const menuName = $('#userMenuName');
  if (menuName) menuName.textContent = state.name;
  const email = $('#userEmail');
  if (email) email.textContent = user.email ?? '';
  const avatar = $('#userAvatar');
  if (avatar) avatar.textContent = state.name.trim().charAt(0).toUpperCase() || 'P';

  $('#prevMonth')?.addEventListener('click', () => setMonth(shiftMonth(state.month, -1)));
  $('#nextMonth')?.addEventListener('click', () => setMonth(shiftMonth(state.month, 1)));
  $('#themeToggle')?.addEventListener('click', () => applyTheme(!document.documentElement.classList.contains('dark')));
  const userMenuBtn = $('#userMenuBtn');
  const userMenuDropdown = $('#userMenuDropdown');
  const toggleUserMenu = (open) => {
    if (!userMenuDropdown) return;
    userMenuDropdown.hidden = !open;
    userMenuBtn?.setAttribute('aria-expanded', String(open));
  };
  userMenuBtn?.addEventListener('click', () => toggleUserMenu(userMenuDropdown.hidden));
  document.addEventListener('click', (event) => {
    if (userMenuDropdown && !userMenuDropdown.hidden && !event.target.closest('.user-menu')) toggleUserMenu(false);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') toggleUserMenu(false);
  });
  $('#logoutBtn')?.addEventListener('click', async () => {
    try {
      await logout();
      location.replace('login.html');
    } catch {
      showToast('Could not log out. Please try again.', 'error');
    }
  });

  $('#sidebarToggle')?.addEventListener('click', () => {
    const open = document.body.classList.toggle('sidebar-open');
    const overlay = $('#navOverlay');
    if (overlay) overlay.hidden = !open;
    $('#sidebarToggle')?.setAttribute('aria-expanded', String(open));
  });
  $('#navOverlay')?.addEventListener('click', closeSidebar);
  document.querySelectorAll('.side-link').forEach((link) => link.addEventListener('click', closeSidebar));

  // Logout or session expiry in any tab sends every other tab to the login page.
  supabaseClient.auth.onAuthStateChange((event, session) => {
    if (event === 'SIGNED_OUT' || !session) {
      location.replace('login.html');
    } else if (event === 'TOKEN_REFRESHED') {
      state.user = session.user;
    }
  });

  setMonth(state.month);
  document.body.classList.add('auth-ready');
  document.dispatchEvent(new CustomEvent('pf:ready'));
}

const ready = new Promise((resolve) => {
  const start = async () => {
    try { await init(); } catch (error) { console.error('Shell setup failed:', error); }
    resolve();
  };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start, { once: true });
  } else {
    start();
  }
});
