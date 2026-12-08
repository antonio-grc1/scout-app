(function () {
  try {
    var savedTheme = localStorage.getItem('scout-theme');
    var systemDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    var isDark = savedTheme === 'dark' || ((!savedTheme || savedTheme === 'system') && systemDark);
    var root = document.documentElement;

    if (isDark) {
      root.classList.add('dark');
      root.style.colorScheme = 'dark';
    } else {
      root.classList.remove('dark');
      root.style.colorScheme = 'light';
    }

    var customRaw = localStorage.getItem('scout-theme-customization');
    if (customRaw) {
      var cfg = JSON.parse(customRaw);
      root.removeAttribute('data-contrast');

      if (cfg.fontScale === '110%' || cfg.fontScale === '125%') {
        root.style.setProperty('--font-scale', cfg.fontScale);
      }
      if (cfg.logoScale && Number(cfg.logoScale) !== 1) {
        root.style.setProperty('--brand-logo-scale', String(cfg.logoScale));
      }
      if (
        typeof cfg.logoUrl === 'string' &&
        !cfg.logoUrl.includes('..') &&
        (/^\/(?!\/)[a-zA-Z0-9_.\-/% ]+$/.test(cfg.logoUrl.trim()) ||
          /^https:\/\/[a-zA-Z0-9_.\-/:?=&%#]+$/.test(cfg.logoUrl.trim()))
      ) {
        root.style.setProperty('--brand-logo-url', cfg.logoUrl.trim());
      }
    }

    var metaEl = document.querySelector('meta[name="theme-color"]');
    if (metaEl) {
      metaEl.setAttribute('content', isDark ? '#171a24' : '#ffffff');
    }
  } catch {
    // Captura silenciosa para prevenir interrupción si localStorage está bloqueado
  }
})();
