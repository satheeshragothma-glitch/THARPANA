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
// Catches a wrong digit count or an Indian mobile number that cannot exist.
const badPhone = p => { const n = phoneNo(p); return n.length < 10 || n.length > 15 || (n.startsWith('91') && !/^91[6-9]\d{9}$/.test(n)) ? 'Please check the WhatsApp number. An Indian number has 10 digits. Outside India, start with the country code.' : ''; };
const waLink = (p, t) => `https://wa.me/${phoneNo(p)}?text=` + encodeURIComponent(t);
// Attendance list, the same for Aachar and the organiser. The organiser's page adds a refund choice.
const VERDICT = { ours: ['Problem on our side', 'Refund or next session'], check: ['Connection trouble, please check', 'Speak to the member'], full: ['Attended fully', 'No refund needed'], late: ['Joined late', 'No refund needed'], early: ['Left early on their own', 'No refund needed'], absent: ['Paid but did not attend', 'No refund needed'], none: ['Waiting, tharpana not started', 'Decide after the session'] };
const hm = t => t ? new Date(t).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) : '';
const attNote = r => [r.first && `${hm(r.first)} to ${hm(r.end)}, watched ${r.min} min`, r.said === 'no' && 'says there was a problem', r.said === 'yes' && 'says it was fine'].filter(Boolean).join(' · ');
const showAtt = (box, a, list, extra) => {
  const head = el('p', !a.liveAt ? 'The tharpana has not been live yet.' : `Live from ${hm(a.liveAt)} ${a.endAt ? 'to ' + hm(a.endAt) : 'until now'}, ${a.min} min.${a.gaps.length ? ` Aachar's video stopped ${a.gaps.length === 1 ? 'once' : a.gaps.length + ' times'}: ${a.gaps.map(g => hm(g[0]) + ' to ' + hm(g[1])).join(', ')}.` : ' No break on our side.'}`, 'st'); box.replaceChildren(head);
  if (a.fault) box.append(el('p', 'Marked as: problem on our side.', 'note'));
  for (const v in VERDICT) { const L = list.filter(p => a.rows[p.code]?.v === v); if (!L.length) continue; const h = el('h3', `${VERDICT[v][0]}: ${L.length}`); h.style.marginTop = '14px'; box.append(h, el('small', VERDICT[v][1]));
    for (const p of L) { const r = a.rows[p.code], d = el('div', null, 'person'), t = el('p'); t.append(el('b', p.names.join(', '))); const n = attNote(r); if (n) t.append(el('br'), n); d.append(t); if (extra) extra(d, p, r); box.append(d); } } };
// Joins new records to the ones this page already has, and gives one list of families.
const merge = (old, d) => { const box = {}; for (const k of d.keys) { const v = d.recs[k] || (old?.id === d.state?.id ? old?.box[k] : null); if (v) box[k] = v; }
  const list = Object.keys(box).filter(k => k[0] === 'm').map(k => { const code = k.slice(2), n = Object.keys(box).filter(x => x.startsWith('n/' + code + '/')).sort((a, b) => a.split('/')[2] - b.split('/')[2]).pop(), m = box[k], w = n ? box[n] : m;
    return { ...m, code, phone: d.nums?.[code] || m.phone, names: w.names?.length ? w.names : [m.name], gotra: w.gotra || '', here: (d.here || []).includes(code) }; });
  return { id: d.state?.id, box, list }; };
