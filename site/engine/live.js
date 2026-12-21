import { liveConfig, connectLive, bubble, errors } from './live.shared.js';

const $ = s => document.querySelector(s);
const form = $('#compose'), nick = $('#nick'), input = $('#message'), feed = $('#feed');
const send = $('button'), feedback = $('#feedback');
const labels = { pending: '待审', approved: '已通过', rejected: '未通过', removed: '已删除' };

function audience({ slug, live }) {
  $('#notice').textContent = live.notice?.trim() || '留言经主持人审核后可能展示在大屏上，24 小时后自动删除。请勿发布违法或侵权内容。';
  const prefix = 'deck-live:' + slug + ':';
  const nickname = value => [...value.trim()].slice(0, 20).join('');
  function save(name, value) {
    try { localStorage.setItem(prefix + name, value); } catch {}
  }
  let vid, name = '', sending = false, latest;
  try {
    vid = localStorage.getItem(prefix + 'vid') || undefined;
    nick.value = name = nickname(localStorage.getItem(prefix + 'nick') || '');
  } catch {}

  function count() {
    const left = 200 - [...input.value].length;
    $('#left').textContent = left < 0 ? '超出 ' + -left + ' 字' : '剩余 ' + left + ' 字';
    $('#left').classList.toggle('danger', left < 0);
  }
  input.oninput = count;
  nick.onchange = () => save('nick', nickname(nick.value));
  function finish(error = '') {
    sending = false;
    send.disabled = input.readOnly = nick.readOnly = false;
    feedback.textContent = error;
  }
  function submit() {
    if (!room.send({ t: 'say', text: input.value.trim() })) finish('连接中，请重试');
  }
  const room = connectLive(slug, 'audience', msg => {
    if (msg.t === 'welcome') {
      vid = msg.vid;
      save('vid', vid);
      feed.replaceChildren();
    } else if (msg.t === 'connected') {
      if (sending) submit();
      else finish();
    } else if (msg.t === 'state') {
      $('#viewers').textContent = msg.viewers + ' 人在线';
      $('#status').textContent = msg.open ? '留言已开启' : '留言已关闭';
      $('#status').classList.toggle('active', msg.open);
    } else if (msg.t === 'msg') {
      feed.append(bubble(msg));
      if (feed.childElementCount > 100) feed.firstElementChild.remove();
      feed.scrollTop = feed.scrollHeight;
    } else if (msg.t === 'mine') {
      if (sending && ['pending', 'approved'].includes(msg.status) && msg.id !== latest) {
        latest = msg.id;
        input.value = '';
        count();
        finish();
      }
      if (msg.id === latest) {
        $('#mine').textContent = labels[msg.status];
        $('#mine').className = msg.status;
      }
    } else if (msg.t === 'err') {
      finish(errors[msg.code] || errors.bad);
    } else if (msg.t === 'offline') {
      finish(sending ? '发送结果未知，请核对' : '');
      send.disabled = true;
      $('#status').classList.remove('active');
      $('#status').textContent = msg.retry ? '正在重连…' : '连接已断开，请刷新';
      $('#viewers').textContent = '';
    }
  }, () => ({ nick: name, vid }));

  form.onsubmit = event => {
    event.preventDefault();
    if (!input.value.trim()) return finish('请填写留言');
    if ([...input.value].length > 200) return finish(errors.too_long);
    sending = send.disabled = input.readOnly = nick.readOnly = true;
    feedback.textContent = '';
    // 昵称只在 hello 生效，改名时用同一个 vid 重新握手再发。
    const next = nickname(nick.value);
    save('nick', next);
    nick.value = next;
    if (name !== next) {
      name = next;
      room.start();
    } else submit();
  };
}
liveConfig().then(audience).catch(error => { $('#status').textContent = error.message; });
