// 浏览器和命令行共用同一套配置校验。
const number = String.raw`[+-]?(?:\d*\.)?\d+`;
const channel = number + '%?';
const hue = number + '(?:deg|grad|rad|turn)?';
const modern = (name, a, b, c) => new RegExp(
  String.raw`^${name}\(\s*${a}\s+${b}\s+${c}(?:\s*\/\s*${channel})?\s*\)$`, 'i');
const legacy = (name, a, b) => new RegExp(
  String.raw`^${name}\(\s*${a}\s*,\s*${b}\s*,\s*${b}(?:\s*,\s*${channel})?\s*\)$`, 'i');
const colors = [
  /^#(?:[\da-f]{3}|[\da-f]{6})$/i,
  modern('rgb', channel, channel, channel), modern('hsl', hue, channel, channel),
  modern('oklch', channel, channel, hue),
  legacy('rgb', number, number), legacy('rgb', number + '%', number + '%'), legacy('hsl', hue, number + '%'),
];

function colorPair(value) {
  const pair = Array.isArray(value) ? value : [value, value];
  const valid = v => typeof v === 'string' && colors.some(re => re.test(v));
  if (pair.length === 2 && valid(pair[0]) && valid(pair[1])) return pair;
}

const tokenRules = {
  accent: colorPair,
  'accent-2': colorPair,
  'radius-scale': v => Number.isFinite(v) && v >= 0.5 && v <= 2 ? v : undefined,
  font: v => typeof v === 'string' && /^[\w\s,"'-]+$/.test(v) && /\w/.test(v) ? v : undefined,
};

function object(value, name) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`${name} 必须是对象`);
}
export function validateConfig(config, { ignoreUnknownTokens = false } = {}) {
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
  const { chat = true, moderation = 'pre', onscreen = 'toast', maxViewers = 300, notice = '', rules = {} } = live;
  object(rules, 'live.rules');
  const { blockPatterns = [] } = rules;
  if (typeof chat !== 'boolean' || !['pre', 'post'].includes(moderation) || !['toast', 'sidebar'].includes(onscreen) ||
      !Number.isSafeInteger(maxViewers) || maxViewers <= 0 || typeof notice !== 'string' ||
      !Array.isArray(blockPatterns) || blockPatterns.some(v => typeof v !== 'string')) throw new Error('live 配置不合法');

  // 只把白名单校验后的值交给加载器，单色和双色统一为 [亮, 暗]。
  const validated = {};
  for (const [key, value] of Object.entries(tokens)) {
    const known = Object.hasOwn(tokenRules, key);
    if (!known && ignoreUnknownTokens) continue;
    const result = known ? tokenRules[key](value) : undefined;
    if (result === undefined) throw new Error(`theme.tokens.${key} 不合法`);
    validated[key] = result;
  }
  return { tokens: validated };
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
