// A small wrapper so YouTube and ordinary video files behave the same.
import { safeUrl } from './util.js';
export const ytId = (u) => String(u || '').match(/(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/))([\w-]{11})/)?.[1];
let ready; const yt = () => (ready ||= new Promise((ok, no) => { window.onYouTubeIframeAPIReady = () => ok(window.YT); const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; s.onerror = () => { ready = null; no(new Error('YouTube could not be reached from here.')); }; document.head.append(s); setTimeout(() => no(new Error('YouTube is taking too long to load.')), 15000); }));
export async function player(el, url) {
  const id = ytId(url);
  if (id) { const YT = await yt(); el.className = 'yt'; el.innerHTML = '<div></div>'; let p; await new Promise((ok, no) => { p = new YT.Player(el.firstChild, { videoId: id, host: 'https://www.youtube-nocookie.com', playerVars: { rel: 0, playsinline: 1, modestbranding: 1, disablekb: 1 }, events: { onReady: ok, onError: () => no(new Error('This YouTube video cannot be played here. Check that it is Unlisted or Public and allows embedding.')) } }); });
    return { play: () => p.playVideo(), pause: () => p.pauseVideo(), time: () => p.getCurrentTime() || 0, dur: () => p.getDuration() || 0, seek: (s) => p.seekTo(s, true), playing: () => p.getPlayerState() === 1, destroy: () => { try { p.destroy(); } catch {} } }; }
  const u = safeUrl(url); if (!u) throw new Error('This video link does not work.');
  const v = document.createElement('video'); v.controls = true; v.playsInline = true; v.preload = 'metadata'; v.src = u; v.setAttribute('controlslist', 'nodownload noplaybackrate'); el.replaceChildren(v);
  await new Promise((ok, no) => { v.onloadedmetadata = ok; v.onerror = () => no(new Error('This video could not be loaded. Use a YouTube link, or a direct link that ends in .mp4.')); setTimeout(ok, 12000); });
  return { play: () => v.play().catch(() => {}), pause: () => v.pause(), time: () => v.currentTime, dur: () => (isFinite(v.duration) ? v.duration : 0), seek: (s) => (v.currentTime = s), playing: () => !v.paused && !v.ended, destroy: () => { v.pause(); v.removeAttribute('src'); } };
}
