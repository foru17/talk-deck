const MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export function esc(v) { return String(v ?? '').replace(/[&<>"']/g, (c) => MAP[c]); }
