import { $, $$, esc, fmt, store, toast, confirmBox, KINDS, CONF, when, clock, plural, n1, pct, safeUrl, bar } from './util.js';
import { api, now } from './api.js';
import { shell, go, token, onLeave, fail } from './main.js';
import { mountQ, feedback, blank } from './qview.js';
import { player } from './player.js';
const S = (fn, a = {}) => api('mt_s_' + fn, { p_token: token(), ...a });
export async function view(k, id, alive) {
  if (k === 'act') return act(id, alive); if (k === 'rev') return review(await S('review', { p_try: id }), alive); if (k === 'board') return board(id, alive); if (k === 'live') return live(id, alive); return home(alive);
}
const st = (a) => { const t = now(), open = a.tries.find((x) => !x.submitted_at), done = a.tries.filter((x) => x.submitted_at), lim = a.settings.attempts ?? 1; const soon = a.opens_at && +new Date(a.opens_at) > t, shut = a.closes_at && +new Date(a.closes_at) < t; const isDone = done.length > 0 || a.posted; return { open, done, soon, shut, isDone, again: !soon && !shut && (a.kind === 'cards' || a.kind === 'board' || lim === 0 || done.length < lim) }; };
async function home(alive) {
  const d = await S('home'); if (!alive()) return;
  const item = (a) => { const x = st(a), best = x.done.filter((t) => t.score != null && t.max > 0).sort((p, q) => q.score / q.max - p.score / p.max)[0], last = x.done.at(-1); const min = a.settings.minutes;
    const label = x.open ? 'Continue' : x.isDone ? (a.kind === 'board' ? 'Open board' : 'Do it again') : a.kind === 'board' ? 'Add your idea' : 'Start';
    return `<div class="item"><div class="stack tight"><h3>${esc(a.title)}</h3><div class="row"><span class="s">${[KINDS[a.kind].name, a.topic && esc(a.topic), a.nq && plural(a.settings.pick || a.nq, 'question'), min && `${min} minutes`].filter(Boolean).join(', ')}</span></div>
      <div class="row">${x.soon ? `<span class="tag">Opens ${when(a.opens_at)}</span>` : ''}${a.closes_at && !x.soon ? `<span class="tag ${!x.shut && !x.isDone ? 'hi' : ''}">${x.shut ? 'Closed' : 'Open till'} ${when(a.closes_at)}</span>` : ''}${best ? `<span class="tag ok">Best ${n1(best.score)} of ${n1(best.max)}</span>` : last && a.nq ? '<span class="tag ok">Submitted</span>' : x.isDone ? '<span class="tag ok">Done</span>' : ''}${last?.pending ? '<span class="tag">Written answer being marked</span>' : ''}</div></div>
      <div class="row">${last && a.nq ? `<a class="btn" href="#s-rev-${last.id}">See answers</a>` : ''}${!x.soon && (x.open || x.again || a.kind === 'board') ? `<a class="btn ${x.isDone ? '' : 'main'}" href="#s-${a.kind === 'board' ? 'board' : 'act'}-${a.id}">${label}</a>` : ''}</div></div>`; };
  const secs = d.subjects.map((c) => { const todo = c.acts.filter((a) => { const x = st(a); return !x.soon && !x.shut && (!x.isDone || x.open); }).sort((a, b) => (a.closes_at || '9').localeCompare(b.closes_at || '9')), rest = c.acts.filter((a) => !todo.includes(a)); const n = c.acts.filter((a) => st(a).isDone).length;
    return `<section class="stack"><div class="row between"><div><h2>${esc(c.name)}</h2><span class="s">${esc(c.code)}</span></div><div style="width:min(100%,220px)"><span class="s">${n} of ${plural(c.acts.length, 'activity', 'activities')} done</span>${bar(pct(n, c.acts.length))}</div></div>
      ${c.live ? `<a class="btn hi big" href="#s-live-${c.live.id}">Join the live class now: ${esc(c.live.title)}</a>` : ''}
      ${todo.length ? `<div class="list">${todo.map(item).join('')}</div>` : `<p class="box">${c.acts.length ? 'Nothing waiting for you here.' : 'Your teacher has not added anything yet.'}</p>`}
      ${rest.length ? `<details><summary class="btn link">Done and closed (${rest.length})</summary><div class="list">${rest.map(item).join('')}</div></details>` : ''}</section>`; }).join('');
  shell(`<h1>Hello, ${esc(d.student.name.split(' ')[0])}</h1>${secs || '<p>You are not in any class yet.</p>'}<p><a href="#join-">Join another class</a></p>`, { who: d.student.usn });
  const t = setInterval(async () => { if (document.hidden) return; try { const n = await S('home'); if (alive() && JSON.stringify(n.subjects.map((c) => [c.live, c.acts.length])) !== JSON.stringify(d.subjects.map((c) => [c.live, c.acts.length]))) home(alive); } catch {} }, 15000); onLeave(() => clearInterval(t));
}

/* ------------------------------------------------ doing an activity */
async function act(id, alive) {
  const d = await S('open', { p_act: id }); if (!alive()) return; const { act: a, try: T } = d, qs = d.questions, inst = a.settings.feedback === 'instant', ans = new Map(qs.filter((q) => q.mine).map((q) => [q.id, q.mine]));
  if (a.kind === 'cards') return cards(a, T, alive);
  let i = Math.max(0, qs.findIndex((q) => !ans.has(q.id))), busy = 0, unsaved = new Map(), P = null;
  shell(`<div class="row between"><h1>${esc(a.title)}</h1>${T.deadline ? '<b class="tag hi" id="clk" style="font-size:20px"></b>' : ''}</div>${a.intro ? `<p>${fmt(a.intro)}</p>` : ''}<div id="media"></div><div id="qs" class="stack"></div>`, { thin: a.kind !== 'sim' });
  // questions left the screen: counted and shown to the teacher, never punished
  if (a.kind === 'test' && a.settings.away !== false) { const v = () => document.hidden && S('state', { p_try: T.id, p_state: {}, p_away: 1 }).catch(() => {}); document.addEventListener('visibilitychange', v); onLeave(() => document.removeEventListener('visibilitychange', v)); }
  let over = false; if (T.deadline) { const tick = async () => { const s = (+new Date(T.deadline) - now()) / 1000, c = $('#clk'); if (c) { c.textContent = clock(s); c.className = 'tag ' + (s < 60 ? 'red' : 'hi'); } if (s <= 0 && !over) { over = true; toast('Time is up. Submitting your answers.'); await flush().catch(() => {}); finish(true); } }; const t = setInterval(tick, 500); tick(); onLeave(() => clearInterval(t)); }
  const send = async (q, v, c) => { const r = await S('answer', { p_try: T.id, p_qid: q.id, p_a: v, p_c: c ?? null }); if (r.key) { q.key = r.key; ans.set(q.id, r.mine); } else ans.set(q.id, { a: v, c }); };
  let chain = Promise.resolve(); const flush = () => (chain = chain.catch(() => {}).then(async () => { for (const [q, x] of [...unsaved]) { unsaved.delete(q); if (blank(q, x.v)) continue; try { await send(q, x.v, x.c); } catch (e) { if (!unsaved.has(q)) unsaved.set(q, x); throw e; } } })); // one at a time, so a later change can never be overwritten by an earlier one
  onLeave(() => flush().catch(() => {}));
  async function finish(force) {
    if (busy) return; try { await flush(); } catch (e) { if (!force) return fail(e); }
    const left = qs.filter((q) => !ans.has(q.id)).length; if (!force && !inst && !(await confirmBox('Submit now?', left ? `${plural(left, 'question')} not answered yet. You cannot change answers after this.` : 'You have answered everything. You cannot change answers after this.', 'Submit'))) return;
    busy = 1; try { await S('submit', { p_try: T.id }); go('s-rev-' + T.id); } catch (e) { busy = 0; fail(e); } }

  if (a.kind === 'sim') { const u = safeUrl(a.body.url); $('#media').innerHTML = `<iframe class="sim" src="${esc(u)}" title="Simulation" allow="fullscreen"></iframe><p class="s">If it does not load, <a href="${esc(u)}" target="_blank" rel="noopener">open the simulation in a new tab</a>.</p>`; }
  if (a.kind === 'video') return video();
  // one question at a time
  const box = $('#qs'); const draw = () => {
    const q = qs[i], mine = ans.get(q.id), done = inst && mine; let v = unsaved.get(q)?.v ?? mine?.a ?? null, c = unsaved.get(q)?.c ?? mine?.c ?? null;
    box.innerHTML = `<div class="dots" role="group" aria-label="Questions">${qs.map((x, k) => `<button data-k="${k}" class="${k === i ? 'cur' : ans.has(x.id) || unsaved.has(x) ? 'done' : ''}" aria-label="Question ${k + 1}">${k + 1}</button>`).join('')}</div><div class="s">Question ${i + 1} of ${qs.length}, ${plural(q.marks, 'mark')}</div><div id="one" class="stack"></div>
      ${a.settings.conf && !done ? `<div class="stack tight"><b>How sure are you?</b><div class="seg">${CONF.map(([n, t]) => `<button type="button" data-c="${n}" aria-pressed="${c === n}">${t}</button>`).join('')}</div></div>` : ''}<div id="fb"></div>
      <div class="row between"><button class="btn" id="pv" ${i ? '' : 'disabled'}>Back</button><div class="row">${inst && !done ? '<button class="btn main" id="ck">Check my answer</button>' : i < qs.length - 1 ? '<button class="btn main" id="nx">Next</button>' : ''}${i === qs.length - 1 || qs.every((x) => ans.has(x.id)) ? `<button class="btn ${i === qs.length - 1 && !(inst && !done) ? 'main' : ''}" id="sb">${inst ? 'Finish' : 'Submit'}</button>` : ''}</div></div>`;
    const put = () => { if (!inst) unsaved.set(q, { v, c }); };
    const m = mountQ($('#one'), q, { value: v, key: done ? q.key : null, change: (x, final) => { v = x; put(); if (!inst && final) flush().catch(fail); } });
    if (done) $('#fb').innerHTML = feedback(q, ans.get(q.id), q.key);
    $$('[data-c]', box).forEach((b) => (b.onclick = () => { c = +b.dataset.c; $$('[data-c]', box).forEach((x) => x.setAttribute('aria-pressed', x === b)); if (v != null) { put(); if (!inst) flush().catch(fail); } }));
    const move = async (k) => { if (!inst && q.type === 'order' && v == null) { v = m.get(); put(); } i = k; draw(); flush().catch(fail); };
    $$('[data-k]', box).forEach((b) => (b.onclick = () => move(+b.dataset.k))); $('#pv').onclick = () => move(i - 1); $('#nx') && ($('#nx').onclick = () => move(i + 1));
    $('#ck') && ($('#ck').onclick = async (e) => { v = m.get(); if (blank(q, v)) return toast('Answer first', 1); if (a.settings.conf && !c) return toast('Say how sure you are', 1); e.target.disabled = true; try { await send(q, v, c); draw(); $('#fb').scrollIntoView({ block: 'nearest' }); } catch (er) { e.target.disabled = false; fail(er); } });
    $('#sb') && ($('#sb').onclick = () => { if (!inst && q.type === 'order' && !ans.has(q.id)) { v = m.get(); put(); } finish(false); });
  }; if (qs.length) draw(); else box.innerHTML = '<p>This has no questions yet.</p>';

  async function video() {
    const med = $('#media'), box = $('#qs'); let max = T.state.max || 0, cur = null, ended = !!T.state.end, saved = 0;
    med.innerHTML = '<div id="pl"></div><div class="tl" id="tl"></div>'; try { P = await player($('#pl'), a.body.url); } catch (e) { med.innerHTML = `<p class="box red">${esc(e.message)}</p>`; return; } if (!alive()) return P.destroy(); onLeave(() => P.destroy());
    if (T.state.pos > 2) P.seek(T.state.pos);
    const line = () => { const D = P.dur() || 1; $('#tl').innerHTML = `<i style="width:${Math.min(100, (P.time() / D) * 100)}%"></i>${qs.map((q) => `<b class="${ans.has(q.id) ? 'd' : ''}" style="left:${Math.min(100, (q.at / D) * 100)}%"></b>`).join('')}`; };
    const idle = () => { const n = qs.filter((q) => !ans.has(q.id)).length; box.innerHTML = `<p>${n ? `${plural(n, 'question')} still to come. The video stops by itself.` : ended || !qs.length || P.time() > P.dur() - 2 ? 'You have reached the end.' : 'All questions answered. Watch to the end.'}</p>${!n ? '<button class="btn main" id="fin">Finish</button>' : ''}`; $('#fin') && ($('#fin').onclick = () => finish(true)); };
    const ask = (q) => { cur = q; P.pause(); box.innerHTML = '<div id="one" class="stack box"></div><div id="fb"></div><div class="row end"><button class="btn main" id="ck">Check my answer</button></div>'; const m = mountQ($('#one'), q, {}); box.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      $('#ck').onclick = async (e) => { const v = m.get(); if (blank(q, v)) return toast('Answer first', 1); e.target.disabled = true; try { await send(q, v); mountQ($('#one'), q, { value: v, key: q.key, locked: true }); $('#fb').innerHTML = feedback(q, ans.get(q.id), q.key); const b = $('#ck'); b.disabled = false; b.textContent = 'Continue the video'; b.onclick = () => { cur = null; idle(); P.play(); }; line(); } catch (er) { e.target.disabled = false; fail(er); } }; };
    const t = setInterval(() => { const x = P.time(); if (cur) { if (P.playing()) P.pause(); return; } if (a.settings.noskip !== false && x > max + 2.5) { P.seek(max); toast('Watch this part first'); return; } if (x > max) max = x;
      const q = qs.find((z) => !ans.has(z.id) && x >= z.at); if (q) { ask(q); } if (!ended && P.dur() && x >= P.dur() - 1) { ended = true; S('state', { p_try: T.id, p_state: { max, pos: 0, end: true } }).catch(() => {}); if (!cur) idle(); } line(); if (Date.now() - saved > 10000 && P.playing()) { saved = Date.now(); S('state', { p_try: T.id, p_state: { pos: Math.floor(x), max: Math.floor(max) } }).catch(() => {}); } }, 250); onLeave(() => clearInterval(t)); idle(); line();
  }
}
function cards(a, T, alive) {
  let deck = (a.body.cards || []).map((c, i) => i), known = 0, flip = false; const all = deck.length;
  const draw = () => { if (!alive()) return; const c = a.body.cards[deck[0]];
    shell(`<div class="row between"><h1>${esc(a.title)}</h1><span class="tag">${known} of ${all} known</span></div>${bar(pct(known, all))}${c ? `<button class="card3 ${flip ? 'b' : ''}" id="fl"><span>${fmt(c[flip ? 1 : 0])}<br><small style="color:inherit">${flip ? '' : 'Say it, then tap to check'}</small></span></button>${flip ? '<div class="two"><button class="btn big" id="no">Again later</button><button class="btn main big" id="yes">I knew it</button></div>' : ''}` : `<div class="box stack"><h2>All ${all} known</h2><p>Come back tomorrow and do it once more. Recall after a gap is what makes it stay.</p><a class="btn main" href="#s">Back to my class</a></div>`}`, { thin: true });
    $('#fl') && ($('#fl').onclick = () => { flip = !flip; draw(); }); $('#no') && ($('#no').onclick = () => { deck.push(deck.shift()); flip = false; draw(); }); $('#yes') && ($('#yes').onclick = async () => { deck.shift(); known++; flip = false; if (!deck.length) try { await S('submit', { p_try: T.id }); } catch (e) { fail(e); } draw(); }); }; draw();
}
function review(r, alive) {
  if (!alive()) return; const p = r.max ? pct(r.score, r.max) : 0, lost = r.questions.filter((q) => q.mine?.p != null && q.mine.p < q.marks - 1e-6), sure = lost.filter((q) => q.mine.c === 3);
  shell(`<a href="#s">Back to my class</a><div class="verdict"><h2>${r.open ? `${n1(r.score)} out of ${n1(r.max)}` : 'Submitted'}</h2><p>${esc(r.title)}${r.open ? `, ${p} %` : ''}</p>${r.pending ? '<p>Your written answers are still to be marked, so this can go up.</p>' : ''}${!r.open ? `<p>${r.closes_at ? `Marks and answers appear after ${when(r.closes_at)}.` : 'Your teacher has your answers. Marks appear after the test is closed.'}</p>` : ''}</div>
    ${sure.length ? `<div class="box hi"><b>You were sure of ${plural(sure.length, 'answer')} that ${sure.length === 1 ? 'was' : 'were'} not right.</b><p>Read ${sure.length === 1 ? 'that one' : 'those'} first: ${sure.map((q) => 'question ' + (r.questions.indexOf(q) + 1)).join(', ')}.</p></div>` : ''}
    ${r.open && r.questions.length ? `<form class="stack" id="rf"><label class="f" for="rt">Where did you lose marks, and what will you do about it? <small>Your teacher can read this.</small></label><textarea id="rt" rows="3" maxlength="1500">${esc(r.reflect || '')}</textarea><button class="btn" style="justify-self:start">Save my reflection</button></form>` : ''}
    <div class="stack" style="gap:30px" id="rq"></div>`, { thin: true });
  if (r.open) $('#rf') && ($('#rf').onsubmit = async (e) => { e.preventDefault(); try { await S('reflect', { p_try: r.id, p_text: $('#rt').value }); toast('Saved'); } catch (er) { fail(er); } });
  r.questions.forEach((q, i) => { const d = document.createElement('section'); d.className = 'stack'; d.innerHTML = `<span class="s">Question ${i + 1}</span><div class="stack"></div>${feedback(q, q.mine, q.key)}`; $('#rq').append(d); mountQ(d.children[1], q, { value: q.mine?.a ?? null, key: q.key, locked: true }); });
}
async function board(id, alive) {
  let d = await S('board', { p_act: id }); if (!alive()) return;
  shell(`<a href="#s">Back to my class</a><h1>${esc(d.act.title)}</h1><p>${fmt(d.act.intro)}</p>${d.act.closed ? '<p class="box">This board is closed.</p>' : '<form id="bf" class="stack"><label class="f">Your idea<textarea id="bt" rows="3" maxlength="600"></textarea></label><button class="btn main" style="justify-self:start">Post it</button></form>'}<div class="notes" id="ns"></div>`);
  const draw = () => { $('#ns').innerHTML = d.posts.map((p) => `<div class="note"><p>${fmt(p.text)}</p><div class="row between"><small>${esc(p.name || 'A classmate')}</small>${p.mine ? `<b>${plural(p.votes, 'vote')}</b>` : `<button data-v="${p.id}" aria-pressed="${p.voted}">${p.voted ? 'Voted' : 'Vote'}, ${p.votes}</button>`}</div></div>`).join('') || '<p>No ideas yet. Be the first.</p>'; $$('[data-v]').forEach((b) => (b.onclick = async () => { try { d = await S('vote', { p_post: b.dataset.v }); draw(); } catch (e) { fail(e); } })); }; draw();
  $('#bf') && ($('#bf').onsubmit = async (e) => { e.preventDefault(); try { d = await S('post', { p_act: id, p_text: $('#bt').value }); $('#bt').value = ''; draw(); toast('Posted'); } catch (er) { fail(er); } });
  const t = setInterval(async () => { if (!document.hidden) try { d = await S('board', { p_act: id }); if (alive()) draw(); } catch {} }, 8000); onLeave(() => clearInterval(t));
}
/* ------------------------------------------------ live class on the phone */
async function live(id, alive) {
  let d, last = '', v = null, sending = false; shell('<div id="lv" class="stack"></div>', { thin: true });
  const draw = () => { const key = [d.phase, d.seq, d.round, d.mine != null, d.lost].join(); if (key === last) return; const newQ = !last.startsWith([d.phase, d.seq, d.round].join()); last = key; const s = d.step; if (newQ) v = null; let b;
    if (d.phase === 'end') b = `<div class="verdict"><h2>That is the end of the live class</h2>${d.pts ? `<p>You scored ${d.pts} points${d.rank ? ` and came ${d.rank}${['th', 'st', 'nd', 'rd'][d.rank % 100 > 10 && d.rank % 100 < 14 ? 0 : d.rank % 10] || 'th'}` : ''}.</p>` : ''}</div><a class="btn main" href="#s">Back to my class</a>`;
    else if (!s) b = '<div class="verdict"><h2>You are in</h2><p>Look at the board. Questions appear here when your teacher asks one.</p></div>';
    else if (d.phase === 'talk') b = `<div class="box hi stack"><h2>Talk to your neighbour</h2><p>Find someone who chose a different answer and convince them. You will vote again.</p></div><div class="q">${fmt(s.q)}</div>`;
    else if (d.phase === 'show') b = `<div id="one" class="stack"></div>${d.result.p == null ? '<p class="box">Look at the board for the class’s answers.</p>' : `<div class="why ${d.result.p >= 1 ? 'ok' : ''}"><b>${d.result.p >= 1 ? 'Right' : d.result.p > 0 ? 'Partly right' : 'Not this time'}</b>${d.result.key.why ? `<p>${fmt(d.result.key.why)}</p>` : ''}${d.pts ? `<p>${d.pts} points${d.rank ? `, place ${d.rank}` : ''}</p>` : ''}</div>`}`;
    else b = d.mine != null ? `<div class="box stack"><h2>Answer sent</h2><p>Wait for the class.</p></div><div id="one" class="stack"></div>` : `${s.secs ? '<b class="tag hi" id="lc" style="justify-self:start;font-size:20px"></b>' : ''}${d.round === 2 ? '<span class="tag hi" style="justify-self:start">Second vote</span>' : ''}<div id="one" class="stack"></div><button class="btn main big" id="sd">Send my answer</button>`;
    $('#lv').innerHTML = b + (d.phase !== 'end' ? `<button class="btn ${d.lost ? 'hi' : ''}" id="lost" aria-pressed="${d.lost}">${d.lost ? 'Your teacher can see that someone is lost. Tap when it is clear.' : 'I am lost'}</button><p class="s">This is counted without your name on the board.</p>` : '');
    const one = $('#one'); if (one) { const k = d.result?.key; mountQ(one, s, { value: d.mine ?? v, key: d.phase === 'show' && d.result.p != null ? k : null, locked: d.mine != null || d.phase === 'show', change: (x) => (v = x) }); }
    $('#sd') && ($('#sd').onclick = async (e) => { if (v == null && s.type === 'order') v = s.items; if (blank(s, v)) return toast('Answer first', 1); e.target.disabled = sending = true; try { d = await S('live_ans', { p_live: id, p_seq: d.seq, p_round: d.round, p_a: v }); } catch (er) { fail(er); last = ''; } sending = false; draw(); });
    $('#lost') && ($('#lost').onclick = async () => { d.lost = !d.lost; draw(); try { await S('lost', { p_live: id, p_on: d.lost }); } catch (e) { fail(e); } }); };
  const poll = async () => { if (!sending) try { const n = await S('live', { p_live: id }); if (!alive()) return; if (!sending) { d = n; draw(); } } catch (e) { if (!alive()) return; if (e.message === 'signed_out' || /not found/.test(e.message)) { fail(e); return go('s'); } } if (alive() && d?.phase !== 'end') t = setTimeout(poll, document.hidden ? 8000 : 2000); };
  let t; const c = setInterval(() => { const e = $('#lc'); if (e) { const s = d.step.secs - (now() - +new Date(d.at)) / 1000; e.textContent = clock(s); if (s <= 0) $('#sd').disabled = true; } }, 300); onLeave(() => { clearTimeout(t); clearInterval(c); }); await poll();
}
