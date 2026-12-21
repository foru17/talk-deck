import { loadDeck } from '/engine/load.js';
import { esc } from '/engine/shared.js';
import { pair } from '/engine/sync.js';

const { config, SLIDES, QA, base, slug } = await loadDeck();
document.title = `讲者视图 · ${config.meta.title}`;
const $ = (s) => document.querySelector(s);
const channel = pair('presenter');
if (config.features?.live === true && !new URLSearchParams(location.search).has('preview')) {
  const panel = $('#presenter-live'), current = $('#current-live'), recent = $('#recent-live');
  const button = $('#connect-live');
  button.hidden = false;
  button.onclick = async () => {
    button.disabled = true;
    const { connectLive, bubble } = await import('/engine/live.shared.js');
    button.hidden = true;
    panel.hidden = false;
    $('#presenter-live a').href = base + 'admin';
    connectLive(slug, 'presenter', msg => {
      if (msg.t === 'connected') recent.replaceChildren();
      if (msg.t === 'state') current.replaceChildren(msg.onscreen ? bubble(msg.onscreen) : '暂无上屏留言');
      if (msg.t === 'offline' || msg.t === 'err') current.textContent = '直播连接中断';
      if (msg.t === 'msg') {
        recent.prepend(bubble(msg));
        if (recent.childElementCount > 5) recent.lastElementChild.remove();
      }
    });
  };
}
const PHONE = matchMedia('(max-width: 700px) and (max-aspect-ratio: 1/1)');
PHONE.addEventListener('change', () => render());
// 手机遥控：连上中继后先打个招呼，投屏页回当前页
const hello = () => channel.send({ type: 'hello' });
channel.onOpen?.(hello);
// 回到前台（平板切回浏览器、解锁）时也打招呼，让投屏页重报当前页
document.addEventListener('visibilitychange', () => { if (!document.hidden) hello(); });
const CONN_TEXT = { on: '已连上投屏页中继', connecting: '正在连接…', off: '未连接 · 自动重连中' };
const showConn = (st) => {
  for (const sel of ['#mconn', '#dconn']) { const el = document.querySelector(sel); if (el) el.className = `conn ${st}`; }
  const t = document.getElementById('dconn-t'); if (t) t.textContent = CONN_TEXT[st] || '';
};
document.addEventListener('deck-sync', (e) => showConn(e.detail));
showConn(channel.state);
// 翻页没收到投屏页回执：本地先翻（兜底），但要让讲者看见“两边可能已经不一致”
const nack = (on) => { const el = document.getElementById('nack'); if (el) el.hidden = !on; };
let index = Math.max(0, SLIDES.findIndex((s) => s.id === location.hash.slice(1)));
let t0 = null;
const TOTAL = SLIDES.reduce((a, s) => a + s.seconds, 0);
const starts = SLIDES.reduce((acc, s, i) => { acc.push(i ? acc[i - 1] + SLIDES[i - 1].seconds : 0); return acc; }, []);
const fmt = (sec) => `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

function render() {
  const s = SLIDES[index];
  const mp = document.getElementById('mplay'); if (mp) mp.hidden = s.layout !== 'opener';
  const n = SLIDES[index + 1];
  $('#cur').innerHTML = `<small>${String(index + 1).padStart(2, '0')}/${SLIDES.length}</small>${esc(s.title)}`;
  $('#nxt').textContent = n ? n.title : '最后一页 → 进入问答';
  $('#cur-lab').textContent = `${s.chapter} · ${s.seconds}s${stepInfo}`;
  $('#mcur').textContent = `${index + 1}/${SLIDES.length} ${s.title}`;
  $('#mlab').textContent = `${s.seconds}s${stepInfo}${n ? ' · 下页：' + n.title : ''}`;
  $('#nxt-lab').textContent = n ? `${n.chapter} · ${n.seconds}s` : '';
  $('#nx-box').hidden = !n;
  $('#nx-say').textContent = n ? n.say : '';
  renderAgenda();
  $('#budget').textContent = `本页预算 ${s.seconds}s · 计划 ${fmt(starts[index])}–${fmt(starts[index] + s.seconds)} / 总 ${fmt(TOTAL)}`;
  $('#say').textContent = s.say;
  if (PHONE.matches) $('.script').scrollTop = 0;
  $('#do').textContent = s.do;
  $('#next').textContent = s.next ? `“${s.next}”` : '—';
  $('#qa-box').hidden = Boolean(n);
  $('#qa').innerHTML = QA.map(([q, a]) => `<p><b>${esc(q)}</b><br>${esc(a)}</p>`).join('');
  history.replaceState(null, '', `?pair=${channel.id}#${s.id}`);
  thumb('#next-frame', '#next-thumb', n);
  if (!mirror) thumb('#cur-frame', '#cur-thumb', s);
}

function renderAgenda() {
  let ch = '';
  $('#agenda').innerHTML = SLIDES.map((x, i) => {
    const head = x.chapter !== ch ? `<li class="ch">${esc((ch = x.chapter))}</li>` : '';
    return `${head}<li><button data-go="${i}"${i === index ? ' aria-current="true"' : ''} class="${i < index ? 'done' : ''}"><span class="n">${String(i + 1).padStart(2, '0')}</span><span>${esc(x.title)}</span><span class="t">${fmt(starts[i])}</span></button></li>`;
  }).join('');
  $('#agenda [aria-current="true"]')?.scrollIntoView({ block: 'nearest' });
}
$('#agenda').addEventListener('click', (e) => { const b = e.target.closest('[data-go]'); if (b) go(+b.dataset.go); });

// 实时画面：用浏览器“共享屏幕”选中投屏窗口，副屏直接看到观众看到的（含现场演示）。
let mirror = null;
const mbtn = document.createElement('button');
mbtn.id = 'mirror'; mbtn.textContent = '实时画面';
mbtn.title = '选中投屏窗口，副屏同步显示观众看到的画面';
mbtn.style.cssText = 'margin-left:auto;width:6.5em;text-align:center;border:1px solid var(--line);background:var(--surface-2);color:var(--ink);border-radius:8px;padding:.25em .7em;font-size:.95em;cursor:pointer;letter-spacing:0';
$('.tcur .lab').appendChild(mbtn);
mbtn.onclick = async () => {
  if (mirror) { mirror.getTracks().forEach((t) => t.stop()); return; }
  try {
    mirror = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 15 }, audio: false, preferCurrentTab: false, selfBrowserSurface: 'exclude' });
  } catch { mirror = null; return; }
  const v = document.createElement('video');
  v.id = 'mirror-video'; v.autoplay = true; v.muted = true; v.playsInline = true; v.srcObject = mirror;
  v.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:contain;background:#000';
  $('#cur-thumb').appendChild(v); $('#cur-frame').hidden = true;
  mbtn.textContent = '停止镜像'; mbtn.style.background = 'var(--accent-soft)';
  mirror.getVideoTracks()[0].addEventListener('ended', () => {
    v.remove(); mirror = null; $('#cur-frame').hidden = false;
    mbtn.textContent = '实时画面'; mbtn.style.background = 'var(--surface-2)'; render();
  });
};

// 缩略图：同一个分享页以 ?preview=1 渲染（不同步、不加载实时演示），换页只改 hash。
function thumb(frameSel, boxSel, slide) {
  if (PHONE.matches) return;
  const f = $(frameSel), box = $(boxSel);
  box.classList.toggle('end', !slide);
  f.hidden = !slide;
  if (!slide) { if (!box.querySelector('span')) box.insertAdjacentHTML('beforeend', '<span>没有下一页了</span>'); return; }
  box.querySelector('span')?.remove();
  if (!f.src) f.src = `${base}?preview=1#${slide.id}`;
  else if (f.contentWindow) f.contentWindow.location.hash = slide.id;
  f.style.transform = `scale(${box.clientWidth / 1440})`;
}
new ResizeObserver(() => { ['#next-frame', '#cur-frame'].forEach((sel) => { const f = $(sel); f.style.transform = `scale(${f.parentElement.clientWidth / 1440})`; }); }).observe(document.body);

function go(i, broadcast = true) {
  if (broadcast) stepInfo = '';
  index = Math.max(0, Math.min(SLIDES.length - 1, i));
  render();
  if (broadcast && $('#follow').checked) channel.send({ type: 'goto', index });
}

// 翻页交给投屏页处理（页内分步、开场片防误触都在那边）；投屏页没开时 400ms 后本地翻页。
let acked = true, stepInfo = '';
function nav(dir) {
  if (!$('#follow').checked) { go(index + dir); return; }
  acked = false;
  channel.send({ type: 'nav', dir });
  setTimeout(() => { if (!acked) { go(index + dir, false); nack(true); } }, 400);
}
channel.on((m) => {
  if (m.type !== 'goto' || !$('#follow').checked) return;
  acked = true; nack(false);
  stepInfo = m.steps ? ` · 分步 ${m.step}/${m.steps}` : '';
  go(m.index, false);
});
$('#open').onclick = () => window.open(`${base}?pair=${channel.id}#${SLIDES[index].id}`, `deck-main-${slug}`);
$('#prev').onclick = () => nav(-1);
// 手机上保持亮屏（翻页时顺手申请）
let wake = null;
const keepAwake = async () => { try { if (!wake && navigator.wakeLock) { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); } } catch {} };
document.addEventListener('visibilitychange', () => { if (!document.hidden) keepAwake(); });
$('#mprev').onclick = () => { keepAwake(); nav(-1); };
$('#mnext').onclick = () => { keepAwake(); nav(1); };
$('#mplay').onclick = () => { keepAwake(); channel.send({ type: 'opener' }); };
$('#mminus').onclick = () => setK(k - .1);
$('#mplus').onclick = () => setK(k + .1);
$('#mstart').onclick = () => { keepAwake(); $('#start').click(); $('#mstart').textContent = t0 ? '暂停' : '计时'; };
$('#nextb').onclick = () => nav(1);
$('#start').onclick = () => { t0 = t0 ? null : Date.now() - 0; $('#start').textContent = t0 ? '暂停' : '开始计时'; };
$('#reset').onclick = () => { t0 = null; $('#timer').textContent = '00:00'; $('#start').textContent = '开始计时'; };
let k = 1;
try { k = +localStorage.getItem('deck-presenter-k') || 1; } catch {}
const setK = (v) => { k = Math.max(.7, Math.min(1.8, v)); document.documentElement.style.setProperty('--k', k); try { localStorage.setItem('deck-presenter-k', k); } catch {} };
setK(k);
$('#aminus').onclick = () => setK(k - .1);
$('#aplus').onclick = () => setK(k + .1);
$('#theme').onclick = () => { const d = document.documentElement; d.dataset.theme = d.dataset.theme === 'dark' ? 'light' : 'dark'; };
document.addEventListener('keydown', (e) => {
  if (['ArrowRight', 'PageDown', ' ', 'ArrowDown'].includes(e.key)) { e.preventDefault(); nav(1); }
  if (['ArrowLeft', 'PageUp', 'ArrowUp'].includes(e.key)) { e.preventDefault(); nav(-1); }
});
setInterval(() => {
  if (!t0) return;
  const sec = (Date.now() - t0) / 1000;
  $('#timer').textContent = fmt(sec); $('#mtimer').textContent = fmt(sec);
  $('#mtimer').classList.toggle('over', sec > starts[index] + SLIDES[index].seconds + 15);
  $('#timer').classList.toggle('over', sec > starts[index] + SLIDES[index].seconds + 15);
}, 500);
render();
