// Site-wide controls from the admin console (/api/settings): a notice, a theme for visitors on Auto,
// and a weather for visitors who haven't picked one. Loaded in <head> before december.js and
// weather.js read the copy kept from the last visit; the fresh one is fetched in the background,
// so a change reaches each visitor on their next page load.
(() => {
  let kept = {};
  try { kept = JSON.parse(localStorage.getItem('jamie-settings') || '{}') || {}; } catch {}
  window.siteSettings = kept;
  addEventListener('DOMContentLoaded', () => {
    const api = window.LUNARION_API_BASE;
    if (!api) return;
    fetch(api + '/api/settings').then(r => r.ok ? r.json() : Promise.reject()).then(s => {
      try { localStorage.setItem('jamie-settings', JSON.stringify({ notice: s.notice || '', theme: s.theme || '', weather: s.weather || '' })); } catch {}
    }).catch(() => {});
  });
})();
