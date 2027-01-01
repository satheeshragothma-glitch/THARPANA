// Organiser's page: members, payments, session details and past sessions.
import { json, isLogin, session, change, newSession, publicState, KEEP, read, addNew, remove, listKeys, makeCode, cleanCode, text, people, here, clearHere, settle, payReady, approve, waiting, put, attendance, readAll } from '../lib/core.mjs';
const FIELDS = { title: 60, start: 16, items: 400, pay: 300, notice: 160, help: 20, email: 80, address: 200, upi: 60, upiName: 50 };
// Corrected WhatsApp numbers, by code.
const numbers = async sid => Object.fromEntries(Object.entries(await readAll(`num/${sid}/`)).filter(x => x[1]).map(([k, v]) => [k, v.phone]));
export default async req => {
  if (req.method !== 'POST') return json({ error: 'Not allowed' }, 405);
  if (!isLogin(req, 'admin')) return json({ error: 'Please log in again.' }, 401);
  const b = await req.json().catch(() => ({})); let s = await session(); const more = {};
  if (b.do === 'past') return json({ past: (await Promise.all((await listKeys('past/')).map(async k => ({ id: k, ...(await read('past/' + k)) })))).sort((x, y) => y.at.localeCompare(x.at)) });
  if (b.do === 'old' || b.do === 'erase') {
    if (!/^[0-9a-f]{10}$/.test(b.old) || b.old === s.id || !(await read('past/' + b.old))) return json({ error: 'Session not found.' }, 404);
    if (b.do === 'old') return json({ ...(await people(b.old, [])), nums: await numbers(b.old), attendance: await attendance(b.old, await read('past/' + b.old)) });
    for (const t of ['member', 'names', 'phone', 'pass', 'order', 'paid', 'ask', 'no', 'att', 'refund', 'num']) { const ks = await listKeys(`${t}/${b.old}/`); for (let i = 0; i < ks.length; i += 60) await Promise.all(ks.slice(i, i + 60).map(k => remove(`${t}/${b.old}/${k}`))); }
    await remove('air/' + b.old);
    await change('past/' + b.old, {}, p => ({ ...p, erased: true }));
    return json({ ok: true });
  }
  // The page names the session it is showing, so an old tab cannot change a newer session.
  if (b.do !== 'look' && b.id !== s.id) return json({ error: 'A newer session has started. Reload this page.' }, 409);
  const c = cleanCode(b.code);
  if (b.do === 'fault') { await change('session', newSession(), x => { if (x.id === s.id) x.fault = !!b.on; return x; }); s = await session(); }
  if (b.do === 'refund' && await read(`member/${s.id}/${c}`)) await (['Refunded', 'Next session', 'No refund'].includes(b.what) ? put(`refund/${s.id}/${c}`, { what: b.what, at: new Date().toISOString() }) : remove(`refund/${s.id}/${c}`));
  if (['attendance', 'fault', 'refund'].includes(b.do)) more.attendance = await attendance(s.id, s);
  if (b.do === 'add') {
    const name = text(b.name, 60); if (!name) return json({ error: 'Please enter the name.' }, 400);
    const person = { name, heads: Math.min(10, Math.max(1, Math.round(Number(b.heads)) || 1)), phone: text(b.phone, 20).replace(/[^\d+]/g, ''), amount: Math.max(0, Number(b.amount) || 0), ref: text(b.ref, 40), at: new Date().toISOString() };
    let code; do code = makeCode(); while (!(await addNew(`member/${s.id}/${code}`, person))); more.made = code;
  }
  if (b.do === 'remove') { const n = await listKeys(`names/${s.id}/${c}/`); await Promise.all([remove(`member/${s.id}/${c}`), remove(`phone/${s.id}/${c}`), remove(`num/${s.id}/${c}`), ...n.map(k => remove(`names/${s.id}/${c}/${k}`))]); }
  // The member gave a wrong number. "fresh" also frees the code for a different phone.
  if (b.do === 'number') {
    const phone = text(b.phone, 20).replace(/[^\d+]/g, ''), n = phone.replace(/\D/g, '').length; if (n < 10 || n > 15) return json({ error: 'Please enter the full WhatsApp number.' }, 400);
    const o = /^[0-9a-f]{16}$/.test(b.ask) ? await read(`ask/${s.id}/${b.ask}`) : null, k = o ? o.code : c;
    if (!o && !(k && await read(`member/${s.id}/${k}`))) return json({ error: 'This member was not found. Reload the page.' }, 404);
    await put(`num/${s.id}/${k}`, { phone, at: new Date().toISOString() });
    if (!o && b.fresh) { await addNew(`pass/${s.id}/${k}`, { at: new Date().toISOString() }); await remove(`phone/${s.id}/${k}`); }
  }
  // "pass" lets this one family in even after Aachar has closed entry.
  if (b.do === 'reset' && await read(`member/${s.id}/${c}`)) { await addNew(`pass/${s.id}/${c}`, { at: new Date().toISOString() }); await remove(`phone/${s.id}/${c}`); }
  if (b.do === 'approve' || b.do === 'decline') {
    if (!/^[0-9a-f]{16}$/.test(b.ask) || !(await read(`ask/${s.id}/${b.ask}`))) return json({ error: 'This request was not found. Reload the page.' }, 404);
    const [yes, no] = await Promise.all([read(`paid/${s.id}/${b.ask}`), read(`no/${s.id}/${b.ask}`)]);
    if (b.do === 'approve') { if (no) return json({ error: 'This request was already declined. Ask the member to send it again.' }, 409); more.made = await approve(s.id, b.ask); }
    else if (yes) return json({ error: 'This request was already approved. To undo it, use Remove in the member list.' }, 409);
    else if (!no) { const o = await read(`ask/${s.id}/${b.ask}`); await addNew(`no/${s.id}/${b.ask}`, { why: text(b.why, 160) || 'The payment was not found.', at: new Date().toISOString() }); if (o.refKey) await remove(o.refKey); }
  }
  if (b.do === 'save') {
    if (b.upi && !/^[A-Za-z0-9._-]{2,}@[A-Za-z0-9.-]{2,}$/.test(text(b.upi, 60))) return json({ error: 'Please check the UPI ID. It looks like name@bank.' }, 400);
    if (b.help && text(b.help, 20).replace(/\D/g, '').length < 10) return json({ error: 'Please enter the full WhatsApp number for help.' }, 400);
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
    const left = (await waiting(s.id)).length; if (left) return json({ error: `${left} payment${left > 1 ? 's are' : ' is'} still waiting. Approve or decline first.` }, 409);
    const all = Object.values((await people(s.id, [])).recs).filter(p => p.at);
    if (all.length) await addNew('past/' + s.id, { title: s.title, start: s.start, liveAt: s.liveAt || 0, endAt: s.endAt || 0, fault: !!s.fault, families: all.length, people: all.reduce((t, p) => t + p.heads, 0), amount: all.reduce((t, p) => t + (p.amount || 0), 0), at: new Date().toISOString() });
    const old = s; await change('session', newSession(), x => { if (x.id !== old.id) return x; const n = newSession(); for (const k of KEEP) n[k] = old[k]; return n; });
    await clearHere(old.id); s = await session();
  }
  const same = b.id === s.id, [p, used, h, asks, nums] = await Promise.all([people(s.id, same ? b.have : []), listKeys(`phone/${s.id}/`), here(s.id), waiting(s.id), numbers(s.id)]);
  const seen = new Set(same && Array.isArray(b.haveAsks) ? b.haveAsks : []), askRecs = {};
  await Promise.all(asks.filter(k => !seen.has(k)).slice(0, 200).map(async k => { const o = await read(`ask/${s.id}/${k}`); if (o) { const { device, refKey, ...safe } = o; askRecs[k] = safe; } }));
  return json({ state: { ...publicState(s), max: s.max }, ...more, ...p, used, here: h, asks, askRecs, nums });
};
export const config = { path: '/organiser-data' };
