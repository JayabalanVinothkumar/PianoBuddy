// YouTube link parsing and the official embedded player (IFrame API).
export function videoId(text) {
  const s = String(text || '').trim();
  if (/^[\w-]{11}$/.test(s)) return s;
  let u;
  try { u = new URL(/^https?:\/\//i.test(s) ? s : 'https://' + s); } catch { return null; }
  const host = u.hostname.replace(/^(www|m|music)\./, '');
  let id = null;
  if (host === 'youtu.be') id = u.pathname.split('/')[1];
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    if (u.pathname === '/watch') id = u.searchParams.get('v');
    else { const m = /^\/(?:shorts|embed|live|v)\/([\w-]{11})/.exec(u.pathname); id = m && m[1]; }
  }
  return id && /^[\w-]{11}$/.test(id) ? id : null;
}

let apiPromise = null;
function loadApi() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  apiPromise ??= new Promise((resolve, reject) => {
    const timer = setTimeout(() => { apiPromise = null; reject(new Error('YouTube did not load. Check your internet connection.')); }, 12000);
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { clearTimeout(timer); prev?.(); resolve(window.YT); };
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.onerror = () => { clearTimeout(timer); apiPromise = null; reject(new Error('YouTube did not load. Check your internet connection.')); };
    document.head.appendChild(s);
  });
  return apiPromise;
}

const ERRORS = { 2: 'This link does not work.', 5: 'The player had a problem. Try again.', 100: 'This video is not available.', 101: 'The video owner does not allow it to play inside other apps.', 150: 'The video owner does not allow it to play inside other apps.' };

// Returns { player, state, ... } once the player is ready.
export async function createPlayer(host, id, { onState, onError } = {}) {
  const YT = await loadApi();
  return new Promise((resolve, reject) => {
    const slot = document.createElement('div');
    host.replaceChildren(slot);
    const player = new YT.Player(slot, {
      videoId: id, width: '100%', height: '100%',
      playerVars: { playsinline: 1, rel: 0, modestbranding: 1 },
      events: {
        onReady: () => resolve(player),
        onStateChange: (e) => onState?.(e.data),
        onError: (e) => { const msg = ERRORS[e.data] || 'The video could not be played.'; onError?.(msg); reject(new Error(msg)); },
      },
    });
  });
}
export const PLAYING = 1;
export const clock = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
export function parseClock(text) {
  const m = /^\s*(?:(\d+):)?(\d{1,2})(?::(\d{2}))?\s*$/.exec(String(text));
  if (!m) return null;
  if (m[3] !== undefined) return (+m[1] || 0) * 3600 + +m[2] * 60 + +m[3];
  return m[1] !== undefined ? +m[1] * 60 + +m[2] : +m[2];
}
