import { loadDeck } from '/engine/load.js';
import { esc } from '/engine/shared.js';
import { layouts } from '/engine/layouts.js';
import { icon } from '/engine/icons.js';
import { pair } from '/engine/sync.js';
import qrcode from '/engine/vendor/qrcode.mjs';

const { config, SLIDES, QA, slug, base } = await loadDeck();
const { meta, brand, features = {} } = config;
const $ = (s, el = document) => el.querySelector(s);
const stage = $('#stage');
let index = 0;
let step = 0; // 页内分步：[data-s="n"] 在 step >= n 时出现
// ?preview=1：副屏里的缩略预览，不参与翻页同步，视频不播放。
const PREVIEW = new URLSearchParams(location.search).has('preview');
if (PREVIEW) document.documentElement.classList.add('preview');
const channel = PREVIEW ? { id: '', send() {}, on() {}, onOpen() {} } : pair('deck');

function fmt(sec) { return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`; }
const starts = SLIDES.reduce((acc, _s, i) => { acc.push(i ? acc[i - 1] + SLIDES[i - 1].seconds : 0); return acc; }, []);

const byline = [meta.event, meta.speaker].filter(Boolean).join(' · ');
document.title = [meta.title, meta.subtitle, byline].filter(Boolean).join(' · ');
$('.brand-copy').innerHTML = `${esc(meta.title)}<small>${esc([meta.subtitle, byline].filter(Boolean).join(' · '))}</small>`;
$('.brand').hash = (SLIDES.find(s => s.layout === 'cover') || SLIDES[0]).id;
$('meta[property="og:title"]').content = document.title;
$('meta[name="description"]').content = $('meta[property="og:description"]').content = meta.subtitle || meta.title;

if (meta.ogImage) {
  const image = document.createElement('meta');
  image.setAttribute('property', 'og:image');
  image.content = new URL(meta.ogImage, location.href).href;
  document.head.append(image);
}

function render() {
  const s = SLIDES[index];
  const standalone = ['opener', 'cover', 'end'].includes(s.layout);
  const dark = s.dark ?? standalone;
  stage.className = `slide layout-${s.layout}${dark ? ' dark' : ''}`;
  const chrome = brand?.logo || brand?.text ? `<aside class="slide-brand">${brand.logo ? `<img src="${esc(brand.logo)}" alt="">` : ''}${esc(brand.text)}</aside>` : '';
  const head = standalone ? '' : `<header class="slide-head"><p class="chapter-tag">${esc(s.chapter)}</p><h2>${esc(s.title)}</h2></header>`;
  stage.innerHTML = `${chrome}${head}<div class="slide-body">${layouts[s.layout](s)}</div>`;
  $('#chapter').textContent = s.chapter;
  $('#progress span').style.width = `${((index + 1) / SLIDES.length) * 100}%`;
  if (location.hash.slice(1) !== s.id) history.replaceState(null, '', `${location.search}#${s.id}`);
  if (features.notes !== false) renderNotes();
  if (!PREVIEW) {
    const opener = stage.querySelector('video[data-opener]');
    if (opener) opener.preload = 'auto';
    stage.querySelectorAll('video:not([data-opener]):not([data-play-at])').forEach((v) => { v.muted = true; v.play().catch(() => {}); });
  }
  stage.classList.remove('fx'); void stage.offsetWidth; stage.classList.add('fx');
  applyStep();
}

const maxStep = () => Math.max(0, ...[...stage.querySelectorAll('[data-s], [data-play-at]')].map(e => +(e.dataset.s ?? e.dataset.playAt)));
function applyStep() {
  stage.querySelectorAll('[data-s]').forEach((e) => e.classList.toggle('on', PREVIEW || +e.dataset.s <= step));
  stage.querySelectorAll('video[data-play-at]').forEach((v) => {
    if (!PREVIEW && step >= +v.dataset.playAt) { if (v.paused) v.play().catch(() => {}); } else { v.pause(); v.currentTime = 0; }
  });
  const ms = maxStep();
  $('#page').textContent = `${String(index + 1).padStart(2, '0')} / ${SLIDES.length}${ms ? ` · ${'●'.repeat(step)}${'○'.repeat(ms - step)}` : ''}`;
  channel.send({ type: 'goto', index, step, steps: ms });
}
function next() {
  if (!PREVIEW && SLIDES[index].layout === 'opener') {
    const v = stage.querySelector('[data-opener]');
    if (openerPlay() || (!v.paused && v.currentTime < 1)) return;
  }
  if (step < maxStep()) { step += 1; applyStep(); return; }
  go(index + 1);
}
function prev() {
  if (step > 0) { step -= 1; applyStep(); return; }
  if (index > 0) go(index - 1, true);
}

// 开场片：在开场页上第一次「前进」= 有声播放，播完或再按一次才进封面
function openerPlay() {
  const v = stage.querySelector('video[data-opener]');
  // 视频解不出来（v.error）或已经试过一次时不再拦截前进键，避免翻页笔卡死在开场页
  if (PREVIEW || !v || v.error || v.dataset.tried || !v.paused || v.ended || v.currentTime > 0.05) return false;
  v.dataset.tried = '1';
  v.muted = false; v.currentTime = 0;
  const frame = v.closest('.d-opener');
  v.play().catch((error) => {
    if (error.name !== 'NotAllowedError' || !v.isConnected) return;
    v.muted = true;
    return v.play();
  }).then(() => frame.classList.toggle('playing', !v.paused)).catch(() => {});
  return true;
}
function openerToggle() {
  const v = stage.querySelector('video[data-opener]');
  if (PREVIEW || !v) return;
  if (!v.paused) { v.pause(); stage.querySelector('.d-opener').classList.remove('playing'); }
  else if (!openerPlay()) { v.play().catch(() => {}); stage.querySelector('.d-opener').classList.add('playing'); }
}
function go(i, atEnd = false) {
  // 防止连按误跳过开场片。
  if (SLIDES[index].layout === 'opener') {
    const v = stage.querySelector('video[data-opener]');
    if (v && !v.paused && !v.ended) {
      if (i === index + 1 && v.currentTime < 1) return;
      v.pause();
    }
  }
  index = Math.max(0, Math.min(SLIDES.length - 1, i)); step = 0; render();
  if (atEnd) { step = maxStep(); applyStep(); }
}
// M：当前页所有视频一起开 / 关声音（不用走到电脑前点角上的按钮）
function toggleSound() {
  if (PREVIEW) return;
  const vs = [...stage.querySelectorAll('video:not([data-opener])')];
  if (!vs.length) return;
  const on = vs.some((v) => v.muted);
  vs.forEach((v) => { v.muted = !on; if (on && v.paused && !v.dataset.playAt) v.play().catch(() => {}); });
  stage.querySelectorAll('[data-sound]').forEach((b) => { b.innerHTML = on ? `${icon('volume')}<span>有声</span>` : `${icon('volumeOff')}<span>静音</span>`; b.classList.toggle('on', on); });
}

function renderNotes() {
  const s = SLIDES[index];
  $('#notes-body').innerHTML = `
    <p class="meta">${index + 1}/${SLIDES.length} · ${fmt(starts[index])}–${fmt(starts[index] + s.seconds)} · 本页 ${s.seconds}s</p>
    <h3>口播</h3><p>${esc(s.say)}</p>
    <h3>操作</h3><p>${esc(s.do)}</p>
    ${s.next ? `<h3>转场</h3><p>“${esc(s.next)}”</p>` : `<h3>答疑预案</h3>${QA.map(([q, a]) => `<p><b>${esc(q)}</b><br>${esc(a)}</p>`).join('')}`}`;
}

function toc() {
  if (features.toc === false) return;
  let ch = '';
  $('#toc-list').innerHTML = SLIDES.map((s, i) => {
    const head = s.chapter !== ch ? `<li class="toc-ch">${esc((ch = s.chapter))}</li>` : '';
    return `${head}<li><button data-go="${i}"${i === index ? ' aria-current="true"' : ''}><span>${String(i + 1).padStart(2, '0')}</span>${esc(s.title)}<small>${fmt(starts[i])}</small></button></li>`;
  }).join('');
  $('#toc').showModal();
}

document.addEventListener('click', (e) => {
  const snd = e.target.closest('[data-sound]');
  if (snd) {
    const v = snd.closest('figure').querySelector('video');
    v.muted = !v.muted;
    if (!v.muted && !(v.dataset.playAt && step < +v.dataset.playAt)) v.play();
    snd.innerHTML = v.muted ? `${icon('volumeOff')}<span>静音</span>` : `${icon('volume')}<span>有声</span>`;
    snd.classList.toggle('on', !v.muted);
  }
  if (e.target.closest('[data-opener-play]')) { openerToggle(); return; }
  if (e.target.closest('[data-opener-skip]')) { go(index + 1); return; }
  const g = e.target.closest('[data-go]');
  if (g) { $('#toc').close(); go(Number(g.dataset.go)); }
});

// 工具栏图标
$('#prev').innerHTML = icon('chevL');
$('#next').innerHTML = icon('chevR');
$('#toc-open').innerHTML = `${icon('list')}目录`;
$('#notes-open').innerHTML = `${icon('notes')}讲稿`;
$('#presenter-open').innerHTML = `${icon('monitor')}副屏`;
$('#remote-open').innerHTML = `${icon('mobile')}手机`;
$('#theme').innerHTML = icon('moon');
$('#fullscreen').innerHTML = icon('expand');
$('.brand-mark').innerHTML = icon('mountain');

$('#prev').onclick = prev;
$('#next').onclick = next;
$('#page').onclick = toc;
$('#toc-open').onclick = toc;
$('#notes-open').onclick = () => $('#notes').toggleAttribute('open');
$('#notes-close').onclick = () => $('#notes').removeAttribute('open');
// 全屏：失败（被拒、焦点不在页面、浏览器不支持）时不静默，提示并进入演示模式（不依赖系统全屏）。
const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement;
function toast(text, ms = 4200) {
  document.querySelector('.fs-toast')?.remove();
  const el = document.createElement('div'); el.className = 'fs-toast'; el.role = 'status'; el.textContent = text;
  document.body.appendChild(el); setTimeout(() => el.remove(), ms);
}
function setPresent(on) { document.documentElement.classList.toggle('present', on); }
async function toggleFullscreen() {
  const root = document.documentElement;
  if (fsEl()) { (document.exitFullscreen || document.webkitExitFullscreen).call(document); return; }
  if (root.classList.contains('present')) { setPresent(false); return; }
  try {
    const req = root.requestFullscreen || root.webkitRequestFullscreen;
    if (!req) throw new Error('unsupported');
    await req.call(root);
  } catch {
    setPresent(true);
    toast('系统全屏没打开，已切到演示模式（控件隐藏、画面铺满）。按 P 或 Esc 退出。');
  }
}
$('#fullscreen').onclick = toggleFullscreen;
// 演示模式 / 全屏下鼠标一动，控件浮现 2 秒
let peekT = null;
addEventListener('mousemove', () => {
  const root = document.documentElement;
  if (!root.classList.contains('present') && !fsEl()) return;
  root.classList.add('peek'); clearTimeout(peekT); peekT = setTimeout(() => root.classList.remove('peek'), 2000);
});
$('#presenter-open').onclick = () => window.open(`${base}presenter?pair=${channel.id}#${SLIDES[index].id}`, `deck-presenter-${slug}`, 'width=1280,height=800');
if (!PREVIEW && features.live === true) {
  const button = $('#live-open');
  const liveKey = 'deck-live:' + slug + ':screen';
  let started = false;
  function startScreen() {
    if (started) return;
    started = true;
    try { sessionStorage.setItem(liveKey, '1'); } catch {}
    import('/engine/live.screen.js').then(({ mountScreen }) => mountScreen(slug, config.live?.onscreen));
  }
  let remembered = false;
  try { remembered = sessionStorage.getItem(liveKey) === '1'; } catch {}
  if (remembered || new URLSearchParams(location.search).get('live') === '1') startScreen();
  button.hidden = false;
  button.insertAdjacentHTML('afterbegin', icon('users'));
  button.onclick = () => {
    const url = location.origin + base + 'live';
    const qr = qrcode(0, 'M');
    qr.addData(url);
    qr.make();
    $('#live-qr').innerHTML = qr.createSvgTag({ cellSize: 6, margin: 24, scalable: true });
    $('#live-url').textContent = url;
    $('#live').showModal();
    startScreen();
  };
}
$('#remote-open').onclick = () => {
  const url = `${location.origin}${base}remote?pair=${channel.id}#${SLIDES[index].id}`;
  const qr = qrcode(0, 'M'); qr.addData(url); qr.make();
  $('#remote-qr').innerHTML = qr.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
  $('#remote-url').textContent = url;
  $('#remote-st').textContent = { on: '已连上中继', connecting: '连接中…', off: '未连接（只在本机同步）' }[channel.state] || '—';
  $('#remote').showModal();
};
document.addEventListener('deck-sync', (e) => { const el = $('#remote-st'); if (el) el.textContent = { on: '已连上中继', connecting: '连接中…', off: '未连接（只在本机同步）' }[e.detail]; });
$('#theme').onclick = () => {
  const cur = document.documentElement.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  const nextTheme = cur === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = nextTheme;
  try { localStorage.setItem('deck-theme:' + slug, nextTheme); } catch {}
};

for (const key of ['toc', 'notes', 'presenter', 'remote']) {
  if (features[key] !== false) continue;
  $(`#${key}-open`).remove();
  $(`#${key}-tip`)?.remove();
}
if (features.toc === false) {
  $('#page').disabled = true;
  $('#page').setAttribute('aria-label', '当前页');
}

document.addEventListener('keydown', (e) => {
  if (e.target.closest('input, textarea') || e.metaKey || e.ctrlKey || e.altKey) return;
  if ($('#live').open) return;
  if (e.key.toLowerCase() === 'l' && !$('#live-open').hidden && !document.querySelector('dialog[open]')) $('#live-open').click();
  if ($('#toc').open && e.key !== 'Escape') return;
  if ((e.key === ' ' || e.key === 'Enter') && SLIDES[index].layout === 'opener' && !PREVIEW) {
    e.preventDefault();
    openerToggle();
    return;
  }
  if (['ArrowRight', 'PageDown', ' ', 'ArrowDown'].includes(e.key)) { e.preventDefault(); next(); }
  else if (['ArrowLeft', 'PageUp', 'ArrowUp'].includes(e.key)) { e.preventDefault(); prev(); }
  else if (e.key.toLowerCase() === 'm') toggleSound();
  else if (e.key === 'Home') go(0);
  else if (e.key === 'End') go(SLIDES.length - 1);
  else if (e.key.toLowerCase() === 'g') toc();
  else if (e.key.toLowerCase() === 'n') $('#notes-open')?.click();
  else if (e.code === 'KeyF' || e.key.toLowerCase() === 'f') toggleFullscreen();
  else if (e.code === 'KeyP' || e.key.toLowerCase() === 'p') setPresent(!document.documentElement.classList.contains('present'));
  else if (e.key === 'Escape' && document.documentElement.classList.contains('present') && !document.querySelector('dialog[open]')) setPresent(false);
  else if (e.key.toLowerCase() === 'd') $('#theme').click();
});

let touchX = null;
stage.addEventListener('touchstart', (e) => { touchX = e.touches[0].clientX; }, { passive: true });
stage.addEventListener('touchend', (e) => {
  if (touchX === null) return;
  const dx = e.changedTouches[0].clientX - touchX;
  if (Math.abs(dx) > 60) (dx < 0 ? next : prev)();
  touchX = null;
});

channel.on((msg) => {
  if (msg.type === 'nav') { (msg.dir > 0 ? next : prev)(); channel.send({ type: 'goto', index, step, steps: maxStep() }); }
  else if (msg.type === 'opener') { if (SLIDES[index].layout === 'opener') openerToggle(); }
  else if (msg.type === 'hello') channel.send({ type: 'goto', index, step, steps: maxStep() });
  else if (msg.type === 'goto' && msg.index !== index) { index = msg.index; step = 0; render(); }
});
// 重连成功 / 回到前台时主动报一次当前页，副屏不用等下一次翻页才对齐
const announce = () => channel.send({ type: 'goto', index, step, steps: maxStep() });
channel.onOpen(announce);
document.addEventListener('visibilitychange', () => { if (!document.hidden && !PREVIEW) announce(); });
window.addEventListener('hashchange', () => { const i = SLIDES.findIndex((s) => s.id === location.hash.slice(1)); if (i >= 0 && i !== index) go(i); });

const start = SLIDES.findIndex((s) => s.id === location.hash.slice(1));
go(start >= 0 ? start : 0);
