// Song model, typed-notation parser, chords, and the Easy / Medium / Hard arranger.
// Times and durations are in quarter-note beats. MIDI 60 = middle C.

export const LOW = 36, HIGH = 96;            // PSR-E383: 61 keys, C2..C7
const STEP = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const FLAT_MAJORS = [5, 10, 3, 8, 1];        // F Bb Eb Ab Db
const EPS = 1e-6;

export const pc = (m) => ((m % 12) + 12) % 12;
export const usesFlats = (key) => FLAT_MAJORS.includes(key.minor ? pc(key.tonic + 3) : key.tonic);
export const noteName = (m, flats = false) => (flats ? FLAT : SHARP)[pc(m)];
export const fullName = (m, flats = false) => noteName(m, flats) + (Math.floor(m / 12) - 1);
// Carnatic note names, shown instead of C D E when a song is written in swaras.
let swaraSa = null;
export const setSwara = (tonic) => { swaraSa = tonic; };
const SWARA = ['Sa', 'Ri1', 'Ri2', 'Ga2', 'Ga3', 'Ma1', 'Ma2', 'Pa', 'Da1', 'Da2', 'Ni2', 'Ni3'];
export const labelName = (m, flats = false) => (swaraSa === null ? noteName(m, flats) : SWARA[pc(m - swaraSa)]);
const VARIANT = { R: [, 1, 2, 3], G: [, 2, 3, 4], M: [, 5, 6], D: [, 8, 9, 10], N: [, 9, 10, 11] };
const RAGAS = {
  shankarabharanam: { R: 2, G: 4, M: 5, D: 9, N: 11 }, mayamalavagowla: { R: 1, G: 4, M: 5, D: 8, N: 11 },
  kalyani: { R: 2, G: 4, M: 6, D: 9, N: 11 }, kharaharapriya: { R: 2, G: 3, M: 5, D: 9, N: 10 },
  harikambhoji: { R: 2, G: 4, M: 5, D: 9, N: 10 }, bhairavi: { R: 2, G: 3, M: 5, D: 8, N: 10 },
  todi: { R: 1, G: 3, M: 5, D: 8, N: 10 }, mohanam: { R: 2, G: 4, M: 5, D: 9, N: 11 },
};
export const keyName = (k) => noteName(k.tonic, usesFlats(k)) + (k.minor ? ' minor' : ' major');
export const barLength = (time) => (time[0] * 4) / time[1];

export function parseKey(s) {
  const m = /^\s*([A-Ga-g])([#b]?)\s*(m|min|minor)?/.exec(s || 'C');
  if (!m) return { tonic: 0, minor: false };
  const t = STEP[m[1].toUpperCase()] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
  return { tonic: pc(t), minor: !!m[3] };
}

export function parseChord(name) {
  const m = /^([A-G])([#b]?)(m(?!aj)|dim)?(7)?/.exec(name);
  if (!m) return null;
  const root = pc(STEP[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0));
  const tones = m[3] === 'dim' ? [0, 3, 6] : m[3] === 'm' ? [0, 3, 7] : [0, 4, 7];
  if (m[4]) tones.push(10);
  return { root, tones, quality: m[3] || '', seventh: !!m[4] };
}
export const chordName = (c, flats) => noteName(c.root, flats) + c.quality + (c.seventh ? '7' : '');

// ---------- typed notation ----------
// Headers "title: x", "key: C", "time: 4/4", "tempo: 120", "pickup: 1".
// Music lines: "| [C] G4 E D C | G:3 G:.5 G:.5 |"   ([chord], note[octave][:beats], r = rest)
// Lyric lines start with "L:" and fill the notes written since the previous L: line.
export function parseSong(text) {
  const song = { swara: false, raga: 'shankarabharanam', sa: 0, title: 'My song', key: parseKey('C'), time: [4, 4], tempo: 100, notes: [], chords: [], sections: [], pickup: 0, errors: [] };
  let t = 0, prev = 67, pending = [];
  const lines = String(text).split(/\r?\n/);
  lines.forEach((raw, li) => {
    const line = raw.trim();
    if (!line || line.startsWith('//')) return;
    let m;
    if ((m = /^(title|key|time|tempo|pickup|source|notation|sa|raga)\s*:\s*(.+)$/i.exec(line))) {
      const k = m[1].toLowerCase(), v = m[2].trim();
      if (k === 'title') song.title = v;
      else if (k === 'source') song.source = v.slice(0, 160);
      else if (k === 'key') song.key = parseKey(v);
      else if (k === 'notation') song.swara = /swar|carnatic|sargam|sa ?ri/i.test(v);
      else if (k === 'sa') { song.swara = true; song.sa = parseKey(v).tonic; song.key = { tonic: song.sa, minor: false }; }
      else if (k === 'raga') {
        song.swara = true;
        const name = v.toLowerCase().replace(/[^a-z]/g, '');
        if (RAGAS[name]) song.raga = name; else song.errors.push(`Line ${li + 1}: raga "${v}" is not known here. Add numbers instead, like R2 G3 M1.`);
      }
      else if (k === 'tempo') song.tempo = Math.min(240, Math.max(30, parseInt(v, 10) || 100));
      else if (k === 'pickup') song.pickup = Math.max(0, parseFloat(v) || 0);
      else {
        const p = v.split('/').map(Number);
        if (p[0] > 0 && [2, 4, 8].includes(p[1])) song.time = p;
        else song.errors.push(`Line ${li + 1}: time "${v}" not understood`);
      }
      return;
    }
    if ((m = /^#\s*(.+)$/.exec(line))) { song.sections.push({ start: t, name: m[1] }); return; }
    if ((m = /^L:\s*(.*)$/.exec(line))) {
      const words = m[1].split(/\s+/).filter(Boolean);
      pending.forEach((n, i) => { if (words[i] && words[i] !== '_') n.lyric = words[i]; });
      pending = [];
      return;
    }
    const tokens = line.replace(/\[/g, ' [').replace(/\]/g, '] ').replace(/\|/g, ' ').split(/\s+/).filter(Boolean);
    for (const tok of tokens) {
      if ((m = /^\[(.+)\]$/.exec(tok)) || (m = /^(.+):$/.exec(tok))) {
        if (parseChord(m[1])) song.chords.push({ start: t, name: m[1] });
        else song.errors.push(`Line ${li + 1}: unknown chord "${m[1]}"`);
        continue;
      }
      if (song.swara) {
        if (tok === ',') {                      // hold the last note one more beat
          const last = song.notes[song.notes.length - 1];
          if (last && Math.abs(last.start + last.dur - t) < EPS) last.dur += 1;
          t += 1; continue;
        }
        const sw = /^(\.?)([SRGMPDN])([123]?)(['\u2019]?)(?::(\d*\.?\d+))?$/.exec(tok) || /^(-)()()()(?::(\d*\.?\d+))?$/.exec(tok);
        if (!sw) { song.errors.push(`Line ${li + 1}: "${tok}" is not a swara (use S R G M P D N, - for a rest)`); continue; }
        const sd = sw[5] ? parseFloat(sw[5]) : 1;
        if (!(sd > 0 && sd <= 8)) { song.errors.push(`Line ${li + 1}: length in "${tok}" must be 0.25 to 8`); continue; }
        if (sw[1] === '-') { t += sd; continue; }
        const L = sw[2];
        let semi;
        if (L === 'S') semi = 0; else if (L === 'P') semi = 7;
        else if (sw[3]) semi = VARIANT[L][+sw[3]];
        else semi = RAGAS[song.raga][L];
        if (semi === undefined) { song.errors.push(`Line ${li + 1}: "${tok}" does not exist (M has only 1 and 2)`); continue; }
        if (L === 'S' || L === 'P') { if (sw[3]) { song.errors.push(`Line ${li + 1}: "${tok}" has no number`); continue; } }
        let midi = 60 - (song.sa > 6 ? 12 : 0) + song.sa + semi + (sw[1] === '.' ? -12 : 0) + (sw[4] ? 12 : 0);
        while (midi < LOW) midi += 12;
        while (midi > HIGH) midi -= 12;
        const n = { midi, start: t, dur: sd, lyric: '' };
        song.notes.push(n); pending.push(n); t += sd;
        continue;
      }
      m = /^([A-Ga-g]|r|R)([#b]?)(\d?)(?::(\d*\.?\d+))?$/.exec(tok);
      if (!m) { song.errors.push(`Line ${li + 1}: "${tok}" is not a note`); continue; }
      const dur = m[4] ? parseFloat(m[4]) : 1;
      if (!(dur > 0 && dur <= 8)) { song.errors.push(`Line ${li + 1}: length in "${tok}" must be 0.25 to 8`); continue; }
      if (m[1].toLowerCase() === 'r') { t += dur; continue; }
      const base = STEP[m[1].toUpperCase()] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
      let midi;
      if (m[3]) midi = (parseInt(m[3], 10) + 1) * 12 + base;
      else { midi = base + 12 * Math.round((prev - base) / 12); }   // nearest to previous note
      while (midi < LOW) midi += 12;
      while (midi > HIGH) midi -= 12;
      prev = midi;
      const n = { midi, start: t, dur, lyric: '' };
      song.notes.push(n); pending.push(n); t += dur;
    }
  });
  song.length = t;
  if (song.swara) song.chords = [];            // Carnatic music has no chords
  else if (!song.chords.length) song.chords = inferChords(song);
  return song;
}

// Pick one chord per bar from I, IV, V (and vi / ii) that best covers the notes.
export function inferChords(song, allNotes) {
  const notes = allNotes || song.notes;
  const bar = barLength(song.time), flats = usesFlats(song.key), T = song.key.tonic;
  const cands = song.key.minor
    ? [[0, 'm', 0.3], [5, 'm', 0.15], [7, '', 0.2], [3, '', 0], [8, '', 0], [10, '', 0]]
    : [[0, '', 0.3], [7, '', 0.2], [5, '', 0.15], [9, 'm', 0], [2, 'm', 0]];
  const out = [];
  let prev = null;
  for (let s = song.pickup || 0; s < song.length - EPS; s += bar) {
    let best = null, bestScore = -1;
    for (const [off, q, bias] of cands) {
      const c = parseChord(noteName(T + off, flats) + q);
      const set = c.tones.map((x) => pc(c.root + x));
      let score = bias;
      for (const n of notes) {
        const overlap = Math.min(n.start + n.dur, s + bar) - Math.max(n.start, s);
        if (overlap <= 0) continue;
        const w = overlap * (Math.abs(n.start - s) < EPS ? 2 : 1);
        score += set.includes(pc(n.midi)) ? w : -0.4 * w;
      }
      if (score > bestScore) { bestScore = score; best = chordName(c, flats); }
    }
    if (best !== prev) out.push({ start: s, name: best });
    prev = best;
  }
  return out;
}

export function songToText(song) {
  const flats = usesFlats(song.key), bar = barLength(song.time);
  const head = [`title: ${song.title}`, `key: ${noteName(song.key.tonic, flats)}${song.key.minor ? 'm' : ''}`,
    `time: ${song.time[0]}/${song.time[1]}`, `tempo: ${song.tempo}`];
  if (song.pickup) head.push(`pickup: ${song.pickup}`);
  if (song.source) head.push(`source: ${song.source.replace(/[\r\n]+/g, ' ')}`);
  let line = '', lyr = [], t = 0, ci = 0, inLine = 0;
  const body = [];
  const flush = () => {
    if (line.trim()) body.push(line.trim());
    if (lyr.some((x) => x !== '_')) body.push('L: ' + lyr.join(' '));
    line = ''; lyr = []; inLine = 0;
  };
  const chordsUpTo = (x) => { while (ci < song.chords.length && song.chords[ci].start <= x + EPS) line += `[${song.chords[ci++].name}] `; };
  const fmt = (d) => (d === 1 ? '' : ':' + String(+d.toFixed(3)).replace(/^0/, ''));
  for (const n of song.notes) {
    if (n.start > t + EPS) { chordsUpTo(t); for (let g = n.start - t; g > EPS; g -= 8) line += `r${fmt(Math.min(8, g))} `; }
    chordsUpTo(n.start);
    line += fullName(n.midi, flats) + fmt(n.dur) + ' ';
    lyr.push(n.lyric ? n.lyric.replace(/\s+/g, '') : '_');
    t = n.start + n.dur;
    const pos = (t - song.pickup) / bar;
    if (pos > 0 && Math.abs(pos - Math.round(pos)) < 1e-3) { line += '| '; if (++inLine >= 4) flush(); }
  }
  flush();
  return head.join('\n') + '\n\n' + body.join('\n') + '\n';
}

// ---------- arranger ----------
export const defaultTranspose = (song, level) => {
  if (level === 'hard') return 0;
  const target = song.key.minor ? 9 : 0;
  const d = pc(target - song.key.tonic);
  return d > 6 ? d - 12 : d;
};

const chordAt = (chords, t) => {
  let c = null;
  for (const x of chords) { if (x.start <= t + EPS) c = x; else break; }
  return c;
};

// Chord segments clipped to bar lines.
function segments(song, chords) {
  const bar = barLength(song.time), out = [];
  for (let s = song.pickup; s < song.length - EPS; s += bar) {
    const end = s + bar;
    const cuts = [s, ...chords.map((c) => c.start).filter((x) => x > s + EPS && x < end - EPS), end];
    for (let i = 0; i < cuts.length - 1; i++) {
      const c = chordAt(chords, cuts[i]);
      if (c) out.push({ start: cuts[i], dur: cuts[i + 1] - cuts[i], barStart: s, chord: parseChord(c.name) });
    }
  }
  return out;
}

const inRange = (m, lo, hi) => { while (m < lo) m += 12; while (m > hi) m -= 12; return m; };

function leftHand(song, level, chords) {
  const ev = [], compound = song.time[1] === 8;
  const push = (start, dur, midis, finger) => ev.push({ start, dur, midis: midis.sort((a, b) => a - b), fingers: finger });
  for (const seg of segments(song, chords)) {
    const { chord } = seg;
    const root = inRange(chord.root + 48, 41, 52);               // F2..E3
    const third = root + chord.tones[1], fifth = root + chord.tones[2];
    if (level === 'easy') { push(seg.start, seg.dur, [root], [5]); continue; }
    const unit = compound ? 0.5 : level === 'hard' ? 0.5 : 1;
    const steps = Math.round(seg.dur / unit);
    if (steps < 1) { push(seg.start, seg.dur, [root], [5]); continue; }
    const offset = Math.round((seg.start - seg.barStart) / unit);
    for (let i = 0; i < steps; i++) {
      const at = seg.start + i * unit, k = offset + i;
      const d = i === steps - 1 ? seg.start + seg.dur - at : unit;
      if (compound) {
        push(at, d, [[root, fifth, root + 12][i % 3]], [[5, 2, 1][i % 3]]);
      } else if (level === 'medium') {
        // oom-pah: bass note, chord, fifth below (or octave), chord
        const dyad = [inRange(third, root + 1, root + 11), inRange(fifth, root + 1, root + 11)];
        if (song.time[0] === 3) {
          push(at, d, k % 3 === 0 ? [root] : dyad.slice(), k % 3 === 0 ? [5] : [3, 1]);
        } else if (k % 2 === 1) push(at, d, dyad.slice(), [3, 1]);
        else if (k % 4 === 2 && i > 0) {
          const alt = fifth - 12 >= LOW + 4 ? fifth - 12 : fifth;
          push(at, d, [alt], [5]);
        } else push(at, d, [root], [5]);
      } else {
        // hard: broken chord in eighths reaching a tenth
        const pat = song.time[0] === 3
          ? [root, fifth, root + 12, third + 12, root + 12, fifth]
          : [root, fifth, root + 12, fifth, third + 12, fifth, root + 12, fifth];
        const fin = song.time[0] === 3 ? [5, 2, 1, 2, 1, 2] : [5, 3, 2, 3, 1, 3, 2, 3];
        push(at, d, [pat[k % pat.length]], [fin[k % pat.length]]);
      }
    }
  }
  return ev;
}

function simplify(notes, time) {
  if (time[1] !== 4) return notes;
  const out = [];
  for (let i = 0; i < notes.length; i++) {
    const a = notes[i], b = notes[i + 1];
    const onBeat = Math.abs(a.start - Math.round(a.start)) < EPS;
    if (onBeat && b && a.dur === 0.5 && b.dur === 0.5 && Math.abs(b.start - a.start - 0.5) < EPS) {
      out.push({ ...a, dur: 1, lyric: [a.lyric, b.lyric].filter(Boolean).join(' ').replace(/- /g, '') });
      i++;
    } else out.push(a);
  }
  return out;
}

// Right-hand fingering by dynamic programming (a suggestion, five-finger positions first).
export function fingering(midis) {
  if (!midis.length) return [];
  const dia = (m) => Math.floor(m / 12) * 7 + [0, 0.5, 1, 1.5, 2, 3, 3.5, 4, 4.5, 5, 5.5, 6][pc(m)];
  const start = (f, m) => Math.abs(f - (pc(m) === 0 ? 1 : pc(m) === 7 ? 1 : 2)) * 0.2;
  let cost = [1, 2, 3, 4, 5].map((f) => start(f, midis[0]));
  const back = [];
  for (let i = 1; i < midis.length; i++) {
    const d = dia(midis[i]) - dia(midis[i - 1]);
    const next = [], bp = [];
    for (let f = 1; f <= 5; f++) {
      let best = Infinity, arg = 1;
      for (let p = 1; p <= 5; p++) {
        let c;
        const df = f - p;
        if (d === 0) c = df === 0 ? 0 : 1.5;
        else if (df === 0) c = 3 + Math.abs(d) * 0.3;
        else if (Math.sign(df) === Math.sign(d)) c = Math.abs(df - d) * (Math.abs(df) > Math.abs(d) ? 1 : 0.55);
        else if ((d > 0 && f === 1) || (d < 0 && p === 1)) c = 1.6 + Math.abs(d) * 0.2;   // thumb under / over
        else c = 5;
        if (f === 5 && pc(midis[i]) % 12 !== 0 && [1, 3, 6, 8, 10].includes(pc(midis[i]))) c += 0.3;
        const total = cost[p - 1] + c;
        if (total < best) { best = total; arg = p; }
      }
      next.push(best); bp.push(arg);
    }
    cost = next; back.push(bp);
  }
  let f = cost.indexOf(Math.min(...cost)) + 1;
  const out = [f];
  for (let i = back.length - 1; i >= 0; i--) { f = back[i][f - 1]; out.unshift(f); }
  return out;
}

export function arrange(song, level, transpose = defaultTranspose(song, level)) {
  const key = { tonic: pc(song.key.tonic + transpose), minor: song.key.minor };
  const flats = usesFlats(key);
  // keep the melody around the middle of the keyboard
  let shift = transpose;
  const mids = song.notes.map((n) => n.midi + shift);
  if (mids.length) {
    while (Math.min(...mids) + (shift - transpose) < 57 && Math.max(...mids) + (shift - transpose) + 12 <= 88) shift += 12;
    while (Math.max(...mids) + (shift - transpose) > 91) shift -= 12;
  }
  const chords = song.chords.map((c) => {
    const p = parseChord(c.name);
    return { start: c.start, name: chordName({ ...p, root: pc(p.root + transpose) }, flats) };
  });
  let melody = song.notes.map((n) => ({ ...n, midi: inRange(n.midi + shift, LOW, HIGH) }));
  if (level === 'easy') melody = simplify(melody, song.time);
  const fing = fingering(melody.map((n) => n.midi));
  const bar = barLength(song.time);
  const right = melody.map((n, i) => {
    const midis = [n.midi];
    if (level === 'hard') {
      const pos = (n.start - song.pickup) % bar;
      const strong = Math.abs(pos) < EPS || (song.time[0] === 4 && Math.abs(pos - 2) < EPS);
      const c = chordAt(chords, n.start);
      if (strong && n.dur >= 1 - EPS && c) {
        const p = parseChord(c.name), set = p.tones.map((x) => pc(p.root + x));
        for (let m = n.midi - 3; m >= n.midi - 9; m--) {
          if (set.includes(pc(m)) && m >= 55) { midis.unshift(m); break; }
        }
      }
    }
    return { start: n.start, dur: n.dur, midis, melody: n.midi, lyric: n.lyric, fingers: midis.length > 1 ? [1, 5] : [fing[i]] };
  });
  return { title: song.title, level, key, flats, time: song.time, tempo: song.tempo, pickup: song.pickup, length: song.length,
    sections: song.sections, source: song.source, swara: song.swara, chords, right, left: leftHand(song, level, chords), transpose };
}

export function bars(arr) {
  const len = barLength(arr.time), out = [];
  if (arr.pickup) out.push({ start: 0, dur: arr.pickup, pickup: true });
  for (let s = arr.pickup; s < arr.length - EPS; s += len) out.push({ start: s, dur: len });
  return out;
}

// Practice steps: all notes that start together, for the chosen hand(s).
export function steps(arr, hand, fromBar = 0, toBar = Infinity) {
  const b = bars(arr);
  const from = b[Math.min(fromBar, b.length - 1)].start;
  const last = b[Math.min(toBar, b.length - 1)];
  const to = last.start + last.dur;
  const map = new Map();
  const add = (list, h) => list.forEach((e, i) => {
    if (e.start < from - EPS || e.start >= to - EPS) return;
    const k = Math.round(e.start * 1000);
    if (!map.has(k)) map.set(k, { start: e.start, notes: [] });
    e.midis.forEach((m, j) => map.get(k).notes.push({ midi: m, hand: h, finger: e.fingers[j], dur: e.dur, index: i }));
  });
  if (hand !== 'left') add(arr.right, 'R');
  if (hand !== 'right') add(arr.left, 'L');
  const out = [...map.values()].sort((a, c) => a.start - c.start);
  out.forEach((s) => {
    let i = b.findIndex((x) => s.start >= x.start - EPS && s.start < x.start + x.dur - EPS);
    s.bar = i < 0 ? b.length - 1 : i;
  });
  return out;
}
