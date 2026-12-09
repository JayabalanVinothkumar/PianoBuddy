// Turns listened pitches into notes. No browser APIs here, so it can be unit-tested.
// A "pass" is one listening run: [{ t: seconds from the start of the run, midi: whole note number or null }].
export const BIN = 0.08;          // seconds per slot
const MIN_BINS = 2;               // shortest note kept
const SW = ['S', 'R1', 'R2', 'G2', 'G3', 'M1', 'M2', 'P', 'D1', 'D2', 'N2', 'N3'];
const SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

function toBins(frames) {
  const last = frames.reduce((m, f) => Math.max(m, f.t), 0);
  const votes = Array.from({ length: Math.floor(last / BIN) + 1 }, () => new Map());
  for (const f of frames) {
    if (f.midi == null || f.t < 0) continue;
    const v = votes[Math.floor(f.t / BIN)];
    v.set(f.midi, (v.get(f.midi) || 0) + 1);
  }
  return votes.map((v) => { let best = null, n = 0; for (const [m, c] of v) if (c > n) { best = m; n = c; } return best; });
}

// How far to slide `bins` so that it lines up best with `ref`.
export function bestShift(ref, bins, maxShift = Math.round(2.5 / BIN)) {
  let best = 0, bestScore = 0;
  for (let s = -maxShift; s <= maxShift; s++) {
    let score = 0;
    for (let i = 0; i < ref.length; i++) {
      const a = ref[i], b = bins[i + s];
      if (a != null && b != null && a === b) score++;
    }
    score -= Math.abs(s) * 0.02;
    if (score > bestScore) { bestScore = score; best = s; }
  }
  return bestScore >= 6 ? best : 0;
}

// Combine passes: line them up, then take the note most passes agree on in each slot.
export function consensus(passes) {
  const tracks = passes.map(toBins).filter((b) => b.some((x) => x != null));
  if (!tracks.length) return [];
  const ref = tracks[0];
  const aligned = tracks.map((b, i) => { const s = i ? bestShift(ref, b) : 0; return (k) => b[k + s]; });
  const need = Math.ceil(tracks.length / 2);
  const out = [];
  for (let k = 0; k < ref.length; k++) {
    const votes = new Map();
    for (const get of aligned) { const m = get(k); if (m != null) votes.set(m, (votes.get(m) || 0) + 1); }
    let best = null, n = 0;
    for (const [m, c] of votes) if (c > n) { best = m; n = c; }
    out.push(n >= need ? best : null);
  }
  return out;
}

// Slots -> notes in seconds. Drops flicker, joins a held note that wobbled, keeps real gaps.
export function toNotes(slots) {
  const s = slots.slice();
  for (let i = 1; i < s.length - 1; i++) if (s[i] !== s[i - 1] && s[i - 1] === s[i + 1] && s[i - 1] != null) s[i] = s[i - 1];
  let runs = [];
  for (let i = 0; i < s.length; i++) {
    if (s[i] == null) continue;
    const prev = runs[runs.length - 1];
    if (prev && prev.midi === s[i] && prev.end === i) prev.end = i + 1;
    else runs.push({ midi: s[i], start: i, end: i + 1 });
  }
  runs = runs.filter((r) => r.end - r.start >= 1);
  const merged = [];
  for (const r of runs) {
    const p = merged[merged.length - 1];
    if (p && p.midi === r.midi && r.start - p.end <= 2) p.end = r.end; else merged.push({ ...r });
  }
  return merged.filter((r) => r.end - r.start >= MIN_BINS).map((r) => ({ midi: r.midi, start: r.start * BIN, dur: (r.end - r.start) * BIN }));
}

export function guessTempo(notes) {
  if (!notes.length) return 90;
  const d = notes.map((n) => n.dur).sort((a, b) => a - b)[Math.floor(notes.length / 2)];
  let bpm = 60 / d;
  while (bpm > 150) bpm /= 2;
  while (bpm < 60) bpm *= 2;
  return Math.round(bpm);
}

// Seconds -> beats on a half-beat grid, with rests between notes.
export function quantize(notes, bpm) {
  const g = 0.5, out = [];
  if (!notes.length) return out;
  const t0 = notes[0].start, beat = 60 / bpm;
  let end = 0;
  for (const n of notes) {
    const bs = (n.start - t0) / beat, be = (n.start + n.dur - t0) / beat;
    const qs = Math.max(end, Math.round(bs / g) * g);
    const qe = Math.max(qs + g, Math.round(be / g) * g);
    if (qs > end) out.push({ rest: qs - end });
    out.push({ midi: n.midi, dur: qe - qs });
    end = qe;
  }
  return out;
}

export const saGuess = (notes) => (notes.length ? ((notes[notes.length - 1].midi % 12) + 12) % 12 : 0);

const fmt = (d) => (d === 1 ? '' : ':' + String(+d.toFixed(2)));

export function toText(notes, { sa = 0, bpm = 90, notation = 'swara', title = 'Heard song' } = {}) {
  const q = quantize(notes, bpm);
  const pitched = q.filter((x) => x.midi != null).map((x) => x.midi).sort((a, b) => a - b);
  const median = pitched.length ? pitched[Math.floor(pitched.length / 2)] : 60;
  const swara = notation === 'swara';
  const base = swara ? 60 - (sa > 6 ? 12 : 0) + sa : 60;
  const shift = 12 * Math.round((base + 5.5 - median) / 12);
  const head = swara
    ? [`title: ${title}`, 'notation: swara', `sa: ${SHARP[sa]}`, 'time: 4/4', `tempo: ${bpm}`]
    : [`title: ${title}`, `key: ${SHARP[sa]}`, 'time: 4/4', `tempo: ${bpm}`];
  const lines = [];
  let line = '', beats = 0, bars = 0;
  const push = (tok, d) => {
    line += tok + ' ';
    beats += d;
    while (beats >= 4 - 1e-6) { beats -= 4; line += '| '; if (++bars % 4 === 0) { lines.push(line.trim()); line = ''; } }
  };
  for (const x of q) {
    if (x.rest != null) {
      for (let r = x.rest; r > 1e-6; r -= 8) { const d = Math.min(8, r); push((swara ? '-' : 'r') + fmt(d), d); }
      continue;
    }
    const m = x.midi + shift;
    let tok;
    if (swara) {
      const rel = m - base, oct = Math.max(-1, Math.min(1, Math.floor(rel / 12)));
      const semi = rel - 12 * Math.floor(rel / 12);
      tok = (oct < 0 ? '.' : '') + SW[semi] + (oct > 0 ? "'" : '');
    } else {
      const mm = Math.max(36, Math.min(96, m));
      tok = SHARP[((mm % 12) + 12) % 12] + (Math.floor(mm / 12) - 1);
    }
    for (let r = x.dur; r > 1e-6; r -= 8) { const d = Math.min(8, r); push(tok + fmt(d), d); }
  }
  if (line.trim()) lines.push(line.trim());
  return head.join('\n') + '\n\n' + lines.join('\n') + '\n';
}

export function transcribe(passes, opts = {}) {
  const notes = toNotes(consensus(passes));
  const bpm = opts.bpm || guessTempo(notes);
  return { notes, bpm, sa: opts.sa ?? saGuess(notes) };
}
