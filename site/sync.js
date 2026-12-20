// 投屏页与讲者视图同步翻页，按 pair id 配对：
// · 同一浏览器：BroadcastChannel（不走网络）。
// · 跨设备（手机遥控 / 手机提词）：WebSocket 连 /sync/<id>，由 Worker 里的 Durable Object 转发。
// 两条路同时发，消息带 mid 去重，所以同机也不会翻两次。
export function pair(role) {
  const params = new URLSearchParams(location.search);
  let id = params.get('pair');
  if (!id || !/^[a-z0-9]{6,16}$/.test(id)) {
    try { id = sessionStorage.getItem('deck-pair'); } catch {}
    if (!id) id = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join('');
    try { sessionStorage.setItem('deck-pair', id); } catch {}
  }
  const handlers = [];
  const openHandlers = [];
  const seen = new Set();
  const deliver = (m) => {
    if (!m || m.from === role || !m.mid || seen.has(m.mid)) return;
    seen.add(m.mid); if (seen.size > 200) seen.delete(seen.values().next().value);
    handlers.forEach((h) => h(m));
  };
  const bc = 'BroadcastChannel' in window ? new BroadcastChannel(`deck-talk-${id}`) : null;
  if (bc) bc.onmessage = (e) => deliver(e.data);

  let ws = null, retry = 0, state = 'off';
  const remote = location.protocol === 'https:' || params.has('ws');
  const setState = (s) => { state = s; document.dispatchEvent(new CustomEvent('deck-sync', { detail: s })); };
  function connect() {
    if (!remote) return;
    try { ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/sync/${id}`); } catch { return; }
    setState('connecting');
    ws.onopen = () => { retry = 0; setState('on'); openHandlers.forEach((h) => h()); };
    ws.onmessage = (e) => { try { deliver(JSON.parse(e.data)); } catch {} };
    ws.onclose = () => { ws = null; setState('off'); setTimeout(connect, Math.min(8000, 500 * 2 ** retry++)); };
    ws.onerror = () => { try { ws.close(); } catch {} };
  }
  connect();
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !ws) { retry = 0; connect(); } });
  // 保活：部分网络会掐掉空闲连接
  setInterval(() => { if (ws?.readyState === 1) ws.send('{"type":"ping"}'); }, 25000);

  return {
    id,
    get state() { return state; },
    send(msg) {
      const m = { ...msg, from: role, mid: Math.random().toString(36).slice(2) + Date.now().toString(36) };
      seen.add(m.mid);
      bc?.postMessage(m);
      if (ws?.readyState === 1) ws.send(JSON.stringify(m));
    },
    on(h) { handlers.push(h); },
    onOpen(h) { openHandlers.push(h); },
  };
}
