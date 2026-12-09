// Grand-staff renderer: staff, note letters, lyrics, finger numbers and chord names.
import { G, UPM } from './glyphs.js';
import { bars, noteName, labelName, pc, usesFlats } from './music.js';

const GAP = 10;                                   // distance between staff lines
const SC = (GAP * 4) / UPM;                       // font units -> px
const DIA = { C: 0, D: 1, E: 2, F: 3, G: 4, A: 5, B: 6 };
const EPS = 1e-6;

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const glyph = (n, x, y, scale = 1, extra = '') =>
  `<path ${extra} transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${SC * scale} ${-SC * scale})" d="${G[n].d}"/>`;
const gw = (n) => G[n].w * SC;
const line = (x1, y1, x2, y2, w = 1, cls = '') => `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke-width="${w}" ${cls}/>`;
const text = (x, y, s, cls) => `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" class="${cls}">${esc(s)}</text>`;

function spell(midi, flats) {
  const name = noteName(midi, flats);
  const acc = name[1] === '#' ? 1 : name[1] === 'b' ? -1 : 0;
  const oct = Math.floor((midi - acc) / 12) - 1;
  return { letter: name[0], acc, dia: oct * 7 + DIA[name[0]], name };
}

function keySignature(key) {
  const major = key.minor ? pc(key.tonic + 3) : key.tonic;
  const fifths = { 0: 0, 7: 1, 2: 2, 9: 3, 4: 4, 11: 5, 6: 6, 5: -1, 10: -2, 3: -3, 8: -4, 1: -5 }[major];
  const order = fifths >= 0 ? 'FCGDAEB' : 'BEADGCF';
  const alter = {};
  for (let i = 0; i < Math.abs(fifths); i++) alter[order[i]] = fifths > 0 ? 1 : -1;
  return { fifths, alter };
}

// Break a duration into drawable values (tied if needed).
const VALUES = [[4, 'whole', 0, 0], [3, 'half', 0, 1], [2, 'half', 0, 0], [1.5, 'black', 0, 1], [1, 'black', 0, 0],
  [0.75, 'black', 1, 1], [0.5, 'black', 1, 0], [0.25, 'black', 2, 0]];
function split(start, dur) {
  const out = [];
  let t = start, left = dur;
  while (left > 0.2) {
    const v = VALUES.find((x) => x[0] <= left + EPS) || VALUES[VALUES.length - 1];
    out.push({ start: t, dur: v[0], head: v[1], flags: v[2], dot: v[3] });
    t += v[0]; left -= v[0];
  }
  return out;
}

// Cut events at bar lines and into note values.
function pieces(events, barList) {
  const out = barList.map(() => []);
  events.forEach((e, index) => {
    let first = true;
    barList.forEach((b, bi) => {
      const s = Math.max(e.start, b.start), end = Math.min(e.start + e.dur, b.start + b.dur);
      if (end - s <= EPS) return;
      for (const p of split(s, end - s)) { out[bi].push({ ...p, e, index, first }); first = false; }
    });
  });
  return out;
}

function restPieces(notes, bar) {
  const out = [];
  let t = bar.start;
  const fill = (to) => {
    for (const p of split(t, to - t)) out.push({ ...p, rest: true });
    t = to;
  };
  for (const n of [...notes].sort((a, b) => a.start - b.start)) {
    if (n.start > t + 0.2) fill(n.start);
    t = Math.max(t, n.start + n.dur);
  }
  if (!notes.length) return [{ start: bar.start, dur: bar.dur, rest: true, head: 'whole', whole: true, flags: 0, dot: 0 }];
  if (bar.start + bar.dur > t + 0.2) fill(bar.start + bar.dur);
  return out;
}

export function renderSheet(arr, opts) {
  const { width = 1000, letters = true, fingers = true, lyrics = true, extras = true } = opts;
  const barList = bars(arr);
  const rp = pieces(arr.right, barList), lp = pieces(arr.left, barList);
  const sig = keySignature(arr.key);
  const flats = usesFlats(arr.key);
  const PL = 30;
  const headW = (first) => 34 + Math.abs(sig.fifths) * 9 + (first ? 24 : 0);

  // natural width of each bar from its onsets
  const metrics = barList.map((b, i) => {
    const ons = [...new Set([...rp[i], ...lp[i]].map((p) => Math.round(p.start * 1000)).concat(Math.round(b.start * 1000)))].sort((a, c) => a - c);
    const ws = ons.map((o, k) => {
      const next = k + 1 < ons.length ? ons[k + 1] : Math.round((b.start + b.dur) * 1000);
      return 24 + 22 * Math.sqrt((next - o) / 1000);
    });
    // make room for long lyrics
    rp[i].forEach((p) => {
      if (!lyrics || !p.first || !p.e.lyric) return;
      const k = ons.indexOf(Math.round(p.start * 1000));
      ws[k] = Math.max(ws[k], p.e.lyric.length * 7.4 + 8);
    });
    return { ons, ws, w: ws.reduce((a, c) => a + c, 0) + 12 };
  });

  const systems = [];
  let cur = [], used = 0;
  metrics.forEach((m, i) => {
    const avail = width - PL - 12 - headW(systems.length === 0);
    const section = arr.sections.some((s) => Math.abs(s.start - barList[i].start) < EPS);
    if (cur.length && (used + m.w > avail || section || cur.length >= 6)) { systems.push(cur); cur = []; used = 0; }
    cur.push(i); used += m.w;
  });
  if (cur.length) systems.push(cur);

  let y = 6, out = '';
  const anchors = { R: [], L: [] }, barBoxes = [];
  const dRef = { R: spell(64, false).dia, L: spell(43, false).dia };   // bottom lines E4 / G2

  systems.forEach((sys, si) => {
    const first = si === 0;
    const section = arr.sections.find((s) => Math.abs(s.start - barList[sys[0]].start) < EPS);
    if (section) { out += text(PL - 14, y + 18, section.name, 'section'); y += 22; }
    // vertical room for ledger notes
    let maxR = dRef.R + 8, minL = dRef.L;
    sys.forEach((i) => {
      rp[i].forEach((p) => p.e.midis.forEach((m) => { maxR = Math.max(maxR, spell(m, flats).dia); }));
      lp[i].forEach((p) => p.e.midis.forEach((m) => { minL = Math.min(minL, spell(m, flats).dia); }));
    });
    const topPad = 24 + Math.max(0, maxR - dRef.R - 8) * (GAP / 2) + (fingers ? 12 : 0);
    const rTop = y + topPad, rBot = rTop + GAP * 4;
    let minR = dRef.R;
    sys.forEach((i) => rp[i].forEach((p) => p.e.midis.forEach((m) => { minR = Math.min(minR, spell(m, flats).dia); })));
    const lyricY = rBot + Math.max(26, (dRef.R - minR) * (GAP / 2) + 24);
    const letterY = lyricY + (lyrics ? 15 : 0);
    const lTop = letterY + (letters ? 12 : 4) + 14, lBot = lTop + GAP * 4;
    const chordY = lBot + Math.max(22, (dRef.L - minL) * (GAP / 2) + 20);
    const sysBottom = chordY + 8;

    const avail = width - PL - 12 - headW(first);
    const natural = sys.reduce((a, i) => a + metrics[i].w, 0);
    const stretch = si === systems.length - 1 && natural < avail * 0.6 ? 1.15 : avail / natural;
    const right = PL + headW(first) + natural * stretch;

    for (let k = 0; k < 5; k++) out += line(PL, rTop + k * GAP, right, rTop + k * GAP) + line(PL, lTop + k * GAP, right, lTop + k * GAP);
    out += line(PL, rTop, PL, lBot, 1.4) + line(right, rTop, right, lBot);
    const braceH = lBot - rTop;
    out += `<path transform="translate(${PL - 14} ${lBot}) scale(${SC * 1.4} ${-braceH / UPM})" d="${G.brace.d}"/>`;
    out += glyph('gClef', PL + 5, rTop + GAP * 3) + glyph('fClef', PL + 5, lTop + GAP);
    let hx = PL + 34;
    const sigPos = sig.fifths >= 0 ? [8, 5, 9, 6, 3, 7, 4] : [4, 7, 3, 6, 2, 5, 1];
    for (let k = 0; k < Math.abs(sig.fifths); k++) {
      const n = sig.fifths > 0 ? 'sharp' : 'flat';
      out += glyph(n, hx, rBot - sigPos[k] * (GAP / 2)) + glyph(n, hx, lBot - (sigPos[k] - 2) * (GAP / 2));
      hx += 9;
    }
    if (first) {
      for (const top of [rTop, lTop]) out += glyph('t' + arr.time[0], hx + 3, top + GAP) + glyph('t' + arr.time[1], hx + 3, top + GAP * 3);
      if (extras && arr.level === 'hard') out += glyph('dynM', PL + 6, lTop - 14, 0.8) + glyph('dynF', PL + 21, lTop - 14, 0.8);
    }
    // "play from this line" button
    const px = PL + 28, py = rTop - 19;
    out += `<g class="linestart" data-line="${sys[0]}" role="button" aria-label="Play from line ${si + 1}"><rect x="${px - 20}" y="${py - 17}" width="40" height="32" fill="transparent"/>`
      + `<circle cx="${px}" cy="${py}" r="11"/><path d="M${px - 3.5} ${py - 5.5}L${px + 6} ${py}L${px - 3.5} ${py + 5.5}Z"/></g>`;
    const number = sys[0] + (arr.pickup ? 0 : 1);
    if (number > 0) out += text(PL, rTop - 8, number, 'barno');

    let x = PL + headW(first);
    sys.forEach((i) => {
      const b = barList[i], m = metrics[i];
      const w = m.w * stretch;
      barBoxes[i] = { x, y: rTop - 12, w, h: sysBottom - rTop + 8, system: si };
      out += `<rect class="barbox" data-bar="${i}" x="${x}" y="${rTop - 14}" width="${w}" height="${sysBottom - rTop + 10}" rx="6"/>`;
      const xs = new Map();
      let cx = x + 14;
      m.ons.forEach((o, k) => { xs.set(o, cx); cx += m.ws[k] * stretch; });
      const xAt = (t) => {
        const k = Math.round(t * 1000);
        if (xs.has(k)) return xs.get(k);
        return x + 14 + ((t - b.start) / b.dur) * (w - 24);
      };

      const staff = (list, hand, top, bot) => {
        const ref = dRef[hand], yOf = (dia) => bot - (dia - ref) * (GAP / 2);
        const acc = {};
        const items = list.map((p) => {
          const notes = p.e.midis.map((midi, j) => {
            const s = spell(midi, flats);
            const k = s.letter + s.dia;
            const cur = k in acc ? acc[k] : sig.alter[s.letter] || 0;
            let sym = null;
            if (s.acc !== cur && p.first) { sym = s.acc === 1 ? 'sharp' : s.acc === -1 ? 'flat' : 'natural'; acc[k] = s.acc; }
            return { ...s, midi, y: yOf(s.dia), sym, finger: p.e.fingers[j] };
          });
          const mid = notes.reduce((a, n) => a + n.dia, 0) / notes.length;
          return { p, notes, x: xAt(p.start), up: mid < ref + 4 };
        });
        // beam groups of short notes within one beat (dotted-quarter in x/8)
        const beat = arr.time[1] === 8 ? 1.5 : 1;
        const groups = [];
        let g = [];
        const close = () => { if (g.length > 1) groups.push(g); g = []; };
        items.forEach((it) => {
          if (!it.p.flags) return close();
          if (g.length) {
            const prev = g[g.length - 1];
            const same = Math.floor((it.p.start - b.start) / beat + EPS) === Math.floor((prev.p.start - b.start) / beat + EPS);
            if (!same || Math.abs(prev.p.start + prev.p.dur - it.p.start) > EPS) close();
          }
          g.push(it);
        });
        close();
        groups.forEach((gr) => {
          const mid = gr.reduce((a, it) => a + it.notes.reduce((c, n) => c + n.dia, 0) / it.notes.length, 0) / gr.length;
          const up = mid < ref + 4;
          const tip = up ? Math.min(...gr.map((it) => Math.min(...it.notes.map((n) => n.y)))) - 30
            : Math.max(...gr.map((it) => Math.max(...it.notes.map((n) => n.y)))) + 30;
          gr.forEach((it) => { it.up = up; it.beamY = tip; });
        });

        let svg = '';
        for (const it of items) {
          const { p, notes, up } = it;
          const head = p.head === 'whole' ? 'headWhole' : p.head === 'half' ? 'headHalf' : 'headBlack';
          const hw = gw(head);
          let g2 = `<g class="note ${hand}" data-h="${hand}" data-i="${p.index}">`;
          const dias = notes.map((n) => n.dia);
          for (let d = ref - 2; d >= Math.min(...dias); d -= 2) g2 += line(it.x - 4, yOf(d), it.x + hw + 4, yOf(d), 1.1);
          for (let d = ref + 10; d <= Math.max(...dias); d += 2) g2 += line(it.x - 4, yOf(d), it.x + hw + 4, yOf(d), 1.1);
          notes.forEach((n) => {
            if (n.sym) g2 += glyph(n.sym, it.x - gw(n.sym) - 3, n.y);
            g2 += glyph(head, it.x, n.y);
            if (p.dot) g2 += `<circle cx="${it.x + hw + 5}" cy="${(n.dia - ref) % 2 === 0 ? n.y - GAP / 2 : n.y}" r="2"/>`;
          });
          if (p.head !== 'whole') {
            const ys = notes.map((n) => n.y);
            const sx = up ? it.x + hw - 0.7 : it.x + 0.7;
            const from = up ? Math.max(...ys) : Math.min(...ys);
            const to = it.beamY ?? (up ? Math.min(...ys) - 33 : Math.max(...ys) + 33);
            g2 += line(sx, from, sx, to, 1.4);
            if (p.flags && it.beamY === undefined) g2 += glyph(`flag${p.flags === 2 ? 16 : 8}${up ? 'u' : 'd'}`, sx - 0.7, to);
          }
          svg += g2 + '</g>';
          if (p.first) anchors[hand][p.index] = { x: it.x + hw / 2, y: rTop - 12, system: si, bar: i, bottom: sysBottom };
        }
        groups.forEach((gr) => {
          const sx = (it) => (it.up ? it.x + gw('headBlack') - 0.7 : it.x + 0.7);
          const a = gr[0], z = gr[gr.length - 1], dir = a.up ? 1 : -1;
          svg += line(sx(a) - 0.7, a.beamY + dir * 2, sx(z) + 0.7, z.beamY + dir * 2, 4.5);
          gr.forEach((it, k) => {
            if (it.p.flags < 2) return;
            const n = gr[k + 1], pr = gr[k - 1];
            const yy = it.beamY + dir * 9;
            if (n && n.p.flags > 1) svg += line(sx(it), yy, sx(n), yy, 4.5);
            else if (!pr || pr.p.flags < 2) svg += line(sx(it), yy, sx(it) + (n ? 9 : -9), yy, 4.5);
          });
        });
        // ties between pieces of one note
        items.forEach((it, k) => {
          const n = items[k + 1];
          if (!n || n.p.index !== it.p.index) return;
          it.notes.forEach((nt) => {
            const yy = nt.y + (it.up ? 9 : -9), c = it.up ? 7 : -7;
            svg += `<path class="tie" d="M${it.x + 8} ${yy}Q${(it.x + n.x) / 2 + 6} ${yy + c} ${n.x + 4} ${yy}"/>`;
          });
        });
        for (const r of restPieces(list, b)) {
          const name = r.whole ? 'rest1' : r.dur >= 3 ? 'rest2' : r.dur >= 2 ? 'rest2' : r.dur >= 1 ? 'rest4' : r.dur >= 0.5 ? 'rest8' : 'rest16';
          const rx = r.whole ? x + w / 2 - 6 : xAt(r.start);
          svg += glyph(name, rx, name === 'rest1' ? top + GAP : top + GAP * 2);
        }
        return { svg, items };
      };

      const R = staff(rp[i], 'R', rTop, rBot), L = staff(lp[i], 'L', lTop, lBot);
      out += R.svg + L.svg;
      for (const it of R.items) {
        if (!it.p.first) continue;
        const mx = it.x + 6;
        const top = it.notes[it.notes.length - 1];
        if (lyrics && it.p.e.lyric) out += text(mx, lyricY, it.p.e.lyric, 'lyric');
        if (letters) out += text(mx, letterY, it.notes.map((n) => labelName(n.midi, flats)).join('/'), 'letter R');
        if (fingers) {
          const stemTop = it.up && it.p.head !== 'whole' ? (it.beamY ?? top.y - 33) : top.y;
          out += text(mx, Math.min(stemTop - 6, rTop - 5), it.notes.map((n) => n.finger).reverse().join(' '), 'finger');
        }
      }
      arr.chords.forEach((c, ci) => {
        const here = c.start >= b.start - EPS && c.start < b.start + b.dur - EPS;
        const carried = i === sys[0] && !here && c.start < b.start && (!arr.chords[ci + 1] || arr.chords[ci + 1].start > b.start + EPS);
        if (!here && !carried) return;
        const px = carried ? x + 20 : xAt(c.start) + 6;
        out += text(px, chordY, c.name, 'chord');
        if (extras && arr.level === 'hard' && here) out += glyph('ped', px + 14, chordY + 1, 0.55);
      });
      x += w;
      out += line(x, rTop, x, lBot);
    });
    y = sysBottom + 6;
  });

  const height = y + 4;
  const svg = `<svg class="sheet" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">${out}</svg>`;
  return { svg, anchors, barBoxes, height };
}
