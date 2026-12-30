// A member enters with a personal code. The first phone to use a code keeps it.
import { json, missing, session, publicState, read, addNew, cleanCode, newUid, video, text } from '../lib/core.mjs';
export default async req => {
  if (req.method !== 'POST') return json({ error: 'Not allowed' }, 405);
  if (missing().length) return json({ error: 'The app is not ready yet.' }, 503);
  const b = await req.json().catch(() => ({}));
  const code = cleanCode(b.code), device = text(b.device, 60);
  if (!code || device.length < 16) return json({ error: 'Please enter your code.' }, 400);
  const s = await session(), who = await read(`member/${s.id}/${code}`);
  if (!who) return json({ error: 'This code is not correct for this session. Please check it with the organiser.', out: true }, 403);
  const k = `phone/${s.id}/${code}`;
  let phone = await read(k);
  if (!phone) {
    if (s.stage === 'live' && !s.late) return json({ error: 'Entry is closed for this session.', out: true }, 403);
    const mine = { device, uid: newUid(), at: new Date().toISOString() };
    phone = (await addNew(k, mine)) ? mine : await read(k);
  }
  if (phone?.device !== device) return json({ error: 'This code is already in use on another phone. If that was you, ask the organiser to reset it.', out: true }, 409);
  return json({ state: publicState(s), name: who.name, heads: who.heads, video: s.stage === 'live' ? video(s.id, phone.uid, false) : null });
};
export const config = { path: '/join', rateLimit: { windowLimit: 300, windowSize: 60, aggregateBy: ['ip', 'domain'] } };
