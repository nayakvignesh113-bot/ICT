import { CONFIG } from '../config.js';
import { $, esc, store, toast, dialog, framed } from './util.js';
import { DEMO, api, signIn, signOut, teacherIn, resetDemo } from './api.js';
export const app = $('#app'); let clean = [], seq = 0;
export const onLeave = (f) => clean.push(f);
export const go = (h) => { if (location.hash === '#' + h) route(); else location.hash = h; };
export const token = () => store.get('student');
export function shell(html, { who = '', thin = false, role = 's' } = {}) {
  app.innerHTML = `${demoBar()}<header class="top"><div><a class="brand" href="#${role}">${esc(CONFIG.name)}</a><span>${esc(who)}</span><button data-install hidden>Install app</button><button id="out">Sign out</button></div></header><main class="${thin ? 'thin' : ''}">${html}</main>`;
  wireDemo(); wireInstall(); $('#out').onclick = async () => { if (role === 't') signOut(); else { const t = token(); store.set('student', null); store.set('home', null); api('mt_s_out', { p_token: t }).catch(() => {}); } go('home'); };
}
const demoBar = () => (DEMO ? `<div class="demo"><span>Preview with a made-up class. Nothing leaves this browser.</span><button data-as="t">Be the teacher</button><button data-as="s">Be a student</button><button data-as="x">Start over</button></div>` : '');
function wireDemo() { document.querySelectorAll('[data-as]').forEach((b) => (b.onclick = async () => { const k = b.dataset.as; if (k === 'x') { await resetDemo(); signOut(); toast('Preview reset'); return go('home'); } if (k === 't') { await signIn(); return go('t'); } if (!token()) await demoStudent(); go('s'); })); }
const demoStudent = async () => { const r = await api('mt_s_join', { p_code: 'NTM412', p_usn: 'SAMPLE24', p_name: '', p_pin: '1234' }); store.set('student', r.token); };
/* the installable app */
let prompt = null; const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); prompt = e; wireInstall(); }); addEventListener('appinstalled', () => { prompt = null; wireInstall(); toast('Installed'); });
function wireInstall() { document.querySelectorAll('[data-install]').forEach((b) => { b.hidden = framed || installed(); b.onclick = async () => { if (prompt) { const p = prompt; prompt = null; p.prompt(); return; }
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1), and = /Android/.test(navigator.userAgent); await dialog(`<h2>Install as an app</h2>${ios ? '<ol><li>Open this page in Safari.</li><li>Tap the Share button.</li><li>Tap <b>Add to Home Screen</b>, then <b>Add</b>.</li></ol><p>Sign in once more inside the app.</p>' : and ? '<ol><li>Open this page in Chrome.</li><li>Tap the three dots at the top right.</li><li>Tap <b>Install app</b> or <b>Add to Home screen</b>.</li></ol>' : '<ol><li>Open this page in Chrome or Edge.</li><li>Click the install icon at the right end of the address bar, or open the menu and choose <b>Install</b>.</li></ol>'}<button class="btn main">Close</button>`); }; }); }
if ('serviceWorker' in navigator && !framed && location.protocol === 'https:' || location.search === '?sw') navigator.serviceWorker?.register('sw.js').catch(() => {});

export function fail(e) { if (e?.message === 'signed_out') { store.set('student', null); toast('Please sign in again', 1); return go('home'); } console.error(e); toast(e?.message || 'Something went wrong.', 1); }

function front(code = '') {
  app.innerHTML = `${demoBar()}<div class="front"><div><section><h1>I am teaching. Are they learning?</h1><p>Tests, videos that stop and ask, simulations, live polls and idea boards for one classroom.</p></section>
    <form class="card stack" id="join"><h2>Join your class</h2><label class="f">Class code<input id="j-code" autocapitalize="characters" autocomplete="off" required value="${esc(code || store.get('code', ''))}"></label>
    <label class="f">USN or roll number<input id="j-usn" autocapitalize="characters" autocomplete="username" required value="${esc(store.get('usn', ''))}"></label>
    <label class="f">Your name <small>Only needed the first time</small><input id="j-name" autocomplete="name" maxlength="80"></label>
    <label class="f">PIN, 4 to 6 digits <small>First time? Choose one and remember it.</small><input id="j-pin" type="password" inputmode="numeric" autocomplete="current-password" maxlength="6" required></label>
    <p class="err" id="j-err"></p><button class="btn main big">Enter</button>${DEMO ? '<small>Preview: class code NTM412, any USN, any PIN.</small>' : ''}</form></div>
    <footer><button id="tl">Teacher sign in</button> <button data-install hidden>Install app</button></footer></div>`;
  wireDemo(); wireInstall(); $('#tl').onclick = teacherLogin;
  $('#join').onsubmit = async (e) => { e.preventDefault(); const b = $('#join .btn'); b.disabled = true; $('#j-err').textContent = '';
    try { const r = await api('mt_s_join', { p_code: $('#j-code').value, p_usn: $('#j-usn').value, p_name: $('#j-name').value, p_pin: $('#j-pin').value }); if (r.error) { $('#j-err').textContent = r.error; if (r.need) $('#j-name').focus(); } else { store.set('student', r.token); store.set('usn', $('#j-usn').value); store.set('code', $('#j-code').value); go('s'); } }
    catch (er) { $('#j-err').textContent = er.message; } b.disabled = false; };
}
async function teacherLogin() {
  if (DEMO) { await signIn(); return go('t'); } if (teacherIn()) return go('t');
  await dialog(`<h2>Teacher sign in</h2><label class="f">Email<input id="l-em" type="email" autocomplete="username"></label><label class="f">Password<input id="l-pw" type="password" autocomplete="current-password"></label><p class="err" id="l-err"></p><div class="row end"><button class="btn" value="">Cancel</button><button class="btn main" type="button" id="l-go">Sign in</button></div>`, (d) => {
    const f = async () => { try { await signIn($('#l-em').value.trim(), $('#l-pw').value); await api('mt_t_home'); d.close(); go('t'); } catch (e) { signOut(); $('#l-err').textContent = e.message; } };
    $('#l-go').onclick = f; d.onkeydown = (e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); f(); } }; });
}
export async function route() {
  clean.forEach((f) => { try { f(); } catch {} }); clean = []; const my = ++seq; const h = location.hash.slice(1); $('#dlg').open && $('#dlg').close();
  const alive = () => my === seq; const m = h.match(/^(s|t)(?:-([a-z]+)-(.+))?$/); scrollTo(0, 0);
  try {
    if (h.startsWith('join-')) { if (token()) { store.set('code', h.slice(5)); } return front(h.slice(5)); }
    if (!m) return front();
    if (m[1] === 's') { if (!token()) return front(); return await (await import('./student.js')).view(m[2], m[3], alive); }
    if (!teacherIn()) return front(); return await (await import('./teacher.js')).view(m[2], m[3], alive);
  } catch (e) { if (!alive()) return; fail(e); if (h !== 's' && h !== 't' && e.message !== 'signed_out') go(m?.[1] || 'home'); else if (e.message !== 'signed_out') app.innerHTML = `<main class="thin"><h1>Could not open this page</h1><p>${esc(e.message)}</p><button class="btn main" onclick="location.reload()">Try again</button></main>`; }
}
addEventListener('hashchange', route);
if (!location.hash && teacherIn()) location.hash = 't'; else if (!location.hash && token()) location.hash = 's'; else route();
