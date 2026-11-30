// All Supabase Auth logic in one place: register, login, logout, password reset,
// route guard and public-page helpers. Never store passwords or tokens manually;
// supabase-js owns the session in browser storage.
const RETURN_KEY = 'pf_redirect';
const REMEMBER_KEY = 'pf_remember';
const SESSION_COOKIE = 'pf_session';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function hasCookie(name) {
  return document.cookie.split('; ').some((part) => part.startsWith(`${name}=`));
}

function setSessionCookie() {
  // A browser-session cookie (no expiry) is shared by tabs and cleared on close.
  document.cookie = `${SESSION_COOKIE}=1; path=/; SameSite=Lax`;
}

function clearSessionCookie() {
  document.cookie = `${SESSION_COOKIE}=; path=/; Max-Age=0; SameSite=Lax`;
}

// "Remember me" off means the session should disappear when the browser closes.
async function enforceRememberPreference() {
  try {
    if (localStorage.getItem(REMEMBER_KEY) === 'false' && !hasCookie(SESSION_COOKIE)) {
      await supabaseClient.auth.signOut();
    }
  } catch { /* storage may be disabled; keep the normal session behaviour */ }
}

async function getCurrentUser() {
  await enforceRememberPreference();
  const { data, error } = await supabaseClient.auth.getSession();
  if (error) throw error;
  return data.session?.user ?? null;
}

// Call this first on every protected page. Content stays visually hidden until
// the session check finishes, so nothing flashes for logged-out visitors.
async function requireAuth() {
  const user = await getCurrentUser();
  if (user) return user;
  const target = `${location.pathname}${location.search}${location.hash}`;
  try { sessionStorage.setItem(RETURN_KEY, target); } catch { /* storage disabled */ }
  location.replace(`login.html?redirect=${encodeURIComponent(target)}`);
  return null;
}

function getRedirectTarget(fallback = 'index.html') {
  const fromQuery = new URLSearchParams(location.search).get('redirect');
  let target = fromQuery;
  try {
    if (!target) target = sessionStorage.getItem(RETURN_KEY);
    sessionStorage.removeItem(RETURN_KEY);
  } catch { /* storage disabled */ }
  if (!target || !target.startsWith('/') || target.startsWith('//')) return fallback;
  try {
    const url = new URL(target, location.origin);
    return url.origin === location.origin ? `${url.pathname}${url.search}${url.hash}` : fallback;
  } catch { return fallback; }
}

async function register({ fullName, email, password }) {
  const { data, error } = await supabaseClient.auth.signUp({
    email,
    password,
    options: { data: { full_name: fullName } },
  });
  if (error) throw error;
  return data;
}

async function resendConfirmation(email) {
  const { error } = await supabaseClient.auth.resend({ type: 'signup', email });
  if (error) throw error;
}

async function login({ email, password, remember = true }) {
  const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
  if (error) throw error;
  localStorage.setItem(REMEMBER_KEY, remember ? 'true' : 'false');
  if (remember) clearSessionCookie();
  else setSessionCookie();
  return data;
}

async function logout() {
  const { error } = await supabaseClient.auth.signOut();
  if (error) throw error;
  try { sessionStorage.removeItem(RETURN_KEY); } catch { /* storage disabled */ }
}

async function requestPasswordReset(email) {
  const { error } = await supabaseClient.auth.resetPasswordForEmail(email, {
    redirectTo: new URL('reset-password.html', location.href).href,
  });
  if (error) throw error;
}

// Reset the password using the recovery session created by an emailed link.
async function resetPassword(password) {
  const { error } = await supabaseClient.auth.updateUser({ password });
  if (error) throw error;
}

// The Settings page uses the same operation under its previous name.
async function updatePassword(password) {
  await resetPassword(password);
}

function passwordStrength(value) {
  const text = String(value ?? '');
  const checks = {
    length: text.length >= 8,
    mixedCase: /[a-z]/.test(text) && /[A-Z]/.test(text),
    number: /\d/.test(text),
    symbol: /[^A-Za-z0-9]/.test(text),
  };
  const score = Object.values(checks).filter(Boolean).length;
  const label = !text ? '' : score <= 1 ? 'Weak' : score === 2 ? 'Fair' : score === 3 ? 'Good' : 'Strong';
  return { checks, score, label };
}

function bindPasswordStrength(inputId, strengthId, labelId) {
  const input = $(inputId);
  const strength = $(strengthId);
  const label = $(labelId);
  if (!input || !strength) return;
  const update = () => {
    const { score, label: text } = passwordStrength(input.value);
    strength.dataset.score = String(score);
    [...strength.children].forEach((bar, index) => bar.classList.toggle('is-filled', index < score));
    if (label) label.textContent = text;
  };
  input.addEventListener('input', update);
  update();
}

function bindPasswordToggle(buttonId, inputId) {
  const button = $(buttonId);
  const input = $(inputId);
  button?.addEventListener('click', () => {
    if (!input) return;
    input.type = input.type === 'password' ? 'text' : 'password';
    button.textContent = input.type === 'password' ? 'Show' : 'Hide';
  });
}

function bindConfirmMatch(passwordId, confirmId, errorId) {
  const password = $(passwordId);
  const confirm = $(confirmId);
  const error = $(errorId);
  confirm?.addEventListener('input', () => {
    if (error && (!confirm.value || confirm.value === password?.value)) error.textContent = '';
  });
}

function emailProblem(email) {
  if (!email) return 'Enter your email address.';
  if (!EMAIL_RE.test(email)) return 'Enter a valid email address, for example you@example.com.';
  return '';
}

// A recovery link creates a real session; that page must stay open so the
// user can actually choose a new password.
function isRecoveryLink() {
  const query = new URLSearchParams(location.search);
  const hash = new URLSearchParams(location.hash.replace(/^#/, ''));
  return query.get('type') === 'recovery' || hash.get('type') === 'recovery'
    || Boolean(query.get('access_token') || hash.get('access_token'));
}

async function redirectIfLoggedIn() {
  const user = await getCurrentUser();
  if (user) location.replace('index.html');
  return user;
}

function initLogin() {
  const form = $('#login-form');
  if (!form) return;
  bindPasswordToggle('#login-show-password', '#login-password');
  redirectIfLoggedIn();

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = $('#login-submit');
    const email = $('#login-email').value.trim();
    const password = $('#login-password').value;
    const errorBox = $('#auth-error');
    errorBox.textContent = '';

    const problem = emailProblem(email) || (!password ? 'Enter your password.' : '');
    if (problem) { errorBox.textContent = problem; return; }

    setButtonLoading(button, true, 'Logging in...');
    try {
      await login({ email, password, remember: $('#login-remember')?.checked !== false });
      showToast('Welcome back!', 'success');
      location.replace(getRedirectTarget());
    } catch (error) {
      errorBox.textContent = friendlyError(error);
      setButtonLoading(button, false);
    }
  });
}

function initRegister() {
  const form = $('#register-form');
  if (!form) return;
  bindPasswordToggle('#register-show-password', '#register-password');
  bindPasswordToggle('#register-show-confirm', '#register-confirm');
  bindPasswordStrength('#register-password', '#registerStrength', '#registerStrengthLabel');
  bindConfirmMatch('#register-password', '#register-confirm', '#auth-error');
  redirectIfLoggedIn();

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = $('#register-submit');
    const fullName = $('#register-name').value.trim();
    const email = $('#register-email').value.trim();
    const password = $('#register-password').value;
    const confirm = $('#register-confirm').value;
    const errorBox = $('#auth-error');
    const notice = $('#auth-notice');
    errorBox.textContent = '';
    notice.textContent = '';
    notice.hidden = true;

    const problem = (!fullName ? 'Enter your full name.' : '')
      || emailProblem(email)
      || (password.length < 8 ? 'Password must be at least 8 characters.' : '')
      || (password !== confirm ? 'Passwords do not match.' : '');
    if (problem) { errorBox.textContent = problem; return; }

    setButtonLoading(button, true, 'Creating account...');
    try {
      const data = await register({ fullName, email, password });
      if (data.session) {
        showToast('Account created. Welcome!', 'success');
        location.replace('index.html');
      } else {
        notice.hidden = false;
        notice.textContent = 'Check your email to confirm your account, then log in. You can also resend the email below.';
        $('#resendConfirmation').hidden = false;
        setButtonLoading(button, false);
      }
    } catch (error) {
      errorBox.textContent = friendlyError(error);
      setButtonLoading(button, false);
    }
  });

  $('#resendConfirmation')?.addEventListener('click', async (event) => {
    const button = event.currentTarget;
    const email = $('#register-email').value.trim();
    if (!email || !EMAIL_RE.test(email)) {
      $('#auth-error').textContent = 'Enter a valid email address first.';
      return;
    }
    setButtonLoading(button, true, 'Sending...');
    try {
      await resendConfirmation(email);
      showToast('Confirmation email sent.', 'success');
    } catch (error) {
      $('#auth-error').textContent = friendlyError(error);
    } finally {
      setButtonLoading(button, false);
    }
  });
}

function initForgotPassword() {
  const form = $('#forgot-form');
  if (!form) return;
  redirectIfLoggedIn();

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = $('#forgot-submit');
    const email = $('#forgot-email').value.trim();
    const errorBox = $('#auth-error');
    const notice = $('#auth-notice');
    errorBox.textContent = '';
    notice.textContent = '';
    notice.hidden = true;

    const problem = emailProblem(email);
    if (problem) { errorBox.textContent = problem; return; }

    setButtonLoading(button, true, 'Sending...');
    try {
      await requestPasswordReset(email);
      notice.hidden = false;
      notice.textContent = 'If that email has an account, we have sent a password reset link. Check your inbox and spam folder.';
    } catch (error) {
      errorBox.textContent = friendlyError(error);
    } finally {
      setButtonLoading(button, false);
    }
  });
}

function initResetPassword() {
  const form = $('#reset-form');
  if (!form) return;
  bindPasswordToggle('#reset-show-password', '#reset-password');
  bindPasswordToggle('#reset-show-confirm', '#reset-confirm');
  bindPasswordStrength('#reset-password', '#resetStrength', '#resetStrengthLabel');
  bindConfirmMatch('#reset-password', '#reset-confirm', '#auth-error');

  // Logged-in visitors go to the dashboard; recovery sessions stay on this page.
  if (!isRecoveryLink()) redirectIfLoggedIn();

  // A recovery link creates a session that this page needs to set a new password.
  supabaseClient.auth.getSession().then(({ data }) => {
    if (!data.session) {
      $('#auth-error').textContent = 'This reset link is invalid or has expired. Request a new one from the Forgot password page.';
      $('#reset-submit').disabled = true;
    }
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = $('#reset-submit');
    const password = $('#reset-password').value;
    const confirm = $('#reset-confirm').value;
    const errorBox = $('#auth-error');
    errorBox.textContent = '';

    const problem = (password.length < 8 ? 'Password must be at least 8 characters.' : '')
      || (password !== confirm ? 'Passwords do not match.' : '');
    if (problem) { errorBox.textContent = problem; return; }

    setButtonLoading(button, true, 'Updating...');
    try {
      await resetPassword(password);
      showToast('Password updated. Please log in again.', 'success');
      await logout();
      location.replace('login.html');
    } catch (error) {
      errorBox.textContent = friendlyError(error);
      setButtonLoading(button, false);
    }
  });
}

// Initialise after the DOM is ready; utils.js is loaded after this file.
document.addEventListener('DOMContentLoaded', () => {
  initLogin();
  initRegister();
  initForgotPassword();
  initResetPassword();
}, { once: true });
