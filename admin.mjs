// Organiser's page: members, payments, session details and past sessions.
import { json, isLogin, session, change, newSession, publicState, KEEP, read, addNew, remove, listKeys, makeCode, cleanCode, text, people, here, clearHere, settle, payReady } from '../lib/core.mjs';
const FIELDS = { title: 60, start: 16, items: 400, pay: 300, notice: 160, help: 20, email: 80, address: 200 };
export default async req => {
  if (req.method !== 'POST') return json({ error: 'Not allowed' }, 405);
  if (!isLogin(req, 'admin')) return json({ error: 'Please log in again.' }, 401);
  const b = await req.json().catch(() => ({})); let s = await session(); const more = {};
  if (b.do === 'past') return json({ past: (await Promise.all((await listKeys('past/')).map(async k => ({ id: k, ...(await read('past/' + k)) })))).sort((x, y) => y.at.localeCompare(x.at)) });
  if (b.do === 'old' || b.do === 'erase') {
    if (!/^[0-9a-f]{10}$/.test(b.old) || b.old === s.id || !(await read('past/' + b.old))) return json({ error: 'Session not found.' }, 404);
    if (b.do === 'old') return json(await people(b.old, []));
    for (const t of ['member', 'names', 'phone', 'order', 'paid']) { const ks = await listKeys(`${t}/${b.old}/`); for (let i = 0; i < ks.length; i += 60) await Promise.all(ks.slice(i, i + 60).map(k => remove(`${t}/${b.old}/${k}`))); }
    await change('past/' + b.old, {}, p => ({ ...p, erased: true }));
    return json({ ok: true });
  }
  // The page names the session it is showing, so an old tab cannot change a newer session.
  if (b.do !== 'look' && b.id !== s.id) return json({ error: 'A newer session has started. Reload this page.' }, 409);
  const c = cleanCode(b.code);
  if (b.do === 'add') {
    const name = text(b.name, 60); if (!name) return json({ error: 'Please enter the name.' }, 400);
    const person = { name, heads: Math.min(10, Math.max(1, Math.round(Number(b.heads)) || 1)), phone: text(b.phone, 20).replace(/[^\d+]/g, ''), amount: Math.max(0, Number(b.amount) || 0), ref: text(b.ref, 40), at: new Date().toISOString() };
    let code; do code = makeCode(); while (!(await addNew(`member/${s.id}/${code}`, person))); more.made = code;
  }
  if (b.do === 'remove') { const n = await listKeys(`names/${s.id}/${c}/`); await Promise.all([remove(`member/${s.id}/${c}`), remove(`phone/${s.id}/${c}`), ...n.map(k => remove(`names/${s.id}/${c}/${k}`))]); }
  if (b.do === 'reset') await remove(`phone/${s.id}/${c}`);
  if (b.do === 'save') {
    if (b.start && !/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(b.start)) return json({ error: 'Please check the date and time.' }, 400);
    await change('session', newSession(), x => { for (const k in FIELDS) if (k in b) x[k] = text(b[k], FIELDS[k]); if ('fee' in b) x.fee = Math.min(100000, Math.max(0, Math.round(Number(b.fee)) || 0)); if ('max' in b) x.max = Math.min(2000, Math.max(1, Math.round(Number(b.max)) || 50)); return x; });
    s = await session();
  }
  if (b.do === 'unpaid') {
    const [all, paid] = await Promise.all([listKeys(`order/${s.id}/`), listKeys(`paid/${s.id}/`)]), done = new Set(paid), rest = all.filter(k => !done.has(k)).slice(0, 60); more.found = 0; more.checked = rest.length;
    if (payReady()) for (let i = 0; i < rest.length; i += 15) for (const r of await Promise.allSettled(rest.slice(i, i + 15).map(k => settle(s.id, k)))) if (r.value?.paid) more.found++;
  }
  if (b.do === 'new') {
    if (s.stage === 'live') return json({ error: 'The session is live. End it first.' }, 409);
    const all = Object.values((await people(s.id, [])).recs).filter(p => p.at);
    if (all.length) await addNew('past/' + s.id, { title: s.title, start: s.start, families: all.length, people: all.reduce((t, p) => t + p.heads, 0), amount: all.reduce((t, p) => t + (p.amount || 0), 0), at: new Date().toISOString() });
    const old = s; await change('session', newSession(), x => { if (x.id !== old.id) return x; const n = newSession(); for (const k of KEEP) n[k] = old[k]; return n; });
    await clearHere(old.id); s = await session();
  }
  const [p, used, h] = await Promise.all([people(s.id, b.id === s.id ? b.have : []), listKeys(`phone/${s.id}/`), here(s.id)]);
  return json({ state: { ...publicState(s), max: s.max }, ...more, ...p, used, here: h });
};
export const config = { path: '/organiser-data' };
