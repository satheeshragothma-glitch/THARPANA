// Aachar's screen.
import { json, isLogin, session, change, newSession, publicState, video, HOST_UID, listKeys } from '../lib/core.mjs';
export default async req => {
  if (req.method !== 'POST') return json({ error: 'Not allowed' }, 405);
  if (!isLogin(req, 'host')) return json({ error: 'Please log in again.' }, 401);
  const b = await req.json().catch(() => ({}));
  let s = await session();
  if (b.do === 'set') s = await change('session', newSession(), x => {
    if (x.id !== s.id) return x;
    if (['open', 'live', 'ended'].includes(b.stage)) x.stage = b.stage;
    if (typeof b.late === 'boolean') x.late = b.late;
    if (Number.isInteger(b.cue) && b.cue >= 0 && b.cue < 5) x.cue = b.cue;
    return x;
  });
  const out = { state: publicState(s) };
  if (b.do === 'video') out.video = video(s.id, HOST_UID, true);
  if (b.do === 'look') out.phones = (await listKeys(`phone/${s.id}/`)).length;
  return json(out);
};
export const config = { path: '/host' };
