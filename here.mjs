// "I am still here" from each open phone: who is present now, and how long each family could watch.
import { json, session, read, cleanCode, text, mark, attend } from '../lib/core.mjs';
export default async req => {
  if (req.method !== 'POST') return json({ error: 'Not allowed' }, 405);
  const b = await req.json().catch(() => ({})), code = cleanCode(b.code), s = await session();
  const [who, phone] = await Promise.all([read(`member/${s.id}/${code}`), read(`phone/${s.id}/${code}`)]);
  if (!who || !phone || phone.device !== text(b.device, 60)) return json({ error: 'Your place was changed by the organiser. Please contact them.', out: true }, 403);
  if (!b.left) await mark(s.id, code);
  await attend(s, code, { kind: b.k, left: !!b.left, said: b.said });
  return json({ ok: true });
};
export const config = { path: '/here' };
