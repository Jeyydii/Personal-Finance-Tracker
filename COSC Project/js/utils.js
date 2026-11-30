// Small shared helpers: DOM, money/date formatting, validation, feedback.
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[ch]);
}

// Money is stored as integer cents; format with the profile currency.
function formatMoney(cents, currency = 'USD') {
  const amount = (Number(cents) || 0) / 100;
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(amount);
  } catch {
    return `$${amount.toFixed(2)}`;
  }
}

function formatSignedMoney(cents, currency = 'USD') {
  const value = Number(cents) || 0;
  return `${value >= 0 ? '+' : '-'}${formatMoney(Math.abs(value), currency)}`;
}

function formatDate(iso) {
  if (!iso) return '';
  const date = new Date(`${String(iso).slice(0, 10)}T12:00:00`);
  return Number.isNaN(date.getTime()) ? String(iso) :
    new Intl.DateTimeFormat(undefined, { year: 'numeric', month: 'short', day: 'numeric' }).format(date);
}

function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function currentMonthKey() {
  return todayISO().slice(0, 7);
}

function shiftMonth(monthKey, delta) {
  const [year, month] = monthKey.split('-').map(Number);
  const d = new Date(Date.UTC(year, month - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function monthLabel(monthKey) {
  const [year, month] = monthKey.split('-').map(Number);
  return new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' })
    .format(new Date(Date.UTC(year, month - 1, 1)));
}

function monthRange(monthKey) {
  const [year, month] = monthKey.split('-').map(Number);
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return { start: `${monthKey}-01`, end: `${monthKey}-${String(last).padStart(2, '0')}` };
}

// Returns integer cents or throws a friendly validation error.
function parseAmountToCents(value) {
  const cleaned = String(value ?? '').trim().replace(/,/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) {
    throw new Error('Enter a valid amount, for example 12.50');
  }
  const cents = Math.round(Number(cleaned) * 100);
  if (!Number.isSafeInteger(cents) || cents <= 0) {
    throw new Error('Amount must be greater than zero');
  }
  return cents;
}

function friendlyError(error) {
  const raw = String(error?.message ?? error ?? 'Something went wrong').trim();
  if (/invalid login credentials|invalid email or password/i.test(raw)) return 'Incorrect email or password.';
  if (/email not confirmed/i.test(raw)) return 'Please confirm your email first, or turn off Confirm email in Supabase Auth settings.';
  if (/user already registered|already registered/i.test(raw)) return 'That email is already registered. Try logging in.';
  if (/password should be|weak password|password is too weak/i.test(raw)) return 'Password must be at least 8 characters and hard to guess.';
  if (/expired link|invalid token|otp.*expired|code has expired|recovery.*expired/i.test(raw)) return 'This link is invalid or has expired. Request a new reset link.';
  if (/same password/i.test(raw)) return 'Choose a password you have not used before.';
  if (/row-level security|permission denied/i.test(raw)) return 'Access denied by row level security. Check the policies in schema.sql.';
  if (/invalid api key/i.test(raw)) return 'Invalid API key. Check the publishable key in js/supabaseClient.js.';
  if (/failed to fetch|networkerror|fetch failed|load failed/i.test(raw)) return 'Could not reach Supabase. Check your connection and the project URL.';
  return raw;
}

let toastTimer;
function showToast(message, type = 'info') {
  let root = $('#toast-root');
  if (!root) {
    root = document.createElement('div');
    root.id = 'toast-root';
    root.setAttribute('aria-live', 'polite');
    document.body.appendChild(root);
  }
  root.innerHTML = `<div class="toast toast--${escapeHtml(type)}" role="status">${escapeHtml(message)}</div>`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { root.innerHTML = ''; }, 5500);
}

function setButtonLoading(button, loading, loadingText = 'Working...') {
  if (!button) return;
  if (loading) {
    button.dataset.originalText = button.textContent;
    button.disabled = true;
    button.textContent = loadingText;
  } else {
    button.disabled = false;
    button.textContent = button.dataset.originalText ?? button.textContent;
  }
}

function debounce(fn, ms = 250) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), ms);
  };
}

function getStored(key, fallback = null) {
  try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; }
}

function setStored(key, value) {
  try { localStorage.setItem(key, value); } catch { /* storage disabled */ }
}

function emptyState(title, message = '') {
  return `<div class="empty-state">
    <div class="empty-state__mark" aria-hidden="true"></div>
    <h3>${escapeHtml(title)}</h3>
    ${message ? `<p>${escapeHtml(message)}</p>` : ''}
  </div>`;
}
