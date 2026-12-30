// Shared server code: settings, storage, passwords and video passes.
import { getStore } from '@netlify/blobs';
import { createHmac, createHash, timingSafeEqual, randomInt, randomBytes } from 'node:crypto';
import agora from 'agora-token';

export const APP_ID = process.env.AGORA_APP_ID || 'a079defb8be442a5ab2594ecd803e32e';
const cert = () => process.env.AGORA_APP_CERTIFICATE || '';
const passwords = () => ({ host: process.env.HOST_PASSWORD || '', admin: process.env.ADMIN_PASSWORD || '' });
export const HOST_UID = 1;

export const missing = () => {
  const p = passwords(), out = [];
  if (!/^[0-9a-f]{32}$/i.test(cert())) out.push('AGORA_APP_CERTIFICATE');
  if (p.host.length < 10) out.push('HOST_PASSWORD (10 letters or more)');
  if (p.admin.length < 10) out.push('ADMIN_PASSWORD (10 letters or more)');
  if (p.host && p.host === p.admin) out.push('HOST_PASSWORD and ADMIN_PASSWORD must be different');
  return out;
};

export const json = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers } });

const store = () => getStore({ name: 'tharpana', consistency: 'strong' });
export const read = key => store().get(key, { type: 'json' });
export const remove = key => store().delete(key);
export const addNew = async (key, value) => (await store().set(key, JSON.stringify(value), { onlyIfNew: true })).modified;
export const listKeys = async prefix => (await store().list({ prefix })).blobs.map(b => b.key.slice(prefix.length));
// Safe change: if someone else saved at the same moment, read again and retry.
export const change = async (key, start, edit) => {
  for (let i = 0; i < 8; i++) {
    const now = await store().getWithMetadata(key, { type: 'json' });
    const value = edit(now ? now.data : structuredClone(start));
    const done = await store().set(key, JSON.stringify(value), now ? { onlyIfMatch: now.etag } : { onlyIfNew: true });
    if (done.modified) return value;
    await new Promise(r => setTimeout(r, 40 + Math.random() * 160));
  }
  throw new Error('busy');
};

export const newSession = () => ({
  id: randomBytes(5).toString('hex'), stage: 'open', late: true, cue: 0,
  title: 'Amavasya Tharpana', when: '', items: 'Darbha\nBlack sesame\nWater, a vessel and a plate',
  fee: '', pay: 'Pay the fee and send the screenshot to the organiser. You will receive your personal code.'
});
export const session = async () => (await read('session')) || (await change('session', newSession(), x => x));
export const publicState = s => ({ id: s.id, stage: s.stage, late: s.late, cue: s.cue, title: s.title, when: s.when, items: s.items, fee: s.fee, pay: s.pay });

const key = role => createHmac('sha256', cert()).update('login:' + role + ':' + passwords()[role]).digest();
const same = (a, b) => timingSafeEqual(createHash('sha256').update(String(a)).digest(), createHash('sha256').update(String(b)).digest());
export const checkPassword = (role, given) => ['host', 'admin'].includes(role) && same(given, passwords()[role]);
export const makeLogin = role => {
  const body = role + '.' + (Date.now() + 14 * 3600e3);
  return body + '.' + createHmac('sha256', key(role)).update(body).digest('hex');
};
export const isLogin = (req, role) => {
  const [r, until, sig] = (req.headers.get('authorization') || '').replace(/^Bearer /, '').split('.');
  return r === role && !!sig && Number(until) > Date.now() && same(sig, createHmac('sha256', key(role)).update(r + '.' + until).digest('hex'));
};

export const videoPass = (sid, uid, host) => agora.RtcTokenBuilder.buildTokenWithUid(
  APP_ID, cert(), 'tharpana-' + sid, uid, host ? agora.RtcRole.PUBLISHER : agora.RtcRole.SUBSCRIBER, 4 * 3600, 4 * 3600);
export const video = (sid, uid, host) => ({ appId: APP_ID, channel: 'tharpana-' + sid, uid, token: videoPass(sid, uid, host) });

const LETTERS = 'ABCDEFGHJKMNPQRTUVWXY346789';
export const makeCode = () => Array.from({ length: 6 }, () => LETTERS[randomInt(LETTERS.length)]).join('');
export const cleanCode = c => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
export const newUid = () => randomInt(1000, 2147483647);
export const text = (v, n) => String(v ?? '').trim().slice(0, n);
