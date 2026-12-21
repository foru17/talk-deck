import { readFileSync } from 'node:fs';

// 只读常规色板，排除旧浏览器的纯亮色回退。
const css = readFileSync(new URL('../site/engine/tokens.css', import.meta.url), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '').split('@supports')[0];
const defaults = {};
const brands = new Map();
for (const [, selector, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
  const values = Object.fromEntries([...body.matchAll(/(--[\w-]+)\s*:\s*([^;]+)/g)]
    .map(([, key, value]) => [key, value.trim()]));
  for (const part of selector.split(',')) {
    if (part.trim() === ':root') Object.assign(defaults, values);
    const brand = part.match(/\[data-brand="([\w-]+)"\]/)?.[1];
    if (brand) brands.set(brand, { ...brands.get(brand), ...values });
  }
}

// 只在顶层逗号处分隔，保留 rgb() 内部的逗号。
function resolve(value, palette, dark, depth = 0) {
  if (!value || depth > 16) throw new Error('缺少颜色或变量循环引用');
  const ref = value.match(/^var\((--[\w-]+)\)$/);
  if (ref) return resolve(palette[ref[1]], palette, dark, depth + 1);
  const pair = value.match(/^light-dark\(([\s\S]*)\)$/);
  if (!pair) return value;
  let level = 0;
  for (const [i, char] of [...pair[1]].entries()) {
    if (char === '(') level++;
    if (char === ')') level--;
    if (char === ',' && level === 0) {
      const branch = dark ? pair[1].slice(i + 1) : pair[1].slice(0, i);
      return resolve(branch.trim(), palette, dark, depth + 1);
    }
  }
  throw new Error(`无效的 light-dark 颜色 ${value}`);
}

function rgb(value) {
  if (/^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(value)) {
    const hex = value.length === 4 ? value.slice(1).replace(/./g, '$&$&') : value.slice(1);
    return hex.match(/../g).map(v => parseInt(v, 16) / 255);
  }
  const parts = value.match(/^rgb\((.*)\)$/i)?.[1].trim().split(/\s*,\s*|\s+/);
  if (parts?.length === 3 && parts.every(v => /^(?:\d*\.)?\d+%?$/.test(v))) {
    return parts.map(v => Math.min(1, parseFloat(v) / (v.endsWith('%') ? 100 : 255)));
  }
  throw new Error(`无法解析颜色 ${value}`);
}

function luminance(color) {
  const [r, g, b] = rgb(color).map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

for (const name of ['talkdeck', 'mono', 'warm']) {
  if (!brands.has(name)) throw new Error(`缺少主题 ${name}`);
}
for (const [name, overrides] of brands) {
  const palette = { ...defaults, ...overrides };
  for (const mode of ['light', 'dark']) {
    const brightness = key => luminance(resolve(palette[key], palette, mode === 'dark'));
    for (const bg of ['--surface', '--bg']) {
      const b = brightness(bg);
      const ratio = fg => {
        const a = brightness(fg);
        return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      };
      const ink = ratio('--ink'), muted = ratio('--muted'), accent = ratio('--accent');
      const pass = bg !== '--surface' || (ink >= 4.5 && muted >= 4.5);
      if (!pass) process.exitCode = 1;
      console.log(`${pass ? 'PASS' : 'FAIL'}  ${name} ${mode} / ${bg}  --ink ${ink.toFixed(2)}  --muted ${muted.toFixed(2)}  --accent ${accent.toFixed(2)}`);
    }
  }
}
