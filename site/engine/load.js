import { validateConfig, slidesFor } from '/engine/config.js';

function applyTheme({ preset = 'talkdeck', mode = 'auto', tokens = {} }, slug) {
  const root = document.documentElement;
  root.dataset.brand = preset;
  try { mode = localStorage.getItem('deck-theme:' + slug) || mode; } catch {}
  if (mode !== 'auto') root.dataset.theme = mode;
  for (const [key, value] of Object.entries(tokens)) {
    if (Array.isArray(value)) {
      root.style.setProperty(`--${key}-light`, value[0]);
      root.style.setProperty(`--${key}-dark`, value[1]);
    } else root.style.setProperty('--' + key, value);
  }
}

export async function loadDeck() {
  try {
    const slug = location.pathname.match(/^\/d\/([\w-]+)\//)?.[1];
    if (!slug) throw new Error('请从 /d/<slug>/ 打开演讲');
    const base = `/d/${slug}/`;
    const response = await fetch(base + 'deck.json');
    if (!response.ok) throw new Error('找不到 deck.json');
    const config = await response.json();
    validateConfig(config);
    const { SLIDES, QA = [] } = await import(base + 'slides.js');
    const slides = slidesFor(config, SLIDES);
    if (!slides.length) throw new Error('没有可展示的幻灯片');
    document.documentElement.lang = config.meta.lang || 'zh-CN';
    applyTheme(config.theme || {}, slug);
    return { config, SLIDES: slides, QA, slug, base };
  } catch (error) {
    document.title = '无法打开演讲 · Talk Deck';
    const message = document.createElement('p');
    message.role = 'alert';
    message.textContent = `无法打开演讲，请检查 deck.json 和 slides.js。${error.message}`;
    document.body.replaceChildren(message);
    throw error;
  }
}
