// Settings: profile details and the currency used for all money formatting.
ready.then(async () => {
  try {
    const profile = state.profile ?? await getProfile();
    $('#profileName').value = profile?.full_name ?? '';
    $('#profileCurrency').value = profile?.currency ?? 'USD';
    $('#settingsEmail').textContent = state.user?.email ?? '';
  } catch (error) {
    showToast(friendlyError(error), 'error');
  }
});

$('#profileForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = $('#saveProfile');
  $('#profileError').textContent = '';
  try {
    setButtonLoading(button, true, 'Saving...');
    const data = await updateProfile({
      full_name: $('#profileName').value.trim() || null,
      currency: $('#profileCurrency').value,
    });
    state.profile = data;
    state.currency = data.currency;
    setStored('pf_currency', data.currency);
    showToast('Settings saved', 'success');
  } catch (error) {
    $('#profileError').textContent = friendlyError(error);
  } finally {
    setButtonLoading(button, false);
  }
});

function bindToggle(buttonId, inputId) {
  const button = $(buttonId);
  const input = $(inputId);
  button?.addEventListener('click', () => {
    input.type = input.type === 'password' ? 'text' : 'password';
    button.textContent = input.type === 'password' ? 'Show' : 'Hide';
  });
}

bindToggle('#showNewPassword', '#newPassword');
bindToggle('#showConfirmPassword', '#confirmPassword');
bindPasswordStrength('#newPassword', '#passwordStrength', '#passwordStrengthLabel');

$('#passwordForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = $('#changePassword');
  const password = $('#newPassword').value;
  const confirm = $('#confirmPassword').value;
  const errorBox = $('#passwordError');
  errorBox.textContent = '';
  if (password.length < 8) { errorBox.textContent = 'Password must be at least 8 characters.'; return; }
  if (password !== confirm) { errorBox.textContent = 'Passwords do not match.'; return; }

  setButtonLoading(button, true, 'Updating...');
  try {
    await updatePassword(password);
    $('#newPassword').value = '';
    $('#confirmPassword').value = '';
    showToast('Password updated', 'success');
  } catch (error) {
    errorBox.textContent = friendlyError(error);
  } finally {
    setButtonLoading(button, false);
  }
});

$('#settingsLogout').addEventListener('click', async () => {
  try {
    await logout();
    location.replace('login.html');
  } catch (error) {
    showToast(friendlyError(error), 'error');
  }
});
