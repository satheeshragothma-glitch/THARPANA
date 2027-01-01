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
export const put = (key, value) => store().set(key, JSON.stringify(value));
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
  id: randomBytes(5).toString('hex'), stage: 'open', late: true, cue: 0, title: 'Amavasya Tharpana', start: '',
  items: 'Darbha\nBlack sesame\nWater, a vessel and a plate', fee: 0, max: 50, notice: '', help: '', email: '', address: '', upi: '', upiName: '',
  pay: 'Pay the fee and send the screenshot to the organiser. You will receive your personal code.'
});
export const KEEP = ['title', 'items', 'fee', 'max', 'help', 'email', 'address', 'pay', 'upi', 'upiName'];
const whole = s => { const d = newSession(), x = { ...d, ...s, id: s.id }; x.fee = Number(x.fee) || 0; return x; };
export const session = async () => whole((await read('session')) || (await change('session', newSession(), x => x)));

// Online payment is on only when both Razorpay keys are in Netlify's settings.
const rzp = () => ({ id: process.env.RAZORPAY_KEY_ID || '', secret: process.env.RAZORPAY_KEY_SECRET || '' });
export const payReady = () => !!(rzp().id && rzp().secret);
export const payKey = () => rzp().id;
export const razorpay = async (path, body) => {
  const r = await fetch((process.env.RAZORPAY_API || 'https://api.razorpay.com/v1') + path, {
    method: body ? 'POST' : 'GET', body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(8000),
    headers: { 'content-type': 'application/json', authorization: 'Basic ' + Buffer.from(rzp().id + ':' + rzp().secret).toString('base64') } });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { console.error('Razorpay', r.status, path.split('/')[1], d?.error?.code, d?.error?.description); throw Object.assign(new Error('razorpay'), { status: r.status }); }
  return d;
};
export const goodSignature = (order, payment, sig) => same(createHmac('sha256', rzp().secret).update(order + '|' + payment).digest('hex'), sig);
export const publicState = s => {
  const o = {}; for (const k of ['id', 'stage', 'late', 'cue', 'title', 'start', 'items', 'fee', 'notice', 'help', 'email', 'address', 'pay', 'upi', 'upiName']) o[k] = s[k];
  const online = payReady() && s.fee > 0;
  // byUpi: members pay the organiser's UPI ID and the organiser approves each one.
  return { ...o, online, byUpi: !online && s.fee > 0 && !!s.upi, testing: rzp().id.startsWith('rzp_test_') };
};

// Give a code for a paid order. Safe to call many times: one order always gives the same one code.
export const settle = async (sid, orderId) => {
  const o = await read(`order/${sid}/${orderId}`); if (!o) return null;
  const k = `paid/${sid}/${orderId}`; let done = await read(k);
  if (!done) {
    const list = (await razorpay(`/orders/${encodeURIComponent(orderId)}/payments`)).items || [];
    const right = p => p.amount === o.paise && p.currency === 'INR';
    let p = list.find(p => p.status === 'captured' && right(p));
    if (!p) { const w = list.find(p => p.status === 'authorized' && right(p)); if (w) p = await razorpay(`/payments/${encodeURIComponent(w.id)}/capture`, { amount: o.paise, currency: 'INR' }); }
    if (!p || p.status !== 'captured') return { paid: false, device: o.device };
    let code; do code = makeCode(); while (await read(`member/${sid}/${code}`));
    const mine = { code, payment: p.id, at: new Date().toISOString() };
    done = (await addNew(k, mine)) ? mine : await read(k);
  }
  // Only just after payment, so that a member the organiser removes later does not come back.
  if (Date.now() - Date.parse(done.at) < 120000) {
    await addNew(`member/${sid}/${done.code}`, { ...o.person, amount: o.paise / 100, ref: done.payment, online: true, at: done.at });
    await addNew(`phone/${sid}/${done.code}`, { device: o.device, uid: newUid(), at: done.at });
  }
  return { paid: true, code: done.code, device: o.device };
};

// A UPI payment waiting for the organiser. Its code is fixed from the start but is told to the member only after approval.
export const newAsk = async (sid, body) => {
  let code; do code = makeCode(); while (await read(`member/${sid}/${code}`));
  const id = randomBytes(8).toString('hex'); await addNew(`ask/${sid}/${id}`, { ...body, code, at: new Date().toISOString() });
  return id;
};
export const approve = async (sid, id) => {
  const o = await read(`ask/${sid}/${id}`); if (!o) return null;
  await addNew(`paid/${sid}/${id}`, { code: o.code, at: new Date().toISOString() });
  return admit(sid, id, o);
};
// Safe to repeat: one request always gives the same one member. Only just after approval, so that a removed member does not come back.
const admit = async (sid, id, o) => {
  const done = await read(`paid/${sid}/${id}`); if (!done) return null;
  if (Date.now() - Date.parse(done.at) < 120000) {
    await addNew(`member/${sid}/${o.code}`, { ...o.person, amount: o.amount, ref: o.ref, upi: true, at: done.at });
    await addNew(`phone/${sid}/${o.code}`, { device: o.device, uid: newUid(), at: done.at });
  }
  return o.code;
};
export const askStatus = async (sid, id, device) => {
  const o = await read(`ask/${sid}/${id}`); if (!o || o.device !== device) return { state: 'gone' };
  const code = await admit(sid, id, o); if (code) return { state: 'approved', code };
  const no = await read(`no/${sid}/${id}`); return no ? { state: 'declined', why: no.why } : { state: 'waiting' };
};
export const waiting = async sid => {
  const [all, yes, no] = await Promise.all(['ask', 'paid', 'no'].map(t => listKeys(`${t}/${sid}/`))), done = new Set([...yes, ...no]);
  return all.filter(k => !done.has(k));
};

// Names and numbers for the organiser; names only for Aachar. The page says what it already has.
export const people = async (sid, have, forHost) => {
  const [m, n] = await Promise.all([listKeys(`member/${sid}/`), listKeys(`names/${sid}/`)]);
  const keys = [...m.map(k => 'm/' + k), ...n.map(k => 'n/' + k)], got = new Set(Array.isArray(have) ? have : []), want = keys.filter(k => !got.has(k)), recs = {};
  for (let i = 0; i < want.length; i += 60) await Promise.all(want.slice(i, i + 60).map(async k => {
    const v = await read((k[0] === 'm' ? `member/${sid}/` : `names/${sid}/`) + k.slice(2));
    if (v) recs[k] = forHost ? { name: v.name, heads: v.heads, names: v.names, gotra: v.gotra } : v;
  }));
  return { keys, recs };
};
// Who is here now. Each open phone leaves a mark about once a minute.
const hereStore = sid => getStore({ name: 'here-' + sid, consistency: 'strong' });
const slot = back => Math.floor(Date.now() / 120000) - back;
export const mark = (sid, code) => hereStore(sid).set(`${slot(0)}/${code}`, '1');
export const here = async sid => [...new Set((await Promise.all([0, 1].map(b => hereStore(sid).list({ prefix: slot(b) + '/' })))).flatMap(r => r.blobs.map(b => b.key.split('/')[1])))];
export const clearHere = sid => hereStore(sid).deleteAll().catch(() => {});
// Attendance. Each open phone reports about once a minute while the tharpana is live:
// ok = seeing or hearing Aachar, host = connected but nothing is coming from Aachar, own = the member's own connection is down.
const extend = (segs, now, kind, gap) => {
  const last = segs.at(-1);
  if (last && now - last[1] <= gap) { last[1] = Math.max(last[1], now); if (last[2] !== kind && segs.length < 300) segs.push([now, now, kind]); }
  else if (segs.length < 300) segs.push([now, now, kind]);
  return segs;
};
// Written with "change", so that two reports arriving together are both kept.
export const attend = async (s, code, { kind, left, said }) => {
  const now = Date.now(), seen = s.liveAt && (s.stage === 'live' || (s.stage === 'ended' && s.endAt && now - s.endAt < 180000)) && ['ok', 'host', 'own'].includes(kind), told = ['yes', 'no'].includes(said);
  if (!seen && !told) return;
  await change(`att/${s.id}/${code}`, { segs: [] }, a => {
    if (seen) { extend(a.segs, s.endAt ? Math.min(now, s.endAt) : now, kind, 150000); a.left = left && s.stage === 'live' ? now : 0; }
    if (told) a.said = said;
    return a;
  });
};
export const onAir = async s => { if (s.stage === 'live') await change('air/' + s.id, [], a => extend(a, Date.now(), 'ok', 60000)); };
export const readAll = async prefix => { const ks = await listKeys(prefix), o = {}; for (let i = 0; i < ks.length; i += 60) await Promise.all(ks.slice(i, i + 60).map(async k => { o[k] = await read(prefix + k); })); return o; };
export const attendance = async (sid, info) => {
  const [members, atts, phones, refunds, air] = await Promise.all([listKeys(`member/${sid}/`), readAll(`att/${sid}/`), listKeys(`phone/${sid}/`), readAll(`refund/${sid}/`), read('air/' + sid)]);
  const from = info.liveAt || 0, to = info.endAt || Date.now(), span = from ? Math.max(1, to - from) : 0, entered = new Set(phones), rows = {};
  const gaps = []; let t = from; if (from) for (const [a, b] of [...(air || []), [to, to]]) { if (a - t > 60000) gaps.push([t, a]); t = Math.max(t, b); }
  const lost = gaps.reduce((n, [a, b]) => n + b - a, 0), good = Math.max(1, span - lost);
  for (const c of members) {
    const a = atts[c] || { segs: [] }, sum = k => a.segs.reduce((n, [x, y, z]) => n + (z === k ? y - x : 0), 0), ok = sum('ok'), host = sum('host'), okSegs = a.segs.filter(x => x[2] === 'ok'), last = a.segs.at(-1);
    const first = okSegs[0]?.[0], end = okSegs.at(-1)?.[1], slack = Math.max(.1 * good, Math.min(180000, .3 * good)), stayed = last && to - last[1] <= slack; let v;
    // Left on their own before anything went wrong on our side.
    const before = a.left && !gaps.some(g => g[0] <= last[1] + 60000);
    if (!entered.has(c) && !a.segs.length) v = 'absent';
    else if (info.fault || (from && (host >= Math.max(.1 * span, Math.min(120000, .3 * span)) || (last?.[2] === 'host' && !stayed) || (a.segs.length && !before && lost >= .2 * span)))) v = 'ours';
    else if (!from) v = 'none';
    else if (!a.segs.length) v = 'absent';
    else if (!ok) v = 'check';
    else if (good - ok <= slack) v = 'full';
    else if (!stayed) v = a.left ? 'early' : 'check';
    else if (first - from > slack && sum('own') < slack) v = 'late';
    else v = 'check';
    if (a.said === 'no' && ['full', 'early', 'late'].includes(v)) v = 'check';
    rows[c] = { v, min: Math.round(ok / 60000), first, end, said: a.said, refund: refunds[c]?.what || '' };
  }
  return { liveAt: info.liveAt || 0, endAt: info.endAt || 0, fault: !!info.fault, min: Math.round(span / 60000), lost: Math.round(lost / 60000), gaps, rows };
};
export const cleanNames = (v, n) => (Array.isArray(v) ? v : []).slice(0, n).map(x => text(x, 60)).filter(Boolean);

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
