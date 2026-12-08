// Saved on this iPad only: two players, their settings, progress, and your own songs.
const KEY = 'pianobuddy.v1';
export const today = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const player = (name, emoji, level) => ({ name, emoji, level, days: {}, stars: {}, lessons: {}, weak: {}, pos: {}, favs: [] });
const fresh = () => ({
  current: 0,
  players: [player('Me', '🧑', 'easy'), player('Child', '🧒', 'medium')],
  songs: [],                                   // {id, text}
  settings: { sensitivity: 1, anyOctave: false, metronome: true, goal: 10 },
  last: 'jingle',
});

let data = fresh();
try {
  const raw = JSON.parse(localStorage.getItem(KEY));
  if (raw?.players?.length === 2) data = { ...fresh(), ...raw, settings: { ...fresh().settings, ...raw.settings } };
} catch { /* first run or storage unavailable */ }

export const state = data;
export function save() { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* storage full or blocked */ } }
export const me = () => data.players[data.current];

export function addPractice(seconds) {
  const p = me(), d = today();
  p.days[d] = (p.days[d] || 0) + seconds;
  save();
}
export function streak(p = me()) {
  let n = 0;
  const d = new Date();
  if (!p.days[today(d)]) d.setDate(d.getDate() - 1);
  while (p.days[today(d)] >= 30) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
