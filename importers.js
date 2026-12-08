// MIDI (.mid) and MusicXML (.musicxml / .xml / .mxl) import into the app's song model.
import { inferChords, parseChord, pc, noteName, LOW, HIGH } from './music.js';

const q = (x) => Math.round(x * 4) / 4;                  // sixteenth grid
const fit = (m) => { while (m < LOW) m += 12; while (m > HIGH) m -= 12; return m; };

// Krumhansl-style key estimate, weighted by note length.
export function guessKey(notes) {
  const w = new Array(12).fill(0);
  notes.forEach((n) => { w[pc(n.midi)] += n.dur; });
  const maj = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
  const min = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
  const mean = w.reduce((a, b) => a + b, 0) / 12;
  let best = { tonic: 0, minor: false }, score = -Infinity;
  for (let t = 0; t < 12; t++) for (const [p, minor] of [[maj, false], [min, true]]) {
    const pm = p.reduce((a, b) => a + b, 0) / 12;
    let num = 0, a = 0, b = 0;
    for (let i = 0; i < 12; i++) {
      const x = w[(t + i) % 12] - mean, y = p[i] - pm;
      num += x * y; a += x * x; b += y * y;
    }
    const r = num / Math.sqrt(a * b || 1);
    if (r > score) { score = r; best = { tonic: t, minor }; }
  }
  return best;
}

// One melody line: highest note at each onset, no overlaps.
function skyline(notes) {
  const by = new Map();
  for (const n of notes) {
    const s = q(n.start), cur = by.get(s);
    if (!cur || n.midi > cur.midi) by.set(s, { midi: fit(n.midi), start: s, dur: Math.max(0.25, q(n.dur)), lyric: n.lyric || '' });
  }
  const out = [...by.values()].sort((a, b) => a.start - b.start);
  out.forEach((n, i) => {
    const next = out[i + 1];
    if (next && n.start + n.dur > next.start) n.dur = next.start - n.start;
    if (n.dur > 4) n.dur = 4;
  });
  return out;
}

export function parseMidi(buffer) {
  const d = new DataView(buffer);
  let p = 0;
  const str = (n) => { let s = ''; for (let i = 0; i < n; i++) s += String.fromCharCode(d.getUint8(p++)); return s; };
  const u32 = () => { const v = d.getUint32(p); p += 4; return v; };
  const u16 = () => { const v = d.getUint16(p); p += 2; return v; };
  const vlq = () => { let v = 0, b; do { b = d.getUint8(p++); v = (v << 7) | (b & 127); } while (b & 128); return v; };
  if (str(4) !== 'MThd') throw new Error('This is not a MIDI file.');
  const hlen = u32(); u16(); const ntr = u16(); const div = u16(); p += hlen - 6;
  if (div & 0x8000) throw new Error('This MIDI timing format is not supported.');
  let tempo = 0, time = null;
  const tracks = [];
  for (let t = 0; t < ntr && p + 8 <= d.byteLength; t++) {
    const id = str(4), len = u32(), end = Math.min(p + len, d.byteLength);
    if (id !== 'MTrk') { p = end; continue; }
    let tick = 0, status = 0;
    const open = new Map(), notes = [];
    while (p < end) {
      tick += vlq();
      let b = d.getUint8(p);
      if (b & 128) { status = b; p++; }
      if (status === 0xff) {
        const type = d.getUint8(p++), n = vlq();
        if (type === 0x51 && !tempo) tempo = Math.round(60000000 / ((d.getUint8(p) << 16) | (d.getUint8(p + 1) << 8) | d.getUint8(p + 2)));
        if (type === 0x58 && !time) time = [d.getUint8(p), 2 ** d.getUint8(p + 1)];
        p += n; status = 0;
      } else if (status === 0xf0 || status === 0xf7) {
        p += vlq(); status = 0;
      } else {
        const kind = status >> 4, ch = status & 15;
        const a = d.getUint8(p++);
        const v = kind === 0xc || kind === 0xd ? 0 : d.getUint8(p++);
        if (ch === 9) continue;                            // drums
        const k = ch * 128 + a;
        if (kind === 9 && v > 0) open.set(k, tick);
        else if (kind === 8 || kind === 9) {
          if (open.has(k)) {
            notes.push({ midi: a, start: open.get(k) / div, dur: (tick - open.get(k)) / div });
            open.delete(k);
          }
        }
      }
    }
    p = end;
    if (notes.length) tracks.push(notes);
  }
  if (!tracks.length) throw new Error('No notes found in this MIDI file.');
  const all = tracks.flat();
  const avg = (t) => t.reduce((a, n) => a + n.midi, 0) / t.length;
  const busy = tracks.filter((t) => t.length >= Math.max(8, all.length * 0.08));
  const mel = (busy.length ? busy : tracks).reduce((a, b) => (avg(b) > avg(a) ? b : a));
  let notes = skyline(mel);
  // drop leading silence, whole bars only
  const sig = time && time[0] > 0 && time[0] <= 12 && [2, 4, 8].includes(time[1]) ? time : [4, 4];
  const bar = (sig[0] * 4) / sig[1];
  const off = Math.floor(notes[0].start / bar) * bar;
  const clipped = notes.length > 600;
  // squeeze long silences (other voices playing alone) down to under two bars
  const cuts = [];
  for (let i = 1, end = notes[0].start + notes[0].dur; i < notes.length; i++) {
    const gap = notes[i].start - end;
    if (gap >= bar * 2) cuts.push({ at: notes[i].start, by: (Math.floor(gap / bar) - 1) * bar });
    end = Math.max(end, notes[i].start + notes[i].dur);
  }
  const move = (t) => t - off - cuts.reduce((a, c) => a + (t >= c.at - 1e-6 ? c.by : 0), 0);
  notes = notes.slice(0, 600).map((n) => ({ ...n, start: move(n.start) }));
  const length = notes[notes.length - 1].start + notes[notes.length - 1].dur;
  const song = { title: 'Imported song', key: guessKey(all), time: sig, tempo: Math.min(200, Math.max(40, tempo || 100)),
    notes, chords: [], sections: [], pickup: 0, length, errors: clipped ? ['Long file: only the first 600 melody notes were kept.'] : [] };
  song.chords = inferChords(song, all.map((n) => ({ ...n, start: move(n.start) })));
  return song;
}

export function parseMusicXml(text) {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  const part = doc.querySelector('part');
  if (doc.querySelector('parsererror') || !part) throw new Error('This is not a readable MusicXML score.');
  const txt = (el, sel) => el.querySelector(sel)?.textContent?.trim() || '';
  let div = 1, time = [4, 4], key = null, tempo = 100, pos = 0, pickup = 0;
  const notes = [], chords = [], tied = new Map();
  const measures = [...part.children].filter((e) => e.tagName === 'measure');
  measures.forEach((m, mi) => {
    const begin = pos;
    let last = pos, max = pos;
    for (const el of m.children) {
      if (el.tagName === 'attributes') {
        if (txt(el, 'divisions')) div = +txt(el, 'divisions') || 1;
        if (txt(el, 'time > beats')) {
          const t = [+txt(el, 'time > beats'), +txt(el, 'time > beat-type')];
          if (t[0] > 0 && [2, 4, 8].includes(t[1]) && !notes.length) time = t;
        }
        if (!key && txt(el, 'key > fifths') !== '') {
          const minor = txt(el, 'key > mode') === 'minor';
          key = { tonic: pc(+txt(el, 'key > fifths') * 7 + (minor ? 9 : 0)), minor };
        }
      } else if (el.tagName === 'direction' || el.tagName === 'sound') {
        const s = el.tagName === 'sound' ? el : el.querySelector('sound');
        if (s?.getAttribute('tempo')) tempo = Math.round(+s.getAttribute('tempo'));
      } else if (el.tagName === 'harmony') {
        const step = txt(el, 'root-step');
        if (!step) continue;
        const alter = +txt(el, 'root-alter') || 0;
        const kind = txt(el, 'kind');
        const suffix = /^minor/.test(kind) ? 'm' : /diminished/.test(kind) ? 'dim' : '';
        const seventh = /dominant|seventh/.test(kind) && kind !== 'major-seventh' ? '7' : '';
        const name = step + (alter > 0 ? '#' : alter < 0 ? 'b' : '') + suffix + seventh;
        if (parseChord(name)) chords.push({ start: pos, name });
      } else if (el.tagName === 'backup') pos -= (+txt(el, 'duration') || 0) / div;
      else if (el.tagName === 'forward') pos += (+txt(el, 'duration') || 0) / div;
      else if (el.tagName === 'note') {
        if (el.querySelector('grace')) continue;
        const dur = (+txt(el, 'duration') || 0) / div;
        const isChord = !!el.querySelector('chord');
        const start = isChord ? last : pos;
        if (!isChord) { last = pos; pos += dur; }
        max = Math.max(max, pos);
        const staff = txt(el, 'staff') || '1', voice = txt(el, 'voice') || '1';
        if (el.querySelector('rest') || staff !== '1' || voice !== '1' || !el.querySelector('pitch')) continue;
        const step = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[txt(el, 'pitch > step')];
        const midi = (+txt(el, 'pitch > octave') + 1) * 12 + step + (+txt(el, 'pitch > alter') || 0);
        const ties = [...el.querySelectorAll('tie')].map((t) => t.getAttribute('type'));
        if (ties.includes('stop') && tied.has(midi)) {
          tied.get(midi).dur += dur;
          if (!ties.includes('start')) tied.delete(midi);
          continue;
        }
        let lyric = '';
        const l = el.querySelector('lyric');
        if (l) lyric = txt(l, 'text') + (/begin|middle/.test(txt(l, 'syllabic')) ? '-' : '');
        const n = { midi, start, dur, lyric };
        notes.push(n);
        if (ties.includes('start')) tied.set(midi, n);
      }
    }
    pos = Math.max(max, pos);
    const bar = (time[0] * 4) / time[1];
    if (mi === 0 && pos - begin < bar - 0.01) pickup = pos - begin;
  });
  const mel = skyline(notes);
  if (!mel.length) throw new Error('No melody notes found in the first part of this score.');
  mel.forEach((n) => { const o = notes.find((x) => q(x.start) === n.start && x.lyric); if (o && !n.lyric) n.lyric = o.lyric; });
  const song = { title: txt(doc, 'work-title') || txt(doc, 'movement-title') || 'Imported song', key: key || guessKey(mel),
    time, tempo: tempo >= 30 && tempo <= 240 ? tempo : 100, notes: mel.slice(0, 600), chords, sections: [], pickup, length: 0, errors: [] };
  const end = song.notes[song.notes.length - 1];
  song.length = end.start + end.dur;
  if (!song.chords.length) song.chords = inferChords(song);
  else if (song.chords[0].start > pickup) song.chords.unshift({ start: pickup, name: noteName(song.key.tonic) + (song.key.minor ? 'm' : '') });
  return song;
}

// Minimal zip reader for compressed MusicXML (.mxl).
export async function readMxl(buffer) {
  const d = new DataView(buffer), u8 = new Uint8Array(buffer);
  let e = buffer.byteLength - 22;
  while (e >= 0 && d.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('This .mxl file could not be opened.');
  let p = d.getUint32(e + 16, true);
  for (let i = 0, n = d.getUint16(e + 10, true); i < n; i++) {
    const method = d.getUint16(p + 10, true), csize = d.getUint32(p + 20, true), usize = d.getUint32(p + 24, true);
    const nl = d.getUint16(p + 28, true), xl = d.getUint16(p + 30, true), cl = d.getUint16(p + 32, true), lo = d.getUint32(p + 42, true);
    const name = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nl));
    if (/\.(xml|musicxml)$/i.test(name) && !name.startsWith('META-INF')) {
      if (usize > 20e6) throw new Error('This score is too large.');
      const start = lo + 30 + d.getUint16(lo + 26, true) + d.getUint16(lo + 28, true);
      const data = u8.slice(start, start + csize);
      if (method === 0) return new TextDecoder().decode(data);
      const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      return await new Response(stream).text();
    }
    p += 46 + nl + xl + cl;
  }
  throw new Error('No score found inside this .mxl file.');
}

export async function importFile(file) {
  if (file.size > 5e6) throw new Error('Please choose a file under 5 MB.');
  const name = file.name.toLowerCase();
  let song;
  if (/\.(mid|midi)$/.test(name)) song = parseMidi(await file.arrayBuffer());
  else if (name.endsWith('.mxl')) song = parseMusicXml(await readMxl(await file.arrayBuffer()));
  else song = parseMusicXml(await file.text());
  if (song.title === 'Imported song') song.title = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 60);
  return song;
}
