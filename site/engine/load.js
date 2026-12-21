import { validateConfig, slidesFor } from '/engine/config.js';

function applyTheme({ preset = 'talkdeck', mode = 'auto' }, slug, tokens) {
  const root = document.documentElement;
  root.dataset.brand = preset;
  try { mode = localStorage.getItem('deck-theme:' + slug) || mode; } catch {}
  if (mode !== 'auto') root.dataset.theme = mode;
  const adaptive = CSS.supports('color', 'light-dark(#000, #fff)');
  for (const [key, value] of Object.entries(tokens)) {
    const css = Array.isArray(value) ? (adaptive ? `light-dark(${value.join(', ')})` : value[0]) : value;
    root.style.setProperty('--' + key, css);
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
    const { tokens } = validateConfig(config, { ignoreUnknownTokens: true });
    const { SLIDES, QA = [] } = await import(base + 'slides.js');
    const slides = slidesFor(config, SLIDES);
    if (!slides.length) throw new Error('没有可展示的幻灯片');
    document.documentElement.lang = config.meta.lang || 'zh-CN';
    applyTheme(config.theme || {}, slug, tokens);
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
