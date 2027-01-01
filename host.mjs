// Aachar's screen. He sees names and gotra, never phone numbers or payments.
import { json, isLogin, session, change, newSession, publicState, video, HOST_UID, people, here, onAir, attendance } from '../lib/core.mjs';
export default async req => {
  if (req.method !== 'POST') return json({ error: 'Not allowed' }, 405);
  if (!isLogin(req, 'host')) return json({ error: 'Please log in again.' }, 401);
  const b = await req.json().catch(() => ({})); let s = await session();
  if (b.do === 'set') { await change('session', newSession(), x => {
    if (x.id !== s.id) return x;
    if (['open', 'live', 'ended'].includes(b.stage)) x.stage = b.stage;
    if (b.stage === 'live') { x.liveAt ||= Date.now(); x.endAt = 0; }
    if (b.stage === 'ended' && x.liveAt) x.endAt ||= Date.now();
    if (typeof b.fault === 'boolean') x.fault = b.fault;
    if (typeof b.late === 'boolean') x.late = b.late;
    if (Number.isInteger(b.cue) && b.cue >= 0 && b.cue < 5) x.cue = b.cue;
    return x;
  }); s = await session(); }
  if (b.do === 'beat' || (b.do === 'set' && (b.stage === 'live' || b.stage === 'ended'))) await onAir(s);
  const out = { state: publicState(s) };
  if (b.do === 'attendance') { const a = await attendance(s.id, s); for (const r of Object.values(a.rows)) delete r.refund; out.attendance = a; }
  if (b.do === 'video') out.video = video(s.id, HOST_UID, true);
  if (b.do === 'look') { const [p, h] = await Promise.all([people(s.id, b.id === s.id ? b.have : [], true), here(s.id)]); Object.assign(out, p, { here: h }); }
  return json(out);
};
export const config = { path: '/host' };
