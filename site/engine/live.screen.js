import { connectLive, bubble, element } from './live.shared.js';

export function mountScreen(slug, mode = 'toast') {
  // Preview iframes share the parent tab's sessionStorage.
  if (new URLSearchParams(location.search).has('preview')) return;
  const sidebar = mode === 'sidebar';
  const rail = element('aside', '', 'live-rail');
  rail.setAttribute('aria-live', 'polite');
  document.body.append(rail);
  const slots = new Map();
  function update(slot, item) {
    const previous = slots.get(slot);
    if (previous?.id === item?.id) return;
    previous?.node.remove();
    slots.delete(slot);
    if (!item) return;
    const node = bubble(item);
    node.id = 'live-' + slot;
    node.querySelector('header').prepend(element('strong', slot === 'pin' ? '置顶' : '现场留言'));
    slots.set(slot, { id: item.id, node });
    rail.append(node);
  }
  connectLive(slug, 'screen', msg => {
    if (msg.t !== 'state' && msg.t !== 'offline' && msg.t !== 'err') return;
    update('pin', msg.pinned);
    update(sidebar ? 'sidebar' : 'toast', msg.onscreen);
    document.body.classList.toggle('with-sidebar', sidebar && slots.size > 0);
  });
}
