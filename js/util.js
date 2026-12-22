export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Question text: **bold**, x^{2}, H_{2}O and line breaks. Everything else is shown as typed.
export const fmt = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\^\{(.+?)\}/g, '<sup>$1</sup>').replace(/_\{(.+?)\}/g, '<sub>$1</sub>').replace(/\n/g, '<br>');
export const uid = () => Math.random().toString(36).slice(2, 10);
export const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
export const n1 = (x) => String(Math.round((+x || 0) * 100) / 100);
export const plural = (n, w, ws) => `${n} ${n === 1 ? w : ws || w + 's'}`;
export const L = (i) => String.fromCharCode(65 + i);
export const when = (t) => (t ? new Date(t).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '');
export const localInput = (t) => { if (!t) return ''; const d = new Date(t); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16); };
export const clock = (s) => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s % 60).padStart(2, '0'); };
export const safeImg = (u) => (/^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(u || '') || /^https:\/\//.test(u || '') || /^[\w-]+\.(jpg|png)$/.test(u || '') ? u : '');
export const safeUrl = (u) => (/^https?:\/\//.test(u || '') || /^[\w-]+(\/[\w.-]+)*\.(html|mp4|webm)$/.test(u || '') ? u : '');
export const store = { get(k, d = null) { try { return JSON.parse(localStorage.getItem('mt.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { v == null ? localStorage.removeItem('mt.' + k) : localStorage.setItem('mt.' + k, JSON.stringify(v)); } catch {} } };
export const MOMENTS = { before: 'Before class', during: 'During class', end: 'End of class', after: 'After class', exam: 'Before an exam' };
export const KINDS = {
  video: { name: 'Video with questions', does: 'The video stops and asks. No skipping ahead.', at: ['before', 'after'] },
  poe: { name: 'Predict, observe, explain', does: 'Commit to a prediction, see what happens, explain the gap.', at: ['before', 'during'] },
  team: { name: 'Team task', does: 'Small teams study a topic and hand in one answer.', at: ['before', 'after'], room: 1 },
  label: { name: 'Label the diagram', does: 'Name the numbered parts of a picture.', at: ['during', 'exam'] },
  sort: { name: 'Sort into groups', does: 'Put each item under the right heading.', at: ['during', 'exam'] },
  mistake: { name: 'Find the mistake', does: 'Spot the wrong step in a worked solution.', at: ['during', 'exam'] },
  side: { name: 'Take a side', does: 'Choose a position, defend it, change your mind if convinced.', at: ['during'], room: 1 },
  sim: { name: 'Simulation with questions', does: 'A virtual lab or PhET page beside guiding questions.', at: ['during', 'after'] },
  board: { name: 'Idea board', does: 'Short notes from everyone, with votes.', at: ['during'], room: 1 },
  exit: { name: 'Exit ticket', does: 'What I learnt, what is unclear, how sure I am.', at: ['end'] },
  test: { name: 'Test or quiz', does: 'Marked by the site. Open for a set time or any time.', at: ['after', 'exam'] },
  case: { name: 'Case with decisions', does: 'Every choice leads somewhere, as it does at work.', at: ['after'] },
  peer: { name: 'Peer review', does: 'Students mark each other’s work with your rubric.', at: ['after'], room: 1 },
  write: { name: 'Students write the questions', does: 'They write, you approve, classmates answer.', at: ['exam'], room: 1 },
  cards: { name: 'Flashcards', does: 'Quick recall. Works without internet once opened.', at: ['before', 'exam'] },
};
export const RUN = ['test', 'video', 'sim', 'exit', 'label', 'sort', 'mistake', 'case', 'poe']; // kinds made of questions
export const QT = { mcq: 'One right answer', multi: 'Several right answers', tf: 'True or false', num: 'Number', text: 'Word or phrase', match: 'Match the pairs', order: 'Put in order', label: 'Label a picture', sort: 'Sort into groups', mistake: 'Find the wrong step', open: 'Written answer (you mark)' };
export const QX = { say: 'Written answer (no marks)', scale: 'Rate from 1 to 5 (no marks)', step: 'Decision' };
export const BLOOM = ['', 'Remember', 'Understand', 'Apply', 'Analyse', 'Evaluate', 'Create'];
export const CONF = [[3, 'Sure'], [2, 'Think so'], [1, 'Guessing']];

let tt; export function toast(m, bad) { let e = $('#toast'); e.textContent = m; e.className = bad ? 'bad on' : 'on'; clearTimeout(tt); tt = setTimeout(() => (e.className = ''), bad ? 6000 : 2600); }
// dialog(html) resolves with the value of the button pressed, or null
export function dialog(html, wire) { return new Promise((res) => { const d = $('#dlg'); d.innerHTML = `<form method="dialog">${html}</form>`; d.onclose = () => { res(d.returnValue || null); }; d.returnValue = ''; d.showModal(); wire?.(d); }); }
export const confirmBox = async (t, b, yes = 'Yes', cls = '') => (await dialog(`<h2>${esc(t)}</h2><p>${esc(b)}</p><div class="row end"><button class="btn" value="">Cancel</button><button class="btn main ${cls}" value="y">${esc(yes)}</button></div>`)) === 'y';
export const framed = (() => { try { return self !== top; } catch { return true; } })();
export function exportCSV(name, rows) {
  const text = rows.map((r) => r.map((c) => { c = String(c ?? ''); if (/^[=+\-@\t]/.test(c) && isNaN(c)) c = "'" + c; return /[",\n]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c; }).join(',')).join('\r\n');
  if (framed) return dialog(`<h2>${esc(name)}</h2><p>Copy this and paste it into Excel.</p><textarea rows="9" readonly>${esc(text.replace(/,/g, '\t'))}</textarea><div class="row end"><button class="btn main" type="button" id="cp">Copy</button><button class="btn" value="">Close</button></div>`, (d) => ($('#cp', d).onclick = () => navigator.clipboard.writeText(rows.map((r) => r.join('\t')).join('\n')).then(() => toast('Copied'), () => { $('textarea', d).select(); toast('Press and hold to copy', 1); })));
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + text], { type: 'text/csv' })); a.download = name + '.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
export async function shrink(file, w = 900) { const b = await createImageBitmap(file); const k = Math.min(1, w / Math.max(b.width, b.height)); const c = document.createElement('canvas'); c.width = b.width * k; c.height = b.height * k; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(b, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', 0.72); }
export const bar = (p, cls = '') => `<span class="bar ${cls}"><i style="width:${Math.max(0, Math.min(100, p))}%"></i></span>`;
