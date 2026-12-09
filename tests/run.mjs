import assert from 'node:assert/strict';
import { LIBRARY } from '../songs.js';
import { parseSong, arrange, steps, bars, songToText, barLength, LOW, HIGH } from '../music.js';
import { parseMidi } from '../importers.js';
import { detectPitch, chordPresent, midiOf, freqOf } from '../pitch.js';
import { Matcher } from '../matcher.js';

// every library song: parses, whole bars, all levels in keyboard range, text round-trips
for (const e of LIBRARY) {
  const s = parseSong(e.text);
  assert.deepEqual(s.errors, [], e.id);
  const bar = barLength(s.time);
  const total = (s.length - s.pickup) / bar;
  if (Math.abs(total - Math.round(total)) > 1e-6) console.log('NOT WHOLE BARS', e.id, total);
  // bar lines written in the text must fall on bar boundaries
  let t = 0;
  for (const line of e.text.split('\n')) {
    if (/^(title|key|time|tempo|pickup|source|notation|sa|raga|L:|#)/.test(line) || !line.trim()) continue;
    for (const tok of line.replace(/\|/g, ' | ').split(/\s+/).filter(Boolean)) {
      if (tok === '|') { const p = (t - s.pickup) / bar; if (Math.abs(p - Math.round(p)) > 1e-6) console.log('BAD BARLINE', e.id, line, t); continue; }
      if (tok.startsWith('[')) continue;
      t += +(tok.split(':')[1] || 1);
    }
  }
  for (const level of ['easy', 'medium', 'hard']) {
    const a = arrange(s, level);
    assert(a.right.length && (s.swara || a.left.length), e.id);
    for (const x of [...a.right, ...a.left]) for (const m of x.midis) assert(m >= LOW && m <= HIGH, `${e.id} ${level} ${m}`);
    assert(steps(a, 'both').length >= a.right.length);
  }
  const r = parseSong(songToText(s));
  assert.deepEqual(r.errors, [], e.id);
  assert.deepEqual(r.notes.map((n) => [n.midi, +n.start.toFixed(3)]), s.notes.map((n) => [n.midi, +n.start.toFixed(3)]), 'roundtrip ' + e.id);
}
// medium Jingle Bells matches the reference sheet: C3, E3+G3, G2, E3+G3
const med = arrange(parseSong(LIBRARY[0].text), 'medium');
assert.deepEqual(med.left.slice(0, 4).map((x) => x.midis), [[48], [52, 55], [43], [52, 55]]);
assert.deepEqual(med.right.slice(0, 5).map((x) => x.midis[0]), [67, 76, 74, 72, 67]);
console.log('F bar', med.left.slice(12, 16).map((x) => x.midis));
assert(parseSong('C D H').errors.length === 1);

// MIDI import
const trk = [];
for (const m of [60, 62, 64, 65, 67, 65, 64, 62]) trk.push(0, 0x90, m, 90, 0x60, 0x80, m, 0);
trk.push(0, 0xff, 0x2f, 0);
const bytes = new Uint8Array([...Buffer.from('MThd'), 0, 0, 0, 6, 0, 0, 0, 1, 0, 0x60, ...Buffer.from('MTrk'), 0, 0, 0, trk.length, ...trk]);
const mid = parseMidi(bytes.buffer);
assert.deepEqual(mid.notes.map((n) => n.midi), [60, 62, 64, 65, 67, 65, 64, 62]);
assert(mid.chords.length >= 1);

// pitch detection across the 61 keys with a piano-like tone
const rate = 48000;
const tone = (mids, n = 8192) => Float32Array.from({ length: n }, (_, i) => mids.reduce((a, m) => {
  const f = freqOf(m);
  return a + [1, 0.5, 0.25, 0.12].reduce((s, g, h) => s + g * Math.sin(2 * Math.PI * f * (h + 1) * i / rate + h), 0) * 0.2;
}, 0));
const wrong = [];
for (let m = LOW; m <= HIGH; m++) {
  const p = detectPitch(tone([m], 4096), rate, 60, 2200);
  if (!p || Math.round(midiOf(p.freq)) !== m) wrong.push(m);
}
console.log('pitch misses:', wrong);
// chord check via a plain DFT with Hann window
function spectrum(x) {
  const N = x.length, re = Float64Array.from(x, (v, i) => v * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / N))), im = new Float64Array(N);
  for (let i = 1, j = 0; i < N; i++) { let b = N >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) [re[i], re[j]] = [re[j], re[i]]; }
  for (let l = 2; l <= N; l <<= 1) for (let i = 0; i < N; i += l) for (let k = 0; k < l / 2; k++) {
    const a = -2 * Math.PI * k / l, wr = Math.cos(a), wi = Math.sin(a), u = i + k, v = u + l / 2;
    const tr = re[v] * wr - im[v] * wi, ti = re[v] * wi + im[v] * wr;
    re[v] = re[u] - tr; im[v] = im[u] - ti; re[u] += tr; im[u] += ti;
  }
  return Float32Array.from({ length: N / 2 }, (_, i) => Math.hypot(re[i], im[i]));
}
const check = (play, expect) => chordPresent(spectrum(tone(play)), rate, 8192, expect).missing;
assert.deepEqual(check([60, 64, 67], [60, 64, 67]), []);
assert.deepEqual(check([48, 76], [48, 76]), []);
assert.deepEqual(check([52, 55, 72], [52, 55, 72]), []);
assert(check([60], [60, 64, 67]).length === 2);
assert(check([65, 69, 72], [60, 64, 67]).length >= 2);

// matcher: repeated note needs a new press
const mt = new Matcher();
const f = (midi, onsetAt, loud = true) => ({ midi, onsetAt, loud, chord: null });
mt.set([67]); assert.equal(mt.feed(f(67, 1)), 'hit');
mt.set([67]); assert.equal(mt.feed(f(67, 1)), null); assert.equal(mt.feed(f(67, 2)), 'hit');
mt.set([60]); mt.feed(f(62, 3)); mt.feed(f(62, 3)); assert.deepEqual(mt.feed(f(62, 3)), { wrong: 62 });
// long silences are squeezed, odd time signatures fall back, exported text re-parses
const gap = [0, 0xff, 0x58, 4, 0, 2, 24, 8, 0, 0x90, 60, 90, 0x60, 0x80, 60, 0, 0xc6, 0x00, 0x90, 62, 90, 0x60, 0x80, 62, 0, 0, 0xff, 0x2f, 0];
const g = parseMidi(new Uint8Array([...Buffer.from('MThd'), 0, 0, 0, 6, 0, 0, 0, 1, 0, 0x60, ...Buffer.from('MTrk'), 0, 0, 0, gap.length, ...gap]).buffer);
assert.deepEqual(g.time, [4, 4]);
assert(g.notes[1].start < 12, 'gap not squeezed ' + g.notes[1].start);
g.source = 'Wikimedia Commons, CC0';
const g2 = parseSong(songToText(g));
assert.deepEqual(g2.errors, []);
assert.equal(g2.source, 'Wikimedia Commons, CC0');
const { toResults, cleanTitle } = await import('../search.js');
assert.equal(cleanTitle('File:Jingle_Bells.MID'), 'Jingle Bells');
assert.equal(toResults({ query: { pages: { 1: { index: 1, title: 'File:A.mid', imageinfo: [{ url: 'https://evil.example/a.mid', size: 999 }] } } } }).length, 0);
console.log('ALL OK', bars(med).length, 'bars in Jingle Bells');
