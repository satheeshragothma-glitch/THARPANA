// "I am still here" from each open phone, so Aachar can see who is present.
import { json, session, read, cleanCode, text, mark } from '../lib/core.mjs';
export default async req => {
  if (req.method !== 'POST') return json({ error: 'Not allowed' }, 405);
  const b = await req.json().catch(() => ({})), code = cleanCode(b.code), s = await session();
  const [who, phone] = await Promise.all([read(`member/${s.id}/${code}`), read(`phone/${s.id}/${code}`)]);
  if (!who || !phone || phone.device !== text(b.device, 60)) return json({ error: 'Your place was changed by the organiser. Please contact them.', out: true }, 403);
  await mark(s.id, code);
  return json({ ok: true });
};
export const config = { path: '/here' };
