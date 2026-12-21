// 浏览器和命令行共用同一套配置校验。
const number = String.raw`[+-]?(?:\d*\.)?\d+`;
const channel = number + '%?';
const hue = number + '(?:deg|grad|rad|turn)?';
const colorFunction = (name, a, b) => new RegExp(
  String.raw`^${name}\(\s*${a}(?:\s*,\s*${b}\s*,\s*${b}(?:\s*,\s*${channel})?|\s+${b}\s+${b}(?:\s*\/\s*${channel})?)\s*\)$`, 'i');
const colors = [/^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i, colorFunction('rgb', channel, channel), colorFunction('hsl', hue, number + '%')];
function validToken(key, value) {
  switch (key) {
    case 'accent':
    case 'accent-2':
      return Array.isArray(value) && value.length === 2 &&
        value.every(v => typeof v === 'string' && colors.some(re => re.test(v)));
    case 'radius-scale': return Number.isFinite(value) && value >= 0;
    case 'font': return typeof value === 'string' && /^[\w\s,"'-]+$/.test(value) && /\w/.test(value);
    default: return false;
  }
}

function object(value, name) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`${name} 必须是对象`);
}
export function validateConfig(config) {
  object(config, 'deck.json');
  const { meta, theme = {}, brand = {}, features = {}, live = {} } = config;
  object(meta, 'meta');
  if (typeof meta.title !== 'string' || !meta.title.trim()) throw new Error('缺少 meta.title');
  object(brand, 'brand');
  object(features, 'features');
  object(theme, 'theme');
  object(live, 'live');
  for (const [key, value] of Object.entries(features)) {
    if (typeof value !== 'boolean') throw new Error(`features.${key} 必须是布尔值`);
  }
  for (const [key, value] of Object.entries({ ...meta, ...brand })) {
    if (typeof value !== 'string') throw new Error(`${key} 必须是字符串`);
  }
  if (theme.preset !== undefined && !['talkdeck', 'mono', 'warm'].includes(theme.preset)) throw new Error('theme.preset 不合法');
  if (theme.mode !== undefined && !['auto', 'light', 'dark'].includes(theme.mode)) throw new Error('theme.mode 不合法');
  const { tokens = {} } = theme;
  object(tokens, 'theme.tokens');
  for (const [key, value] of Object.entries(tokens)) {
    if (!validToken(key, value)) throw new Error(`theme.tokens.${key} 不合法`);
  }
  const { chat = true, moderation = 'pre', onscreen = 'toast', maxViewers = 300, notice = '', rules = {} } = live;
  object(rules, 'live.rules');
  const { blockPatterns = [] } = rules;
  if (typeof chat !== 'boolean' || moderation !== 'pre' || !['toast', 'sidebar'].includes(onscreen) ||
      !Number.isSafeInteger(maxViewers) || maxViewers <= 0 || typeof notice !== 'string' ||
      !Array.isArray(blockPatterns) || blockPatterns.some(v => typeof v !== 'string')) throw new Error('live 配置不合法');
}

export function slidesFor({ meta, features }, slides) {
  return slides.filter(s => features?.opener !== false || s.layout !== 'opener').map(s => {
    if (s.layout === 'cover') {
      const { title, event, subtitle, speaker, role } = meta;
      return { title, ...s, data: { event, subtitle, speaker, role, ...s.data } };
    }
    if (s.layout === 'profile') return { ...s, data: { name: meta.speaker, ...s.data } };
    return s;
  });
}
