// 从指定 deck 生成完整讲稿 SCRIPT.md：node scripts/script.mjs [slug]
import { readFileSync, writeFileSync } from 'node:fs';
import { validateConfig, slidesFor } from '../site/engine/config.js';
const slug = process.argv[2] ?? 'demo';
if (!/^[\w-]+$/.test(slug)) throw new Error('slug 不合法');
const dir = new URL(`../site/d/${slug}/`, import.meta.url);
const config = JSON.parse(readFileSync(new URL('deck.json', dir), 'utf8'));
validateConfig(config);
const { meta } = config;
const { SLIDES: slides, budgetSeconds = 1200, QA = [] } = await import(new URL('slides.js', dir));
const SLIDES = slidesFor(config, slides);
const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const total = SLIDES.reduce((a, s) => a + s.seconds, 0);
let out = `# ${meta.title} · 完整讲稿\n\n${[meta.event, meta.date, meta.time].filter(Boolean).join(' · ')} · ${SLIDES.length} 页 · ${mmss(total)}（上限 ${mmss(budgetSeconds)}）\n`;
let t = 0, ch = null;
SLIDES.forEach((s, i) => {
  if (s.chapter !== ch) {
    ch = s.chapter;
    const dur = SLIDES.filter((x) => x.chapter === ch).reduce((a, x) => a + x.seconds, 0);
    out += `\n## ${ch}（${mmss(dur)}）\n`;
  }
  out += `\n### ${i + 1}. ${s.title}　${mmss(t)}–${mmss(t + s.seconds)}\n\n${s.say}\n\n> 动作：${s.do}\n`;
  if (s.next) out += `\n> 转场：${s.next}\n`;
  t += s.seconds;
});
out += `\n## 问答准备\n\n${QA.map(([q, a]) => `- **${q}** ${a}`).join('\n')}\n`;
writeFileSync(new URL('../SCRIPT.md', import.meta.url), out);
console.log('SCRIPT.md', SLIDES.length, 'pages', mmss(total));
