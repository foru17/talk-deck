import { createHmac } from 'node:crypto';
import { parseArgs } from 'node:util';

const SECRET_MIN_BYTES = 32, HOURS_MAX = 24;
const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { hours: { type: 'string', default: '8' }, ver: { type: 'string', default: '1' } },
});
const [slug] = positionals;
const secret = process.env.LIVE_ADMIN_SECRET;
const hours = Number(values.hours), ver = Number(values.ver);
if (positionals.length !== 1 || !/^[a-z0-9][a-z0-9_-]*$/.test(slug) ||
    !Number.isInteger(hours) || hours < 1 || hours > HOURS_MAX ||
    !Number.isSafeInteger(ver) || ver < 1 || ver >= Number.MAX_SAFE_INTEGER) {
  console.error('Usage: node scripts/live-key.mjs <slug> [--hours 1..24] [--ver 1]');
  process.exit(1);
}
if (!secret || Buffer.byteLength(secret) < SECRET_MIN_BYTES) {
  console.error('LIVE_ADMIN_SECRET must contain at least 32 random bytes');
  process.exit(1);
}

const exp = Math.floor(Date.now() / 1000) + hours * 3600;
const mac = createHmac('sha256', secret).update(`live-admin-v1|${slug}|${ver}|${exp}`).digest('base64url');
const key = `v${ver}.${exp}.${mac}`;
console.log(key);
console.log(`/d/${slug}/admin#k=${key}`);
