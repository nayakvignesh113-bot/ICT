// Turns pasted text into questions.
import { uid } from './util.js';
export const HELP = `1. What removes metal in EDM?
A) Cutting edge
*B) Sparks
C) Chemicals
Why: Each spark melts a tiny crater.
CO: CO3

2. Which are thermal processes?
*A) EDM
*B) PAM
C) ECM

3. ECM needs a conducting workpiece.
Answer: True

4. On time 200 µs, off time 100 µs. Duty cycle?
Answer: 66.7 +- 0.5 %
Marks: 2

5. Name the fluid in the EDM gap.
Answer: dielectric | kerosene

6. Put these in order.
Order: Breakdown > Plasma channel > Melting > Flushing

7. Match process and energy.
Match: ECM = Electrochemical; EDM = Thermal

8. Why is vacuum needed in EBM?
Written`;
export function parse(text) {
  const out = [], bad = []; const blocks = text.replace(/\r/g, '').split(/\n(?=\s*(?:Q\s*)?\d+\s*[.):]\s)/i).map((b) => b.trim()).filter(Boolean);
  blocks.forEach((b, n) => { const q = { id: uid(), type: '', q: '', marks: 1, co: '', bloom: '' }; const stem = [], opts = [], right = []; let ans = null;
    for (const raw of b.split('\n')) { const l = raw.trim(); if (!l) continue; let m;
      if ((m = l.match(/^(\*)?\s*\(?([A-H])[).]\s*(\*)?\s*(.+)$/))) { let t = m[4]; const r = m[1] || m[3] || /\s\*$/.test(t); if (r) right.push(opts.length); opts.push(t.replace(/\s\*$/, '')); }
      else if ((m = l.match(/^(?:why|explanation)\s*:\s*(.+)$/i))) q.why = m[1]; else if ((m = l.match(/^co\s*:\s*(.+)$/i))) q.co = m[1].toUpperCase().replace(/\s/g, ''); else if ((m = l.match(/^marks?\s*:\s*([\d.]+)/i))) q.marks = +m[1] || 1; else if ((m = l.match(/^bloom\s*:\s*(\w+)/i))) q.bloom = m[1][0].toUpperCase() + m[1].slice(1).toLowerCase(); else if ((m = l.match(/^(?:at|time)\s*:\s*(?:(\d+):)?(\d+)$/i))) q.at = +(m[1] || 0) * 60 + +m[2];
      else if ((m = l.match(/^order\s*:\s*(.+)$/i))) { q.type = 'order'; q.items = m[1].split('>').map((s) => s.trim()).filter(Boolean); } else if ((m = l.match(/^match\s*:\s*(.+)$/i))) { q.type = 'match'; q.pairs = m[1].split(';').map((s) => s.split('=').map((z) => z.trim())).filter((p) => p.length === 2 && p[0] && p[1]); }
      else if (/^written\.?$/i.test(l)) q.type = 'open'; else if ((m = l.match(/^(?:answer|ans)\s*[:.]\s*(.+)$/i))) ans = m[1].trim(); else if (opts.length) opts[opts.length - 1] += ' ' + l; else stem.push(l); }
    q.q = stem.join('\n').replace(/^(?:Q\s*)?\d+\s*[.):]\s*/i, '');
    if (opts.length) { q.opts = opts; if (ans) { const L = (/^\s*(?:option\s*)?\(?[a-h][).]?(?:\s*(?:,|and|&)\s*\(?[a-h][).]?)*\s*$/i.test(ans) ? ans.toUpperCase().replace(/OPTION|AND/g, ' ') : ans).match(/\b[A-H]\b/g); if (L) right.push(...L.map((c) => c.charCodeAt(0) - 65)); else { const i = opts.findIndex((o) => o.toLowerCase() === ans.toLowerCase()); if (i >= 0) right.push(i); } } const r = [...new Set(right)].filter((i) => i < opts.length).sort((a, b) => a - b); if (r.length > 1) { q.type = 'multi'; q.ans = r; } else { q.type = 'mcq'; q.ans = r[0] ?? null; } }
    else if (!q.type && ans != null) { let m; if (/^(true|false|t|f)$/i.test(ans)) { q.type = 'tf'; q.ans = /^t/i.test(ans); } else if ((m = ans.match(/^([-+]?[\d.]+(?:e[-+]?\d+)?)\s*(?:(?:\+-|\+\/-|±)\s*([\d.]+))?\s*([^\d|]*)$/i)) && isFinite(+m[1])) { q.type = 'num'; q.ans = +m[1]; q.tol = +(m[2] || 0); q.unit = m[3].trim(); } else { q.type = 'text'; q.ans = ans.split('|').map((s) => s.trim()).join('|'); } }
    if (!q.q || !q.type) bad.push(n + 1); else out.push(q); });
  return { out, bad };
}
