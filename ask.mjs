// A member has paid the organiser's UPI ID and asks to be let in. The organiser checks the money and approves.
import { json, missing, session, publicState, read, put, addNew, remove, listKeys, waiting, newAsk, askStatus, cleanNames, text } from '../lib/core.mjs';
const ID = /^[0-9a-f]{16}$/, SID = /^[0-9a-f]{10}$/;
export default async req => {
  if (req.method !== 'POST') return json({ error: 'Not allowed' }, 405);
  if (missing().length) return json({ error: 'The app is not ready yet.' }, 503);
  const b = await req.json().catch(() => ({})), device = text(b.device, 60);
  if (device.length < 16) return json({ error: 'Please reload this page.' }, 400);
  if (b.do === 'check') return json(ID.test(b.ask) && SID.test(b.session) ? await askStatus(b.session, b.ask, device) : { state: 'gone' });
  const s = await session();
  if (b.id !== s.id) return json({ error: 'The session has changed. Please reload this page.' }, 409);
  if (!publicState(s).byUpi) return json({ error: 'UPI payment is not open now. Please contact the organiser.' }, 409);
  const heads = Math.round(Number(b.heads)), names = cleanNames(b.names, 10), phone = text(b.phone, 20).replace(/[^\d+]/g, '');
  if (!(heads >= 1 && heads <= 10) || names.length !== heads) return json({ error: 'Please enter the name of each person.' }, 400);
  if (phone.replace(/\D/g, '').length < 10) return json({ error: 'Please enter your full WhatsApp number.' }, 400);
  // Before the member pays: is there still a place?
  if (b.do === 'room') {
    if (s.stage === 'ended' || (s.stage === 'live' && !s.late)) return json({ error: 'Entry is closed for this session.' }, 409);
    if (b.fee !== s.fee) return json({ error: 'The fee has changed. Please check the new amount.' }, 409);
    const [m, w] = await Promise.all([listKeys(`member/${s.id}/`), waiting(s.id)]);
    if (m.length + w.length >= s.max) return json({ error: 'This session is full. Please do not pay. Contact the organiser.' }, 409);
    return json({ ok: true });
  }
  // After the member has paid: never refuse for a full or closed session. The organiser decides.
  if (b.do === 'send') {
    if (s.stage === 'ended') return json({ error: 'This session is over. Please contact the organiser about your payment.' }, 409);
    const ref = text(b.ref, 40).toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (ref.length < 8 || ref.length > 35 || !/\d{4}/.test(ref)) return json({ error: 'Please check the UPI reference number. It usually has 12 digits.' }, 400);
    const refKey = 'ref/' + ref, told = Math.round(Number(b.fee) || 0) * heads, mine = { device, at: new Date().toISOString() };
    if (!(await addNew(refKey, mine))) {
      // The same phone pressing twice, or sending again after a lost reply, gets its own request back.
      const old = await read(refKey), busy = old && !old.ask && Date.now() - Date.parse(old.at) < 20000;
      if (old?.ask && old.device === device && old.sid === s.id) return json({ ask: old.ask, session: s.id });
      if (busy) return json({ error: 'Still sending. Please wait a few seconds and try again.' }, 409);
      if (old?.ask) return json({ error: 'This reference number was already used. Please check it, or contact the organiser.' }, 409);
      await remove(refKey); if (!(await addNew(refKey, mine))) return json({ error: 'Please try again.' }, 409);
    }
    const ask = await newAsk(s.id, { device, refKey, ref, amount: s.fee * heads, ...(told && told !== s.fee * heads ? { told } : {}), person: { name: names[0], heads, names, gotra: text(b.gotra, 40), phone } });
    await put(refKey, { ...mine, sid: s.id, ask });
    return json({ ask, session: s.id });
  }
  return json({ error: 'Not allowed' }, 400);
};
export const config = { path: '/ask', rateLimit: { windowLimit: 300, windowSize: 60, aggregateBy: ['ip', 'domain'] } };
