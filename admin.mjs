// Organiser's page: codes, payments and session details.
import { json, isLogin, session, change, newSession, publicState, read, addNew, remove, listKeys, makeCode, cleanCode, text } from '../lib/core.mjs';
const FIELDS = { title: 60, when: 60, items: 400, fee: 20, pay: 300 };
export default async req => {
  if (req.method !== 'POST') return json({ error: 'Not allowed' }, 405);
  if (!isLogin(req, 'admin')) return json({ error: 'Please log in again.' }, 401);
  const b = await req.json().catch(() => ({}));
  let s = await session(), code;
  // The page names the session it is showing, so an old tab cannot change a newer session.
  if (b.do !== 'look' && b.id !== s.id) return json({ error: 'A newer session has started. Reload this page.' }, 409);
  const c = cleanCode(b.code);
  if (b.do === 'add') {
    const name = text(b.name, 60);
    if (!name) return json({ error: 'Please enter the name.' }, 400);
    const heads = Math.min(20, Math.max(1, Math.round(Number(b.heads)) || 1));
    const person = { name, heads, phone: text(b.phone, 20).replace(/[^\d+]/g, ''), amount: Math.max(0, Number(b.amount) || 0), ref: text(b.ref, 40), at: new Date().toISOString() };
    // Each member is saved separately, so two people can add members at the same time.
    do code = makeCode(); while (!(await addNew(`member/${s.id}/${code}`, person)));
  }
  if (b.do === 'remove') { await remove(`member/${s.id}/${c}`); await remove(`phone/${s.id}/${c}`); }
  if (b.do === 'reset') await remove(`phone/${s.id}/${c}`);
  if (b.do === 'save') s = await change('session', newSession(), x => { for (const k in FIELDS) if (k in b) x[k] = text(b[k], FIELDS[k]); return x; });
  if (b.do === 'new') {
    if (s.stage === 'live') return json({ error: 'The session is live. End it first.' }, 409);
    const old = s.id;
    s = await change('session', newSession(), x => x.id === old ? { ...newSession(), title: x.title, items: x.items, fee: x.fee, pay: x.pay } : x);
  }
  // The page already holds most members, so only the ones it does not have are read again.
  const [codes, used] = await Promise.all([listKeys(`member/${s.id}/`), listKeys(`phone/${s.id}/`)]);
  const have = new Set(Array.isArray(b.have) && b.id === s.id ? b.have : []), want = codes.filter(k => !have.has(k)), people = [];
  for (let i = 0; i < want.length; i += 50) people.push(...await Promise.all(want.slice(i, i + 50).map(async k => ({ code: k, ...(await read(`member/${s.id}/${k}`)) }))));
  return json({ state: publicState(s), made: code, codes, used, people: people.filter(p => p.name) });
};
export const config = { path: '/organiser-data' };
