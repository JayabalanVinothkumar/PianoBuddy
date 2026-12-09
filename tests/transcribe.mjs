import assert from 'node:assert';
import { transcribe, toText, consensus, toNotes } from '../transcribe.js';
import { parseSong } from '../music.js';
// melody: Sa Ri2 Ga3 Pa Da2 Sa' (E.g. C D E G A C) each 0.48s (bpm 125 => 1 beat=0.48s), with a rest
const mel = [[60,1],[62,1],[64,2],[null,1],[67,1],[69,1],[72,2]];
const beat = 0.48;
function pass(offset, seed, noise) {
  let r = seed; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
  const frames = []; let t0 = 0;
  const total = mel.reduce((a, m) => a + m[1], 0) * beat;
  for (let t = 0; t < total + offset; t += 0.04) {
    const tt = t - offset; let m = null;
    if (tt >= 0) { let acc = 0; for (const [p, d] of mel) { if (tt < acc + d * beat) { m = p; break; } acc += d * beat; } }
    if (m != null && rnd() < noise) m = rnd() < .5 ? m + 12 : m + 1;      // octave / semitone slips
    if (m != null && rnd() < noise) m = null;                               // dropouts
    frames.push({ t, midi: m });
  }
  return frames;
}
const passes = [pass(0.3, 7, .12), pass(0.9, 11, .12), pass(0.1, 13, .12)];
const res = transcribe(passes);
console.log(res.notes.map((n) => `${n.midi}:${n.dur.toFixed(2)}`).join(' '), 'bpm', res.bpm, 'sa', res.sa);
for (const notation of ['swara', 'western']) {
  const text = toText(res.notes, { sa: 0, bpm: 125, notation });
  console.log(text);
  const s = parseSong(text);
  assert.deepEqual(s.errors, []);
  const m = s.notes.map((n) => n.midi % 12);
  assert.deepEqual(m, [0, 2, 4, 7, 9, 0], notation);
  assert.deepEqual(s.notes.map((n) => n.dur), [1, 1, 2, 1, 1, 2], notation);
}
assert.deepEqual(transcribe([[{ t: 0, midi: null }]]).notes, []);
console.log('transcribe OK');
