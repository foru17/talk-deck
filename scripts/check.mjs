// 校验：页 id 唯一、每页有 layout 实现与口播/操作、引用的素材都存在、时长不超预算。
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { validateConfig, slidesFor } from '../site/engine/config.js';

// Node 下将版式模块的站点绝对路径映射到 site/。
registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith('/engine/')) specifier = new URL('../site' + specifier, import.meta.url).href;
    return next(specifier, context);
  },
});
const { layouts } = await import('../site/engine/layouts.js');
const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

async function check(dir) {
  const config = JSON.parse(readFileSync(new URL('deck.json', dir), 'utf8'));
  const { onscreen = 'toast', moderation = 'pre', maxViewers = 300 } = config.live ?? {};
  if (!['toast', 'sidebar'].includes(onscreen)) throw new Error('live.onscreen 必须为 toast 或 sidebar');
  if (!['pre', 'post'].includes(moderation)) throw new Error('live.moderation 必须为 pre 或 post');
  if (!Number.isSafeInteger(maxViewers) || maxViewers < 1 || maxViewers > 300) throw new Error('live.maxViewers 必须为 1–300 的整数');
  // 浏览器的旧校验器只认识 pre。审核模式已单独检查，其余字段继续共用校验。
  validateConfig(moderation === 'post' ? { ...config, live: { ...config.live, moderation: 'pre' } } : config);
  const { SLIDES: slides, budgetSeconds: BUDGET = 1200 } = await import(new URL('slides.js', dir));
  if (!Array.isArray(slides)) throw new Error('缺少 SLIDES 数组');
  const SLIDES = slidesFor(config, slides);
  const refs = new Set();
  const errs = [];
  const ids = new Set();

  function inspect(value, id) {
    if (typeof value === 'string') {
      const match = value.match(/^(?:\.\/|\/)?(assets\/[^?#]+)/);
      if (match) refs.add(match[1]);
    } else if (value && typeof value === 'object') {
      for (const [key, child] of Object.entries(value)) {
        if (['step', 'playAt'].includes(key) && (!Number.isSafeInteger(child) || child < 0)) {
          errs.push(`${id}: ${key} 必须为非负整数`);
        }
        inspect(child, id);
      }
    }
  }

  if (!Number.isSafeInteger(BUDGET) || BUDGET <= 0) errs.push('budgetSeconds 必须为正整数');
  if (!SLIDES.length) errs.push('缺少幻灯片');
  inspect(config.brand, 'brand');
  inspect(config.meta.ogImage, 'ogImage');
  let total = 0;
  for (const s of slides) {
    if (typeof s.id !== 'string' || !s.id.trim() || ids.has(s.id)) errs.push(`缺少或重复 id ${s.id}`);
    ids.add(s.id);
    if (!Object.hasOwn(layouts, s.layout) || typeof layouts[s.layout] !== 'function') {
      errs.push(`${s.id}: 缺 layout ${s.layout}`);
    } else {
      try { layouts[s.layout](s); }
      catch (err) { errs.push(`${s.id}: ${s.layout} 渲染失败，${err.message}`); }
    }
    inspect(s.data, s.id);
    if (!s.say || !s.do) errs.push(`${s.id}: 缺口播或操作`);
    if (!Number.isSafeInteger(s.seconds) || s.seconds <= 0) errs.push(`${s.id}: seconds 必须为正整数`);
  }
  for (const [i, s] of SLIDES.entries()) {
    total += s.seconds;
    console.log(`${String(i + 1).padStart(2, '0')}  ${String(s.seconds).padStart(3)}s  ${String(s.chapter ?? '（缺 chapter）').padEnd(16)} ${s.title}`);
  }
  for (const ref of refs) {
    const file = new URL(ref, dir);
    if (!file.href.startsWith(new URL('assets/', dir).href) || !statSync(file, { throwIfNoEntry: false })?.isFile()) errs.push(`缺素材 ${ref}`);
  }
  console.log(`\n共 ${SLIDES.length} 页 · ${mmss(total)} / 预算 ${mmss(BUDGET)} · 素材引用 ${refs.size} 个`);
  if (total > BUDGET) errs.push('超时');
  if (errs.length) throw new Error(errs.join('\n'));
}

const { values } = parseArgs({ options: { 'deck-dir': { type: 'string' } } });
const root = values['deck-dir'] ? pathToFileURL(values['deck-dir'] + '/') : new URL('../site/d/', import.meta.url);
const decks = readdirSync(root, { withFileTypes: true }).filter(entry => entry.isDirectory());
if (!decks.length) throw new Error('未找到 deck 目录');
for (const { name } of decks) {
  console.log(`\n[${name}]`);
  try {
    if (!/^[\w-]+$/.test(name)) throw new Error('slug 不合法');
    await check(new URL(name + '/', root));
  } catch (err) {
    console.error(`[${name}] ${err.message}`);
    process.exitCode = 1;
  }
}
if (!process.exitCode) console.log('CHECK OK');
