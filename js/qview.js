// Draws one question and reads the answer. Used by tests, videos, simulations and the live class.
import { esc, fmt, $, $$, L, safeImg, n1 } from './util.js';
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
export const showAns = (q, a) => { // an answer in words, for review and reports
  if (a == null || a === '') return 'No answer'; const o = q.opts || [];
  if (q.type === 'mcq' || q.type === 'poll') return o[a] ?? '–'; if (q.type === 'multi') return a.map((i) => o[i]).join('; ') || 'None'; if (q.type === 'tf') return a ? 'True' : 'False';
  if (q.type === 'match') return a.map((r, i) => `${(q.left || q.pairs.map((p) => p[0]))[i]} → ${r || '?'}`).join('; '); if (q.type === 'order') return a.join(' → '); return String(a) + (q.type === 'num' && q.unit ? ' ' + q.unit : '');
};
export const keyText = (q, k) => (q.type === 'match' ? k.pairs.map((p) => p.join(' → ')).join('; ') : q.type === 'order' ? k.items.join(' → ') : q.type === 'text' ? String(k.ans).split('|')[0] : q.type === 'open' ? '' : showAns(q, k.ans));
export const blank = (q, v) => v == null || v === '' || (Array.isArray(v) && (!v.length || (q.type === 'match' && v.every((x) => !x)))) || (typeof v === 'string' && !v.trim());
export function mountQ(el, q, { value = null, key = null, locked = false, change = () => {}, head = true } = {}) {
  let v = value; const lock = locked || !!key; const T = q.type; if (T === 'match' && !v) v = q.left.map(() => ''); if (T === 'order' && !v) v = [...q.items];
  const draw = () => {
    let b = ''; const btn = (i, label, on, right, multi) => `<button type="button" class="opt ${multi ? 'multi' : ''} ${key ? (right ? 'right' : on ? 'wrong' : '') : ''}" data-i="${i}" aria-pressed="${!!on}" ${lock ? 'disabled' : ''}><b>${T === 'tf' ? (i ? 'F' : 'T') : T === 'scale' ? i + 1 : L(i)}</b><span>${label}</span>${key && on ? '<em>Your answer</em>' : ''}</button>`;
    if (T === 'mcq' || T === 'poll') b = `<div class="opts">${q.opts.map((o, i) => btn(i, fmt(o), v === i, key?.ans === i)).join('')}</div>`;
    else if (T === 'tf') b = `<div class="opts">${[true, false].map((x, i) => btn(i, x ? 'True' : 'False', v === x, key?.ans === x)).join('')}</div>`;
    else if (T === 'multi') b = `<p class="s">Choose every right answer.</p><div class="opts">${q.opts.map((o, i) => btn(i, fmt(o), (v || []).includes(i), key?.ans.includes(i), 1)).join('')}</div>`;
    else if (T === 'scale') b = `<div class="opts">${(q.opts || ['Lost', 'Shaky', 'Half way', 'Mostly clear', 'Could teach it']).map((o, i) => btn(i, esc(o), v === i + 1)).join('')}</div>`;
    else if (T === 'num') b = `<label class="f">Your answer${q.unit ? ` in ${esc(q.unit)}` : ''}<input id="qa-${q.id}" inputmode="decimal" autocomplete="off" value="${esc(v ?? '')}" ${lock ? 'disabled' : ''}></label>`;
    else if (T === 'text' || T === 'cloud') b = `<label class="f">Your answer<input id="qa-${q.id}" maxlength="${T === 'cloud' ? 30 : 200}" autocomplete="off" value="${esc(v ?? '')}" ${lock ? 'disabled' : ''}></label>`;
    else if (T === 'open') b = `<label class="f">Your answer<textarea id="qa-${q.id}" rows="5" maxlength="4000" ${lock ? 'disabled' : ''}>${esc(v ?? '')}</textarea></label>`;
    else if (T === 'match') b = `<div class="stack">${q.left.map((l, i) => `<label class="pair"><span>${fmt(l)}</span><select data-m="${i}" aria-label="Match for ${esc(l)}" ${lock ? 'disabled' : ''}><option value="">Choose</option>${q.right.map((r) => `<option ${v[i] === r ? 'selected' : ''}>${esc(r)}</option>`).join('')}</select>${key ? `<small style="grid-column:2">${v[i] === key.pairs[i][1] ? 'Right' : 'Right answer: ' + esc(key.pairs[i][1])}</small>` : ''}</label>`).join('')}</div>`;
    else if (T === 'order') b = `<p class="s">Move the steps into the right order.</p><div class="stack tight">${v.map((t, i) => `<div class="ord"><b>${i + 1}</b><span class="grow">${fmt(t)}</span>${lock ? (key ? `<span class="tag ${t === key.items[i] ? 'ok' : 'red'}">${t === key.items[i] ? 'Right place' : 'Should be ' + (key.items.indexOf(t) + 1)}</span>` : '') : `<button type="button" data-up="${i}" aria-label="Move up" ${i ? '' : 'disabled'}>↑</button><button type="button" data-dn="${i}" aria-label="Move down" ${i < v.length - 1 ? '' : 'disabled'}>↓</button>`}</div>`).join('')}</div>`;
    el.innerHTML = `${head ? `<div class="q">${fmt(q.q)}</div>` : ''}${safeImg(q.img) ? `<img src="${esc(safeImg(q.img))}" alt="Picture for this question">` : ''}${b}`;
    if (lock) return;
    $$('.opt', el).forEach((x) => (x.onclick = () => { const i = +x.dataset.i; v = T === 'tf' ? !i : T === 'scale' ? i + 1 : T === 'multi' ? ((v || []).includes(i) ? v.filter((z) => z !== i) : [...(v || []), i].sort((a, b) => a - b)) : i; draw(); change(v, true); $(`.opt[data-i="${i}"]`, el)?.focus(); }));
    const inp = $('input,textarea', el); if (inp) { inp.oninput = () => { v = inp.value; change(v, false); }; inp.onchange = () => change(v, true); }
    $$('[data-m]', el).forEach((s) => (s.onchange = () => { v[+s.dataset.m] = s.value; change([...v], true); }));
    const mv = (i, d) => { [v[i], v[i + d]] = [v[i + d], v[i]]; draw(); change([...v], true); };
    $$('[data-up]', el).forEach((x) => (x.onclick = () => mv(+x.dataset.up, -1))); $$('[data-dn]', el).forEach((x) => (x.onclick = () => mv(+x.dataset.dn, 1)));
  };
  draw(); return { get: () => v };
}
export function feedback(q, mine, key) { // the box after an answer
  const p = mine?.p, full = q.marks; const c = p == null ? 'mid' : p >= full - 1e-6 ? 'ok' : ''; const ans = keyText(q, key);
  return `<div class="why ${c}"><b>${p == null ? (mine ? 'Your teacher will mark this' : 'Not answered') : p >= full - 1e-6 ? 'Right' : p > 0 ? 'Partly right' : 'Not right'}</b>${p != null ? ` <span class="s">${n1(p)} of ${n1(full)}</span>` : ''}${c !== 'ok' && ans && !['match', 'order'].includes(q.type) ? `<p>Answer: <b>${fmt(ans)}</b></p>` : ''}${key.why ? `<p>${q.type === 'open' ? '<b>A good answer:</b> ' : ''}${fmt(key.why)}</p>` : ''}${mine?.note ? `<p><b>Teacher's note:</b> ${fmt(mine.note)}</p>` : ''}</div>`;
}
