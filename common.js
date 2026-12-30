const $ = i => document.getElementById(i);
const CUES = ['Repeat after Aachar', 'Say your gotra', 'Say the name', 'Offer sesame and water', 'Please wait'];
const save = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} };
const load = k => { try { return localStorage.getItem(k); } catch { return null; } };
const post = async (path, body, login) => {
  let r;
  try { r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json', ...(login ? { authorization: 'Bearer ' + login } : {}) }, body: JSON.stringify(body) }); }
  catch { throw Object.assign(new Error('No internet connection. Please check it and try again.'), { net: true }); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(d.error || (r.status === 429 ? 'Too many tries. Please wait one minute.' : 'Something went wrong. Please try again.')), { status: r.status, out: d.out });
  return d;
};
const within = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(Object.assign(new Error('slow'), { code: 'NO_ANSWER' })), ms))]);
const awake = () => navigator.wakeLock?.request('screen').catch(() => {});
