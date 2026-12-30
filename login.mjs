import { json, missing, checkPassword, makeLogin } from '../lib/core.mjs';
export default async req => {
  if (req.method !== 'POST') return json({ error: 'Not allowed' }, 405);
  const m = missing();
  if (m.length) return json({ error: 'Netlify settings to fix: ' + m.join(', ') }, 503);
  const b = await req.json().catch(() => ({}));
  if (!checkPassword(b.role, b.password ?? '')) return json({ error: 'Wrong password.' }, 401);
  return json({ login: makeLogin(b.role) });
};
export const config = { path: '/login', rateLimit: { windowLimit: 12, windowSize: 60, aggregateBy: ['ip', 'domain'] } };
