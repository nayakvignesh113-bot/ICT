// One door to the data. In the cloud it calls the database functions; in preview it calls the same functions in local.js.
import { CONFIG } from '../config.js';
import { store } from './util.js';
export const DEMO = !CONFIG.supabaseUrl;
let local; const U = CONFIG.supabaseUrl, K = CONFIG.supabaseKey;
let ses = store.get('teacher'); export let skew = 0; // server clock minus this device's clock
export const now = () => Date.now() + skew;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function auth(path, body) {
  const r = await fetch(`${U}/auth/v1/${path}`, { method: 'POST', headers: { apikey: K, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(/invalid/i.test(j.msg || j.error_description || '') ? 'That email and password do not match.' : j.msg || j.error_description || 'Could not sign in.'), { status: r.status }); return j;
}
const keep = (j) => { ses = { at: j.access_token, rt: j.refresh_token, exp: Date.now() + (j.expires_in - 60) * 1000 }; store.set('teacher', ses); };
export async function signIn(email, password) { if (DEMO) { ses = { demo: 1 }; store.set('teacher', ses); return; } keep(await auth('token?grant_type=password', { email, password })); }
export const signOut = () => { ses = null; store.set('teacher', null); };
export const teacherIn = () => !!ses;
let refreshing;
export async function api(fn, args = {}) {
  if (DEMO) { local ||= await import('./local.js'); const r = structuredClone(await local.call(fn, structuredClone(args))); return r; }
  if (navigator.onLine === false) throw Object.assign(new Error('You are offline.'), { offline: true }); const teacher = fn.startsWith('mt_t_'); let last;
  for (let i = 0; i < 4; i++) {
    if (teacher && ses && Date.now() > ses.exp) { try { await (refreshing ||= auth('token?grant_type=refresh_token', { refresh_token: ses.rt }).then(keep).finally(() => (refreshing = null))); } catch (e) { if (e.status) { signOut(); throw new Error('signed_out'); } last = e; await wait(600 * 2 ** i); continue; } }
    let r; try { r = await fetch(`${U}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: K, ...(teacher && ses ? { authorization: 'Bearer ' + ses.at } : K.startsWith('eyJ') ? { authorization: 'Bearer ' + K } : {}), 'content-type': 'application/json' }, body: JSON.stringify(args) }); }
    catch { last = Object.assign(new Error('No internet connection. Your last answer may not be saved yet.'), { offline: true }); await wait(600 * 2 ** i); continue; }
    if (r.status >= 500 || r.status === 429) { last = new Error('The server is busy. Try again in a moment.'); await wait(600 * 2 ** i); continue; }
    const j = await r.json().catch(() => null);
    if (r.status === 401 && teacher) { signOut(); throw new Error('signed_out'); }
    if (!r.ok) throw new Error(j?.message || 'Something went wrong.');
    if (j?.now) skew = new Date(j.now) - Date.now(); return j;
  }
  throw last;
}
export const resetDemo = async () => { local ||= await import('./local.js'); local.reset(); };
