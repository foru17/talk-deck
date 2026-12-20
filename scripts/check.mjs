// 校验：页 id 唯一、每页有 layout 实现与口播/操作、引用的素材都存在、时长不超预算。
import { statSync } from 'node:fs';
import { SLIDES, TALK } from '../site/slides.js';
import { layouts } from '../site/layouts.js';

const BUDGET = TALK.budgetSeconds ?? 1200;
const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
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
inspect(TALK.brand, 'brand');
let total = 0;
for (const [i, s] of SLIDES.entries()) {
  if (!s.id || ids.has(s.id)) errs.push(`缺少或重复 id ${s.id}`);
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
  else total += s.seconds;
  console.log(`${String(i + 1).padStart(2, '0')}  ${String(s.seconds).padStart(3)}s  ${String(s.chapter ?? '（缺 chapter）').padEnd(16)} ${s.title}`);
}
for (const ref of refs) {
  const file = new URL(`../site/${ref}`, import.meta.url);
  if (!statSync(file, { throwIfNoEntry: false })?.isFile()) errs.push(`缺素材 ${ref}`);
}
console.log(`\n共 ${SLIDES.length} 页 · ${mmss(total)} / 预算 ${mmss(BUDGET)} · 素材引用 ${refs.size} 个`);
if (total > BUDGET) errs.push('超时');
if (errs.length) { console.error(errs.join('\n')); process.exit(1); }
console.log('CHECK OK');
