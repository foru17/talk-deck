const root = document.documentElement;
const scheme = matchMedia('(prefers-color-scheme: dark)');
const themeKey = 'talk-deck-www-theme';
try {
  const saved = localStorage.getItem(themeKey);
  if (saved === 'dark' || saved === 'light') root.dataset.theme = saved;
} catch { /* Storage may be blocked. */ }

// Keep the local illustration until the same-origin preview has actually rendered.
// A missing deck can fire "load" with an HTML error document.
function revealPreview(frame) {
  const doc = frame.contentDocument;
  if (!doc || frame.classList.contains('ready')) return;
  const ready = () => {
    if (!doc.querySelector('#stage .slide-body')) return false;
    frame.classList.add('ready');
    return true;
  };
  if (ready() || !doc.querySelector('#stage')) return;
  const observer = new MutationObserver(() => {
    if (ready()) observer.disconnect();
  });
  observer.observe(doc.getElementById('stage'), { childList: true, subtree: true });
  setTimeout(() => observer.disconnect(), 10000);
}

document.addEventListener('DOMContentLoaded', () => {
  const theme = document.getElementById('theme');
  const isDark = () => root.dataset.theme ? root.dataset.theme === 'dark' : scheme.matches;
  function updateThemeButton() {
    theme.title = isDark() ? '切换到亮色' : '切换到暗色';
    theme.setAttribute('aria-label', theme.title);
  }
  theme.addEventListener('click', () => {
    root.dataset.theme = isDark() ? 'light' : 'dark';
    try { localStorage.setItem(themeKey, root.dataset.theme); } catch {}
    updateThemeButton();
  });
  scheme.addEventListener('change', updateThemeButton);
  updateThemeButton();

  const menu = document.getElementById('menu');
  const nav = document.getElementById('nav');
  const setMenu = open => {
    menu.setAttribute('aria-expanded', String(open));
    nav.classList.toggle('open', open);
  };
  menu.addEventListener('click', () => setMenu(!nav.classList.contains('open')));
  document.addEventListener('click', event => {
    if (!menu.contains(event.target)) setMenu(false);
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && nav.classList.contains('open')) {
      setMenu(false);
      menu.focus();
    }
  });

  // Bare static hosts serve the two files directly, without the Worker routes.
  if (location.pathname.startsWith('/www/')) {
    for (const link of document.links) {
      if (link.origin !== location.origin) continue;
      if (link.pathname === '/') link.pathname = '/www/index.html';
      if (link.pathname === '/gallery') link.pathname = '/www/gallery.html';
    }
  }

  for (const frame of document.querySelectorAll('iframe')) {
    frame.addEventListener('load', () => revealPreview(frame));
    revealPreview(frame);
  }

  const screens = document.querySelectorAll('.switcher button');
  for (const button of screens) {
    button.addEventListener('click', () => {
      for (const item of screens) {
        item.setAttribute('aria-pressed', String(item === button));
        document.getElementById(item.getAttribute('aria-controls')).hidden = item !== button;
      }
    });
  }

  const cues = document.querySelectorAll('#cue > div');
  const pager = document.querySelectorAll('.pager button');
  pager.forEach((button, index) => button.addEventListener('click', () => {
    cues.forEach((cue, i) => {
      cue.hidden = i !== index;
      pager[i].disabled = i === index;
    });
    document.getElementById('counter').textContent = (index + 1) + ' / ' + cues.length;
  }));
});
