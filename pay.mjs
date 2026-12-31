// Online payment with Razorpay. The amount is always worked out here, never taken from the phone.
import { json, missing, session, publicState, addNew, listKeys, razorpay, payReady, payKey, goodSignature, settle, cleanNames, text } from '../lib/core.mjs';
const ID = /^[A-Za-z0-9_]{6,40}$/;
export default async req => {
  if (req.method !== 'POST') return json({ error: 'Not allowed' }, 405);
  if (missing().length || !payReady()) return json({ error: 'Online payment is not ready yet. Please contact the organiser.' }, 503);
  const b = await req.json().catch(() => ({})), device = text(b.device, 60);
  if (device.length < 16) return json({ error: 'Please reload this page.' }, 400);
  try {
    if (b.do === 'start') {
      const s = await session();
      if (b.id !== s.id) return json({ error: 'The session has changed. Please reload this page.' }, 409);
      if (s.stage === 'ended' || (s.stage === 'live' && !s.late)) return json({ error: 'Entry is closed for this session.' }, 409);
      if (!(s.fee > 0) || b.fee !== s.fee) return json({ error: 'The fee has changed. Please reload this page.' }, 409);
      const heads = Math.round(Number(b.heads)), names = cleanNames(b.names, 10), phone = text(b.phone, 20).replace(/[^\d+]/g, '');
      if (!(heads >= 1 && heads <= 10) || names.length !== heads) return json({ error: 'Please enter the name of each person.' }, 400);
      if (phone.replace(/\D/g, '').length < 10) return json({ error: 'Please enter your full WhatsApp number.' }, 400);
      if ((await listKeys(`member/${s.id}/`)).length >= s.max) return json({ error: 'This session is full. Please contact the organiser.' }, 409);
      const paise = Math.round(s.fee * heads * 100);
      const o = await razorpay('/orders', { amount: paise, currency: 'INR', receipt: s.id + '-' + Date.now().toString(36), notes: { session: s.id, title: s.title, people: String(heads) } });
      await addNew(`order/${s.id}/${o.id}`, { device, paise, person: { name: names[0], heads, names, gotra: text(b.gotra, 40), phone }, at: new Date().toISOString() });
      return json({ key: payKey(), order: o.id, session: s.id, amount: paise });
    }
    if (b.do === 'check') {
      if (!ID.test(b.order) || !/^[0-9a-f]{10}$/.test(b.session)) return json({ error: 'Payment not found.' }, 400);
      if (b.payment && !goodSignature(b.order, String(b.payment), b.signature)) return json({ error: 'This payment could not be confirmed. Please contact the organiser.' }, 400);
      const r = await settle(b.session, b.order);
      if (!r || r.device !== device) return json({ error: 'Payment not found.' }, 404);
      return json({ paid: r.paid, code: r.code });
    }
  } catch (e) {
    console.error('pay', e.message);
    return json({ error: b.do === 'start' ? 'The payment service did not answer. No money was taken. Please try again.' : 'We could not check your payment just now. Trying again.' }, 502);
  }
  return json({ error: 'Not allowed' }, 400);
};
export const config = { path: '/pay', rateLimit: { windowLimit: 200, windowSize: 60, aggregateBy: ['ip', 'domain'] } };
