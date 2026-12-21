// 投屏页与讲者视图同步翻页，按 pair id 配对：
// · 同一浏览器：BroadcastChannel（不走网络）。
// · 跨设备（手机遥控 / 手机提词）：WebSocket 连 /api/sync/<id>，由 Worker 里的 Durable Object 转发。
// 两条路同时发，消息带 mid 去重，所以同机也不会翻两次。
//
// 现场可靠性：
// · 投屏页按 slug 保存 pair id，刷新 / 新标签沿用同一房间。
// · 心跳要回执：服务端自动回 pong，两个周期收不到就判死重连（之前半死连接一直挂着不重连）。
// · 页面回到前台 / 网络恢复 / bfcache 恢复时立即探活或重连。
// · 断线期间的状态消息（goto/hello）保留最新一条，连上后补发。
const PING = '{"type":"ping"}';
const PONG = '{"type":"pong"}';

export function pair(role, opts = {}) {
  const slug = location.pathname.split('/')[2];
  const key = 'deck-pair:' + slug;
  const beat = opts.heartbeat ?? 10000;
  const params = new URLSearchParams(location.search);
  // 投屏页：pair 存 localStorage（刷新、新标签都沿用同一房间），不写进地址栏——
  // 共享屏幕时地址栏可见，复制链接发群也不该把观众拉进房间。
  // 副屏 / 手机：pair 来自二维码或「打开副屏」带的 ?pair=，写回地址栏，刷新不丢。
  const deck = role === 'deck';
  const valid = (v) => !!v && /^[a-z0-9]{6,16}$/.test(v);
  const store = (() => { try { return deck ? localStorage : sessionStorage; } catch { return null; } })();
  let id = params.get('pair');
  if (!valid(id)) {
    try { id = store?.getItem(key); } catch {}
    if (!valid(id)) id = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join('');
  }
  try { store?.setItem(key, id); } catch {}
  if (!deck && params.get('pair') !== id) {
    params.set('pair', id);
    try { history.replaceState(history.state, '', `${location.pathname}?${params}${location.hash}`); } catch {}
  }

  const handlers = [];
  const openHandlers = [];
  const seen = new Set();
  const deliver = (m) => {
    if (!m || m.from === role || !m.mid || seen.has(m.mid)) return;
    seen.add(m.mid); if (seen.size > 200) seen.delete(seen.values().next().value);
    handlers.forEach((h) => h(m));
  };
  const bc = 'BroadcastChannel' in window ? new BroadcastChannel(`deck-talk-${slug}-${id}`) : null;
  if (bc) bc.onmessage = (e) => deliver(e.data);

  let ws = null, retry = 0, state = 'off', retryTimer = null, pingAt = 0, pending = null;
  const remote = location.protocol === 'https:' || params.has('ws');
  const setState = (s) => { if (s === state) return; state = s; document.dispatchEvent(new CustomEvent('deck-sync', { detail: s })); };
  function schedule() {
    clearTimeout(retryTimer);
    retryTimer = setTimeout(connect, Math.min(5000, 400 * 2 ** retry++));
  }
  function connect() {
    if (!remote) return;
    clearTimeout(retryTimer);
    if (ws && ws.readyState <= 1) return;
    let sock;
    try { sock = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/sync/${id}`); } catch { schedule(); return; }
    ws = sock; pingAt = 0;
    setState('connecting');
    // 握手被黑洞时浏览器可能很久才放弃：5 秒没连上就自己重来
    setTimeout(() => { if (ws === sock && sock.readyState === 0) { kill(); schedule(); } }, 5000);
    sock.onopen = () => {
      if (ws !== sock) return;
      retry = 0; setState('on');
      if (pending) { const p = pending; pending = null; sock.send(JSON.stringify(p)); }
      openHandlers.forEach((h) => h());
    };
    sock.onmessage = (e) => {
      if (ws !== sock) return;
      pingAt = 0; // 任何来自中继的消息都说明连接是活的
      if (e.data === PONG) return;
      try { deliver(JSON.parse(e.data)); } catch {}
    };
    sock.onclose = () => { if (ws !== sock) return; ws = null; setState('off'); schedule(); };
    sock.onerror = () => { try { sock.close(); } catch {} };
  }
  function kill() {
    const sock = ws; ws = null;
    if (sock) { sock.onclose = null; try { sock.close(); } catch {} }
    setState('off');
  }
  function probe() {
    if (ws?.readyState === 1) { pingAt = Date.now(); ws.send(PING); }
  }
  // 唤醒：连接不在就立刻重连；在就重新发一轮 ping（不用隐藏期间被节流的旧计时判死）
  function wake() {
    if (!remote) return;
    if (!ws || ws.readyState > 1) { retry = 0; connect(); return; }
    probe();
    // 回到前台的探活用短超时：3 秒没任何回包就判死，不等完整心跳周期（期间副屏会误亮绿灯）
    const sock = ws;
    setTimeout(() => { if (ws === sock && pingAt && Date.now() - pingAt >= 2900) { kill(); retry = 0; connect(); } }, 3000);
  }
  connect();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); });
  addEventListener('pageshow', wake);
  addEventListener('online', wake);
  setInterval(() => {
    if (!ws || ws.readyState !== 1 || document.hidden) return;
    if (pingAt && Date.now() - pingAt > beat * 2) { kill(); retry = 0; connect(); return; }
    if (!pingAt) probe();
  }, beat);

  return {
    id,
    get state() { return state; },
    send(msg) {
      const m = { ...msg, from: role, mid: Math.random().toString(36).slice(2) + Date.now().toString(36) };
      seen.add(m.mid);
      bc?.postMessage(m);
      if (ws?.readyState === 1) ws.send(JSON.stringify(m));
      // 断线时只暂存投屏页的当前页（重连后补报）。副屏的 goto 不暂存：断线期间讲者可能已在电脑上翻走，
      // 补发旧 goto 会把大屏拽回去；副屏重连后靠 onOpen 的 hello 向投屏页要当前页。
      else if (remote && deck && m.type === 'goto') pending = m;
    },
    on(h) { handlers.push(h); },
    onOpen(h) { openHandlers.push(h); },
  };
}
