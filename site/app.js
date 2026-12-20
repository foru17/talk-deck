import { TALK, SLIDES, QA } from './slides.js';
import { esc } from './shared.js';
import { layouts } from './layouts.js';
import { icon } from './icons.js';
import { pair } from './sync.js';
import qrcode from './vendor/qrcode.mjs';

const $ = (s, el = document) => el.querySelector(s);
const stage = $('#stage');
let index = 0;
let step = 0; // 页内分步：[data-s="n"] 在 step >= n 时出现
// ?preview=1：副屏里的缩略预览，不参与翻页同步，视频不播放。
const PREVIEW = new URLSearchParams(location.search).has('preview');
if (PREVIEW) document.documentElement.classList.add('preview');
const channel = PREVIEW ? { id: '', send() {}, on() {} } : pair('deck');

function fmt(sec) { return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`; }
const starts = SLIDES.reduce((acc, _s, i) => { acc.push(i ? acc[i - 1] + SLIDES[i - 1].seconds : 0); return acc; }, []);

const byline = [TALK.event, TALK.speaker].filter(Boolean).join(' · ');
document.title = [TALK.title, TALK.subtitle, byline].filter(Boolean).join(' · ');
$('.brand-copy').innerHTML = `${esc(TALK.title)}<small>${esc([TALK.subtitle, byline].filter(Boolean).join(' · '))}</small>`;
$('.brand').hash = (SLIDES.find(s => s.layout === 'cover') || SLIDES[0]).id;
$('meta[property="og:title"]').content = document.title;
$('meta[name="description"]').content = $('meta[property="og:description"]').content = TALK.subtitle || TALK.title;

function render() {
  const s = SLIDES[index];
  const standalone = ['opener', 'cover', 'end'].includes(s.layout);
  const dark = s.dark ?? standalone;
  stage.className = `slide layout-${s.layout}${dark ? ' dark' : ''}`;
  const brand = TALK.brand;
  const chrome = brand?.logo || brand?.text ? `<aside class="slide-brand">${brand.logo ? `<img src="${esc(brand.logo)}" alt="">` : ''}${esc(brand.text)}</aside>` : '';
  const head = standalone ? '' : `<header class="slide-head"><p class="chapter-tag">${esc(s.chapter)}</p><h2>${esc(s.title)}</h2></header>`;
  stage.innerHTML = `${chrome}${head}<div class="slide-body">${layouts[s.layout](s)}</div>`;
  $('#chapter').textContent = s.chapter;
  $('#progress span').style.width = `${((index + 1) / SLIDES.length) * 100}%`;
  if (location.hash.slice(1) !== s.id) history.replaceState(null, '', `${location.search}#${s.id}`);
  renderNotes();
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
$('#fullscreen').onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen());
$('#presenter-open').onclick = () => window.open(`presenter.html?pair=${channel.id}#${SLIDES[index].id}`, 'deck-presenter', 'width=1280,height=800');
$('#remote-open').onclick = () => {
  const url = `${location.origin}/presenter.html?pair=${channel.id}#${SLIDES[index].id}`;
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
  try { localStorage.setItem('deck-theme', nextTheme); } catch {}
};

document.addEventListener('keydown', (e) => {
  if (e.target.closest('input, textarea') || e.metaKey || e.ctrlKey || e.altKey) return;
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
  else if (e.key.toLowerCase() === 'n') $('#notes').toggleAttribute('open');
  else if (e.key.toLowerCase() === 'f') $('#fullscreen').click();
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
window.addEventListener('hashchange', () => { const i = SLIDES.findIndex((s) => s.id === location.hash.slice(1)); if (i >= 0 && i !== index) go(i); });

const start = SLIDES.findIndex((s) => s.id === location.hash.slice(1));
go(start >= 0 ? start : 0);
