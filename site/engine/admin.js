import { liveConfig, connectLive, bubble, element, errors } from './live.shared.js';

let key = new URLSearchParams(location.hash.slice(1)).get('k');
if (location.hash) history.replaceState(null, '', location.pathname + location.search);

const $ = s => document.querySelector(s);
const login = $('#login'), board = $('#board'), toggle = $('#toggle');
const error = $('#error'), confirm = $('#confirm'), rules = $('#rules');
const labels = {
  approve: '通过', reject: '拒绝', show: '上屏', hide: '撤下', pin: '置顶', unpin: '取消置顶',
  remove: '删除', ban: '封禁', clear: '清屏', reset: '重置', revoke: '撤销所有管理链接',
};
const warnings = {
  remove: '将删除这条留言，并同步撤下其上屏和置顶。',
  ban: '将删除这条留言并封禁作者。同一网络出口的其他观众也可能无法留言。',
  clear: '将清空待审、已通过、上屏和置顶。已发到观众设备的历史留言无法收回。',
  reset: '将开启新场次：清空所有留言、关闭留言、解除封禁、恢复默认规则，公共连接计数清零并重新计时 24 小时。每个周期最多重置 3 次。',
  revoke: '将断开所有管理连接，当前及更低版本的链接将失效。请确保使用最高已签发版本，之后用更高版本重新签发。',
};
let room;
function send(frame) {
  error.textContent = room.send(frame) ? '' : '连接已断开，请重连后再操作';
}
function action(op, item) {
  const frame = item ? { t: 'mod', op, id: item.id } : { t: 'room', op };
  if (!warnings[op]) return send(frame);
  $('#question').textContent = '确认' + labels[op] + '？';
  $('#impact').textContent = warnings[op] + (item ? '　' + item.nick + ' · ' + item.text : '');
  confirm.returnValue = '';
  confirm.onclose = () => {
    if (confirm.returnValue === 'yes') send(frame);
  };
  confirm.showModal();
}
for (const button of document.querySelectorAll('[data-op]')) button.onclick = () => action(button.dataset.op);
toggle.onclick = () => action(toggle.ariaChecked === 'true' ? 'close' : 'open');

function card(item) {
  const row = bubble(item);
  const header = row.querySelector('header');
  const pending = item.status === 'pending';
  if (pending && item.suspect) header.append(element('strong', '可疑', 'danger'));
  if (item.onscreen) header.append(element('strong', '上屏中'));
  if (item.pinned) header.append(element('strong', '已置顶'));
  const footer = element('footer', '');
  const ops = pending ? ['approve', 'reject'] : [item.onscreen ? 'hide' : 'show', item.pinned ? 'unpin' : 'pin'];
  for (const op of [...ops, 'remove', 'ban']) {
    const button = element('button', labels[op], ['approve', 'show'].includes(op) ? 'primary' : '');
    button.onclick = () => action(op, item);
    footer.append(button);
  }
  row.append(footer);
  return row;
}

function queue(items) {
  const pending = items.filter(i => i.status === 'pending').sort((a, b) => Number(a.suspect) - Number(b.suspect));
  const approved = items.filter(i => i.status === 'approved');
  const showing = approved.filter(i => i.onscreen || i.pinned);
  for (const [id, rows] of Object.entries({ pending, approved, showing })) {
    const list = $('#' + id);
    list.previousElementSibling.querySelector('span').textContent = rows.length;
    list.replaceChildren(...rows.map(card));
  }
}

$('#edit').onclick = () => {
  $('#rules [role=alert]').textContent = '';
  rules.showModal();
};
$('#cancel').onclick = () => rules.close();
$('#rules form').onsubmit = event => {
  event.preventDefault();
  const blockPatterns = $('#patterns').value.split('\n').map(line => line.trim()).filter(Boolean);
  const frame = { t: 'rules', blockPatterns };
  const alert = $('#rules [role=alert]');
  if (blockPatterns.length > 50 || blockPatterns.some(line => [...line].length > 64)) {
    alert.textContent = '最多 50 条，每条最多 64 字';
  } else if (new TextEncoder().encode(JSON.stringify(frame)).length > 1024) {
    alert.textContent = '整帧超出 1024 字节，请精简规则';
  } else {
    send(frame);
    rules.close();
  }
};

function admin({ slug, live }) {
  $('#mode').textContent = live.moderation === 'post' ? '先发后审' : '先审后发';
  function receive(msg) {
    if (msg.t === 'connected') {
      error.textContent = '';
      board.hidden = $('nav').hidden = false;
    } else if (msg.t === 'state') {
      $('#viewers').textContent = msg.viewers + ' 人在线';
      toggle.ariaChecked = String(msg.open);
      toggle.textContent = msg.open ? '关闭留言' : '开启留言';
    } else if (msg.t === 'queue') {
      queue(msg.items);
    } else if (msg.t === 'offline' || msg.t === 'err') {
      error.textContent = msg.t === 'err' ? errors[msg.code] || errors.bad :
        msg.retry ? '连接中断，正在重连…' : '连接已断开，请重新登录';
      if (msg.t === 'err' && !board.hidden && msg.code !== 'auth') return;
      board.hidden = $('nav').hidden = true;
      confirm.close('cancel');
      rules.close();
      queue([]);
      $('#viewers').textContent = '';
      if (!msg.retry) {
        key = null;
        room.stop();
        login.hidden = false;
      }
    }
  }
  function connect() {
    login.hidden = true;
    error.textContent = '';
    room = connectLive(slug, 'admin', receive, () => ({ key }));
  }
  login.onsubmit = event => {
    event.preventDefault();
    key = $('#key').value.trim();
    $('#key').value = '';
    connect();
  };
  if (key) connect();
  else login.hidden = false;
}
liveConfig().then(admin).catch(err => { key = null; error.textContent = err.message; });
