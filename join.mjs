// A member enters with a personal code. The first phone to use a code keeps it.
import { json, missing, session, publicState, read, addNew, listKeys, cleanCode, cleanNames, newUid, video, text, mark } from '../lib/core.mjs';
export default async req => {
  if (req.method !== 'POST') return json({ error: 'Not allowed' }, 405);
  if (missing().length) return json({ error: 'The app is not ready yet.' }, 503);
  const b = await req.json().catch(() => ({})), code = cleanCode(b.code), device = text(b.device, 60);
  if (!code || device.length < 16) return json({ error: 'Please enter your code.' }, 400);
  const s = await session(), who = await read(`member/${s.id}/${code}`);
  if (!who) return json({ error: 'This code is not correct for this session. Please check it with the organiser.', out: true }, 403);
  const k = `phone/${s.id}/${code}`; let phone = await read(k);
  if (!phone) {
    if (s.stage === 'live' && !s.late && !(await read(`pass/${s.id}/${code}`))) return json({ error: 'Entry is closed for this session.', out: true }, 403);
    const mine = { device, uid: newUid(), at: new Date().toISOString() };
    phone = (await addNew(k, mine)) ? mine : await read(k);
  }
  if (phone?.device !== device) return json({ error: 'This code is already in use on another phone. If that was you, ask the organiser to allow the new one.', out: true }, 409);
  const N = `names/${s.id}/${code}/`, saved = (await listKeys(N)).map(Number).sort((a, b) => a - b);
  let last = saved.length ? await read(N + saved.at(-1)) : { names: who.names || [], gotra: who.gotra || '' };
  if (b.names) {
    const names = cleanNames(b.names, who.heads);
    if (names.length !== who.heads) return json({ error: 'Please enter the name of each person.' }, 400);
    if (saved.length >= 9) return json({ error: 'The names were changed too many times. Please ask the organiser.' }, 409);
    last = { names, gotra: text(b.gotra, 40) };
    await addNew(N + ((saved.at(-1) || 0) + 1), last);
  }
  await mark(s.id, code).catch(() => {});
  return json({ state: publicState(s), name: last.names[0] || who.name, heads: who.heads, names: last.names, gotra: last.gotra, paid: who.amount || 0, ref: who.ref || '', video: s.stage === 'live' ? video(s.id, phone.uid, false) : null });
};
export const config = { path: '/join', rateLimit: { windowLimit: 300, windowSize: 60, aggregateBy: ['ip', 'domain'] } };
