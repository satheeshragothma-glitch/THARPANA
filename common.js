const $ = i => document.getElementById(i);
const CUES = ['Repeat after Aachar', 'Say your gotra', 'Say the name', 'Offer sesame and water', 'Please wait'];
const save = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} };
const load = k => { try { return localStorage.getItem(k); } catch { return null; } };
const el = (t, x, c) => { const e = document.createElement(t); if (x != null) e.textContent = x; if (c) e.className = c; return e; };
const rs = n => '₹' + Number(n || 0).toLocaleString('en-IN');
const many = (n, a, b) => n + ' ' + (n === 1 ? a : b);
const post = async (path, body, login, stay) => {
  let r;
  try { r = await fetch(path, { method: 'POST', keepalive: !!stay, headers: { 'content-type': 'application/json', ...(login ? { authorization: 'Bearer ' + login } : {}) }, body: JSON.stringify(body) }); }
  catch { throw Object.assign(new Error('No internet connection. Please check it and try again.'), { net: true }); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(d.error || (r.status === 429 ? 'Too many tries. Please wait one minute.' : 'Something went wrong. Please try again.')), { status: r.status, out: d.out });
  return d;
};
const within = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(Object.assign(new Error('slow'), { code: 'NO_ANSWER' })), ms))]);
const awake = () => navigator.wakeLock?.request('screen').catch(() => {});
// Session times are kept as India time.
const startAt = s => s?.start ? new Date(s.start + ':00+05:30') : null;
const whenText = s => { const d = startAt(s); if (!d || isNaN(d)) return ''; const f = z => new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit', timeZone: z }).format(d);
  const a = f('Asia/Kolkata'), b = f(undefined); return a === b ? a : `${a} India time (${b} for you)`; };
const phoneNo = p => { let n = String(p || '').replace(/\D/g, ''); if (n.length === 11 && n[0] === '0') n = n.slice(1); return n.length === 10 ? '91' + n : n; };
const waLink = (p, t) => `https://wa.me/${phoneNo(p)}?text=` + encodeURIComponent(t);
// Joins new records to the ones this page already has, and gives one list of families.
const merge = (old, d) => { const box = {}; for (const k of d.keys) { const v = d.recs[k] || (old?.id === d.state?.id ? old?.box[k] : null); if (v) box[k] = v; }
  const list = Object.keys(box).filter(k => k[0] === 'm').map(k => { const code = k.slice(2), n = Object.keys(box).filter(x => x.startsWith('n/' + code + '/')).sort((a, b) => a.split('/')[2] - b.split('/')[2]).pop(), m = box[k], w = n ? box[n] : m;
    return { ...m, code, names: w.names?.length ? w.names : [m.name], gotra: w.gotra || '', here: (d.here || []).includes(code) }; });
  return { id: d.state?.id, box, list }; };
