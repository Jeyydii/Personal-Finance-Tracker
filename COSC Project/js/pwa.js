// PWA helpers: service worker, install button, offline banner, friendly errors.
(() => {
  const OFFLINE_MESSAGE = 'You are offline. Your data is saved in your account; reconnect to load or save data or ask the AI.';
  let installPrompt = null;
  let installButton = null;
  let banner = null;

  // Register the service worker with a relative path so both local and root hosting work.
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js')
        .catch((error) => console.warn('Service worker registration failed:', error));
    });
  }

  function addControls() {
    installButton = document.createElement('button');
    installButton.id = 'installAppBtn';
    installButton.type = 'button';
    installButton.className = 'btn btn--soft btn--sm';
    installButton.textContent = 'Install app';
    installButton.hidden = true;
    installButton.addEventListener('click', async () => {
      if (!installPrompt || typeof installPrompt.prompt !== 'function') return;
      installPrompt.prompt();
      await installPrompt.userChoice;
      installPrompt = null;
      installButton.hidden = true;
    });

    banner = document.createElement('div');
    banner.id = 'networkBanner';
    banner.className = 'network-banner';
    banner.setAttribute('role', 'status');
    banner.hidden = true;

    const host = document.querySelector('.topbar, .auth-card') || document.body;
    host.appendChild(installButton);
    document.body.appendChild(banner);
    if (!navigator.onLine) showBanner(false);
  }

  function showBanner(online) {
    if (!banner) return;
    banner.hidden = false;
    banner.textContent = online ? 'Back online. Your data is up to date.' : OFFLINE_MESSAGE;
    if (online) {
      setTimeout(() => {
        if (navigator.onLine && banner) banner.hidden = true;
      }, 4000);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', addControls, { once: true });
  } else {
    addControls();
  }

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    installPrompt = event;
    if (installButton) installButton.hidden = false;
  });
  window.addEventListener('appinstalled', () => {
    installPrompt = null;
    if (installButton) installButton.hidden = true;
  });
  window.addEventListener('offline', () => showBanner(false));
  window.addEventListener('online', () => showBanner(true));

  // Offline Supabase requests get a friendly message instead of a raw fetch error.
  const baseFriendlyError = typeof window.friendlyError === 'function' ? window.friendlyError : null;
  window.friendlyError = function (error) {
    if (!navigator.onLine) return OFFLINE_MESSAGE;
    return baseFriendlyError ? baseFriendlyError(error) : 'Something went wrong. Please try again.';
  };
})();
