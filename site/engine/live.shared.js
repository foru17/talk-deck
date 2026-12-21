// 独立入口只读 JSON，尤其不能在管理页执行演讲脚本。
export async function liveConfig() {
  const slug = location.pathname.match(/^\/d\/([\w-]+)\//)?.[1];
  const response = await fetch(`/d/${slug}/deck.json`);
  const deck = response.ok && await response.json();
  if (deck?.features?.live !== true) throw new Error('本场演讲未开启直播');
  document.documentElement.dataset.brand = deck.theme?.preset || 'talkdeck';
  document.title = deck.meta.title + ' · ' + document.title;
  document.querySelector('h1').textContent = deck.meta.title;
  return { slug, live: deck.live || {} };
}

export const errors = {
  rate: '操作太快，请稍后再试', closed: '留言已关闭', full: '名额已满，请稍后再试',
  banned: '你已被禁止留言', too_long: '留言不能超过 200 字', budget: '本场直播额度已用完',
  auth: '管理密钥无效、已过期或已撤销', bad: '操作未成功，请检查内容或重试',
};

// 每次只保留一条连接。首个 state 表示握手完成，之后才允许发送业务帧。
export function connectLive(slug, role, receive, identify = () => ({})) {
  const admin = role === 'admin';
  const url = new URL(`/api/live/${slug}/ws${admin ? '?admin=1' : ''}`, location.origin);
  url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  let socket, timer, ready = false, retries = 0;
  function stop() {
    clearTimeout(timer);
    ready = false;
    if (socket) {
      socket.onopen = socket.onmessage = socket.onclose = null;
      socket.close();
      socket = null;
    }
  }
  function start() {
    stop();
    const ws = socket = new WebSocket(url);
    ws.onopen = () => ws.send(JSON.stringify(admin ? { t: 'auth', ...identify() } : { t: 'hello', role, ...identify() }));
    ws.onmessage = ({ data }) => {
      const msg = JSON.parse(data);
      if (msg.t === 'state' && !ready) {
        ready = true;
        retries = 0;
        receive({ t: 'connected' });
      }
      if (msg.t === 'err' && (msg.code === 'auth' || !ready)) stop();
      receive(msg);
    };
    ws.onclose = ({ reason }) => {
      ready = false;
      const retry = reason !== 'expired' && reason !== 'budget' && retries < 10;
      if (retry) timer = setTimeout(start, Math.min(5000, 500 * 2 ** retries++));
      receive({ t: 'offline', retry });
    };
  }
  start();
  return {
    start, stop,
    send(msg) {
      if (!ready || socket.readyState !== WebSocket.OPEN) return false;
      socket.send(JSON.stringify(msg));
      return true;
    },
  };
}

export function element(tag, text, cls = '') {
  const el = document.createElement(tag);
  el.className = cls;
  el.textContent = text;
  return el;
}

export function bubble({ nick, text, ts }) {
  const row = element('article', '', 'live-bubble');
  const head = element('header', '');
  head.append(element('b', nick));
  if (ts) head.append(element('time', new Date(ts).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })));
  row.append(head, element('p', text));
  return row;
}
