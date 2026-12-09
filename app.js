import { LIBRARY } from './songs.js';
import { parseSong, songToText, arrange, steps, bars, barLength, defaultTranspose, keyName, noteName, labelName, setSwara, fullName, pc } from './music.js';
import { importFile } from './importers.js';
import { searchOnline, fetchSong } from './search.js';
import { renderSheet } from './sheet.js';
import { openListen } from './listen.js';
import { Keyboard, keyGeometry, isBlack } from './keyboard.js';
import { audio, now, playNote, click, silence, Listener } from './audio.js';
import { Matcher } from './matcher.js';
import { LESSONS } from './lessons.js';
import { state, save, me, today, streak, addPractice } from './store.js';

const $ = (s) => document.querySelector(s);
const el = (tag, props = {}, ...kids) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids.filter((k) => k !== null && k !== undefined && k !== false));
  return e;
};
const button = (label, onclick, cls = '') => el('button', { textContent: label, onclick, className: cls });

const listener = new Listener();
let song, arr, rendered, songId = state.last;
const ui = { mode: 'wait', hand: 'right', speed: 80, loop: null, view: 'sheet', transpose: null, letters: null };
let run = null;                // the practice session in progress
let drill = null;              // lesson drill in progress
let resetSessionOnClose = false;

const keyboard = new Keyboard($('#keyboard'), onKey);

// ---------- songs ----------
const allSongs = () => [
  ...LIBRARY.map((s) => ({ ...s, own: false })),
  ...state.songs.map((s) => ({ ...s, own: true, emoji: '🎼' })),
];

function loadSong(id) {
  pause();
  session = null;
  const entry = allSongs().find((s) => s.id === id) || allSongs()[0];
  songId = entry.id; state.last = songId; save();
  song = parseSong(entry.text);
  ui.loop = null; ui.picking = false; ui.transpose = null;
  rebuild();
  $('#sheetWrap').scrollTop = 0;
  if (savedPos() !== null) showPlace();
}

function rebuild() {
  const level = me().level;
  arr = arrange(song, level, ui.transpose ?? defaultTranspose(song, level));
  keyboard.flats = arr.flats;
  setSwara(arr.swara ? arr.key.tonic : null);
  render();
  showPlace(false);
}

function render() {
  const wrap = $('#sheet');
  const width = Math.max(640, Math.min(1180, $('#sheetWrap').clientWidth - 8));
  const letters = ui.letters ?? arr.level !== 'hard';
  rendered = renderSheet(arr, { width, letters, fingers: arr.level !== 'hard', lyrics: true });
  wrap.innerHTML = rendered.svg;                       // renderSheet escapes all song text
  const head = $('#sheetHead');
  head.replaceChildren(el('h1', { textContent: arr.title }),
    el('p', { textContent: `${{ easy: 'Easy', medium: 'Medium', hard: 'Hard' }[arr.level]} arrangement · ${keyName(arr.key)} · ${arr.time[0]}/${arr.time[1]} · ♩ = ${arr.tempo}` }),
    arr.source ? el('p', { className: 'source', textContent: `Source: ${arr.source}` }) : '');
  updateFav();
  $('#songBtn').textContent = '♫  ' + arr.title;
  markBars();
}

function markBars() {
  const weak = me().weak[`${songId}.${arr.level}`] || [];
  document.querySelectorAll('.barbox').forEach((r) => {
    const i = +r.dataset.bar;
    r.classList.toggle('loop', !!ui.loop && i >= ui.loop[0] && i <= ui.loop[1]);
    r.classList.toggle('weak', weak.includes(i));
  });
  const n = arr.pickup ? 0 : 1;
  $('#loopLabel').textContent = ui.loop ? `Bars ${ui.loop[0] + n}–${ui.loop[1] + n}` : 'Loop';
  $('#loopBtn').classList.toggle('on', !!(ui.loop || ui.picking));
}

const currentSteps = () => steps(arr, ui.hand, ui.loop ? ui.loop[0] : 0, ui.loop ? ui.loop[1] : Infinity);

function paint(cls, notes) {
  for (const n of notes) {
    document.querySelectorAll(`.note[data-h="${n.hand}"][data-i="${n.index}"]`).forEach((g) => {
      g.classList.remove('now', 'done', 'miss');
      if (cls) g.classList.add(cls);
    });
  }
}
const clearPaint = () => document.querySelectorAll('.note').forEach((g) => g.classList.remove('now', 'done', 'miss'));

function follow(step) {
  const n = step.notes[0];
  const a = rendered.anchors[n.hand][n.index];
  if (!a) return;
  const svg = $('#sheet svg'), wrap = $('#sheetWrap');
  const k = svg.clientWidth / +svg.getAttribute('width');
  const top = svg.offsetTop + a.y * k - 12, bottom = svg.offsetTop + a.bottom * k + 40;
  if (top < wrap.scrollTop || bottom > wrap.scrollTop + wrap.clientHeight) wrap.scrollTo({ top, behavior: 'smooth' });
}

function coach(msg, cls = '') { const c = $('#coach'); c.textContent = msg; c.className = cls; }

const stepText = (s) => {
  const part = (h, label) => {
    const n = s.notes.filter((x) => x.hand === h);
    if (!n.length) return '';
    const f = n.length === 1 && n[0].finger ? ` (finger ${n[0].finger})` : '';
    return `${label}: ${n.map((x) => labelName(x.midi, arr.flats)).join(' + ')}${f}`;
  };
  return [part('L', 'Left'), part('R', 'Right')].filter(Boolean).join('   ');
};

// ---------- practice ----------
// Position is remembered per player, song and level, so Pause → Resume carries on.
let session = null;            // results of the current attempt, by step index
const EPS = 1e-6;
const posKey = () => `${songId}.${arr.level}`;
const savedPos = () => me().pos?.[posKey()] ?? null;
function setPos(beat) {
  me().pos = me().pos || {};
  if (beat === null) delete me().pos[posKey()]; else me().pos[posKey()] = beat;
  save();
}
function indexAt(list) {
  const p = savedPos();
  if (p === null) return 0;
  const i = list.findIndex((s) => s.start >= p - EPS);
  return i < 0 ? 0 : i;
}
function getSession() {
  const key = [posKey(), ui.hand, ui.mode, ui.loop?.join('-'), arr.transpose].join('|');
  if (session?.key !== key) session = { key, results: new Map() };
  return session;
}
const resetSession = () => { session = null; };

// Redraw colours, keyboard and labels for the place we are at.
function showPlace(scroll = true) {
  const list = currentSteps();
  clearPaint();
  const i = indexAt(list);
  if (session) for (const [k, good] of session.results) if (list[k] && k < i) paint(good ? 'done' : 'miss', list[k].notes);
  const s = list[i];
  keyboard.show(s ? s.notes : []);
  if (s && savedPos() !== null) paint('now', s.notes);
  if (s && scroll) { if (i === 0) $('#sheetWrap').scrollTo({ top: 0 }); else follow(s); }
  drawFalling(s ? s.start : 0);
  updateTransport(i, list.length);
}

function updateTransport(i, total) {
  const resume = !run && savedPos() !== null && i > 0;
  $('#go').classList.toggle('playing', !!run);
  $('#goLabel').textContent = run ? 'Pause' : resume ? 'Resume' : 'Play';
  $('#posLabel').textContent = total ? `Note ${Math.min(i + 1, total)} of ${total}` : '';
  $('#progressLine').style.width = total ? (i / total) * 100 + '%' : '0';
}

async function start() {
  if (run) return pause();
  audio();
  const full = currentSteps();
  if (!full.length) return coach('Nothing to play for this hand in these bars.', 'bad');
  const offset = indexAt(full);
  const sess = getSession();
  for (const k of [...sess.results.keys()]) if (k >= offset) sess.results.delete(k);
  run = { mode: ui.mode, list: full.slice(offset), offset, total: full.length, i: 0, started: Date.now(), timers: [], raf: 0 };
  showPlace();
  keepAwake(true);
  if (ui.mode === 'listen') { listener.stop(); updateTransport(offset, full.length); schedule(false); return; }
  updateTransport(offset, full.length);
  const mine = run;
  try {
    await listener.start();
  } catch (e) {
    const denied = e.name === 'NotAllowedError';
    coach(denied ? 'Microphone is blocked. Allow it in iPad Settings, or tap the keys on screen.' : `${e.message} Tap the keys on screen instead.`, 'bad');
  }
  if (run !== mine) return;
  listener.sensitivity = state.settings.sensitivity;
  run.matcher = new Matcher({ anyOctave: state.settings.anyOctave });
  listener.onFrame = onFrame;
  if (ui.mode === 'wait') showStep();
  else schedule(true);
}

// Stop the engine; returns the finished run.
function halt() {
  const r = run; run = null;
  r.timers.forEach(clearTimeout);
  cancelAnimationFrame(r.raf);
  silence();
  listener.onFrame = null; listener.expect = []; listener.stop();
  keepAwake(false);
  const secs = Math.round((Date.now() - r.started) / 1000);
  if (secs >= 5) addPractice(Math.min(secs, 1800));
  updateHeader();
  return r;
}

function pause() {
  if (!run) return;
  // where to carry on: the note being waited for, sounding, or not yet judged
  let k = run.i;
  if (run.mode === 'listen') k = Math.max(0, run.cursor ?? 0);
  else if (run.mode === 'along') { const u = run.judged ? run.judged.indexOf(false) : 0; k = u < 0 ? run.list.length - 1 : u; }
  const step = run.list[k];
  const atStart = run.offset + k === 0;
  halt();
  setPos(atStart ? null : step.start);
  coach('');
  showPlace();
}

function finish() {
  const r = halt();
  setPos(null);
  if (r.mode !== 'listen') summary(r);
  else { coach(''); showPlace(); }
  updateTransport(0, r.total);
}

function startOver() {
  const playing = !!run;
  if (playing) halt();
  setPos(null);
  resetSession();
  coach('');
  showPlace();
  $('#sheetWrap').scrollTo({ top: 0, behavior: 'smooth' });
  if (playing) start();
}

// Move one note back or forward without scoring it.
function stepBy(d) {
  if (run && run.mode !== 'wait') pause();
  const list = currentSteps();
  if (!list.length) return;
  const at = run ? run.offset + run.i : indexAt(list);
  const i = Math.max(0, Math.min(list.length - 1, at + d));
  setPos(i === 0 ? null : list[i].start);
  if (run) {                       // keep the microphone open and just move on
    run.list = list; run.offset = 0; run.i = i;
    clearPaint();
    if (run.matcher) showStep();
    return;
  }
  showPlace();
  const s = list[i];
  coach(stepText(s));
  if (!listener.active) s.notes.forEach((n) => playNote(n.midi, now(), 0.6, 0.18));
}

function showStep() {
  const s = run.list[run.i];
  paint('now', s.notes);
  keyboard.show(s.notes);
  follow(s);
  drawFalling(s.start);
  coach(stepText(s));
  setPos(run.offset + run.i === 0 ? null : s.start);
  updateTransport(run.offset + run.i, run.total);
  const mids = [...new Set(s.notes.map((n) => n.midi))];
  run.matcher.set(mids);
  listener.expect = mids;
  run.tapped = new Set();
  run.mistook = false;
}

function advance() {
  const s = run.list[run.i];
  paint('done', s.notes);
  s.notes.forEach((n) => keyboard.flash(n.midi, 'hit'));
  getSession().results.set(run.offset + run.i, !run.mistook);
  run.i++;
  if (run.i >= run.list.length) return finish();
  showStep();
}

function mistake(midi) {
  const s = run.list[run.i];
  run.mistook = true;
  keyboard.flash(midi, 'wrong', 600);
  const want = s.notes[0].midi;
  const dir = midi < want ? 'higher (right)' : 'lower (left)';
  const hint = pc(midi) === pc(want) ? `right letter, go an octave ${midi < want ? 'higher' : 'lower'}` : `go ${dir}`;
  coach(`That was ${labelName(midi, arr.flats)}. You need ${arr.swara ? labelName(want, arr.flats) : fullName(want, arr.flats)}: ${hint}`, 'bad');
}

function onFrame(f) {
  if (!run) return;
  if (run.mode === 'wait') {
    const r = run.matcher.feed(f);
    if (r === 'hit') advance();
    else if (r) mistake(r.wrong);
  } else if (run.mode === 'along') judge(f);
}

// A key tapped on the screen (also lets you practise away from the keyboard).
function onKey(midi) {
  audio();
  if (!listener.active) playNote(midi, now(), 0.7);
  if (drill) return drill.tap(midi);
  if (!run || run.mode !== 'wait' || !run.tapped) return;
  const s = run.list[run.i];
  const hit = s.notes.find((n) => n.midi === midi);
  if (!hit) return mistake(midi);
  run.tapped.add(midi);
  keyboard.flash(midi, 'hit');
  if (s.notes.every((n) => run.tapped.has(n.midi))) advance();
}

// Listen and Play along: everything runs on the audio clock.
function schedule(listening) {
  const spb = 60 / (arr.tempo * (ui.speed / 100));
  const first = run.list[0].start;
  const barList = bars(arr);
  const loopEnd = ui.loop ? barList[ui.loop[1]] : barList[barList.length - 1];
  const end = loopEnd.start + loopEnd.dur;
  const countIn = listening ? barLength(arr.time) : 0.5;
  const t0 = now() + 0.15 + countIn * spb;
  const at = (beat) => t0 + (beat - first) * spb;
  Object.assign(run, { at, end, spb, first, judged: run.list.map(() => false), cursor: -1, matcher: listening ? run.matcher : null });
  const beatLen = 4 / arr.time[1];
  if (listening) for (let b = 0; b < countIn - 1e-6; b += beatLen) click(t0 - (countIn - b) * spb, b === 0);

  // schedule sound and clicks a little ahead of time
  let ni = 0, beat = first;
  const pump = () => {
    if (!run) return;
    const horizon = now() + 0.4;
    if (!listening) {
      while (ni < run.list.length && at(run.list[ni].start) < horizon) {
        const s = run.list[ni++];
        s.notes.forEach((n) => playNote(n.midi, at(s.start), n.dur * spb * 0.95, n.hand === 'L' ? 0.14 : 0.24));
      }
    }
    while (state.settings.metronome && beat < end - 1e-6 && at(beat) < horizon) {
      click(at(beat), Math.abs((beat - arr.pickup) % barLength(arr.time)) < 1e-6);
      beat += beatLen;
    }
    run.timers.push(setTimeout(pump, 100));
  };
  pump();

  const frame = () => {
    if (!run) return;
    const t = now();
    const pos = first + (t - t0) / spb;
    drawFalling(pos);
    if (pos < first) coach(`Get ready… ${Math.ceil((first - pos) / beatLen)}`);
    let i = run.cursor;
    while (i + 1 < run.list.length && run.list[i + 1].start <= pos + 1e-6) i++;
    if (i !== run.cursor) {
      if (run.cursor >= 0 && !listening) paint(null, run.list[run.cursor].notes);
      run.cursor = i;
      const s = run.list[i];
      updateTransport(run.offset + i, run.total);
      if (!run.judged[i]) paint('now', s.notes);
      keyboard.show(s.notes);
      follow(s);
      coach(listening ? stepText(s) : '');
    }
    if (listening) {
      // anything not played in time is marked as missed
      run.list.forEach((s, k) => {
        if (!run.judged[k] && pos > s.start + 0.45 / spb) {
          run.judged[k] = true; getSession().results.set(run.offset + k, false);
          paint('miss', s.notes);
        }
      });
    }
    if (pos >= end + (listening ? 0.5 / spb : 0)) return finish();
    run.raf = requestAnimationFrame(frame);
  };
  run.raf = requestAnimationFrame(frame);
}

function judge(f) {
  if (!run.at) return;
  const window = 0.35;
  // the earliest unplayed step inside the timing window
  const k = run.list.findIndex((s, i) => !run.judged[i] && Math.abs(f.time - 0.08 - run.at(s.start)) <= window);
  if (k < 0) return;
  const mids = [...new Set(run.list[k].notes.map((n) => n.midi))];
  if (run.target !== k) { run.target = k; run.matcher.set(mids); listener.expect = mids; return; }
  if (run.matcher.feed(f) === 'hit') {
    run.judged[k] = true; getSession().results.set(run.offset + k, true);
    paint('done', run.list[k].notes);
    run.list[k].notes.forEach((n) => keyboard.flash(n.midi, 'hit', 250));
  }
}

function summary(r) {
  const list = currentSteps();
  const results = getSession().results;
  const hits = [...results.values()].filter(Boolean).length;
  const tried = results.size || 1;
  const score = Math.round((hits / tried) * 100);
  const stars = score >= 90 ? 3 : score >= 70 ? 2 : score >= 40 ? 1 : 0;
  const id = `${songId}.${arr.level}`;
  const full = !ui.loop && ui.hand !== 'left' && results.size === list.length;   // no skipped notes
  if (full) me().stars[id] = Math.max(me().stars[id] || 0, stars);
  const weak = [...new Set([...results].filter(([, good]) => !good).map(([k]) => list[k].bar))].sort((a, b) => a - b);
  me().weak[id] = weak;
  save();
  markBars();
  coach('');
  const n = arr.pickup ? 0 : 1;
  const body = [
    el('h2', { textContent: score >= 90 ? 'Brilliant!' : score >= 70 ? 'Well done!' : score >= 40 ? 'Good start' : 'Keep going' }),
    el('div', { className: 'big', textContent: '★'.repeat(stars) + '☆'.repeat(3 - stars) }),
    el('p', { textContent: `${hits} of ${tried} steps ${r.mode === 'wait' ? 'right first time' : 'played on time'} (${score}%).` }),
    weak.length ? el('p', { textContent: `Bars to practise again: ${weak.map((b) => b + n).join(', ')} (shaded red on the sheet).` }) : el('p', { textContent: 'No weak bars this time.' }),
  ];
  const actions = el('div', { className: 'actions' });
  if (weak.length) actions.append(button('Loop the hardest part', () => {
    ui.loop = [weak[0], Math.min(weak[0] + 1, bars(arr).length - 1)];
    ui.picking = true;
    resetSession(); setPos(null); closeModal(); markBars(); showPlace();
  }, 'primary'));
  actions.append(button('Play again', () => { resetSession(); closeModal(); showPlace(); start(); }));
  resetSessionOnClose = true;
  open(...body, actions);
}

let lock = null;
async function keepAwake(on) {
  try {
    if (on) lock = await navigator.wakeLock?.request('screen');
    else { await lock?.release(); lock = null; }
  } catch { /* not supported */ }
}

// ---------- falling notes ----------
function drawFalling(pos) {
  const c = $('#falling');
  if (c.hidden) return;
  const dpr = window.devicePixelRatio || 1, W = c.clientWidth, H = c.clientHeight;
  if (c.width !== Math.round(W * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
  const g = c.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, W, H);
  // line the lanes up with the keyboard below
  const kb = $('#keyboard').getBoundingClientRect(), me_ = c.getBoundingClientRect();
  const x0 = kb.left - me_.left, kw = kb.width;
  g.fillStyle = 'rgba(255,255,255,.07)';
  for (let m = 36; m <= 96; m += 12) g.fillRect(x0 + keyGeometry(m).x * kw, 0, 1, H);
  const beats = 6, py = H / beats;
  for (const s of currentSteps()) {
    for (const n of s.notes) {
      const bottom = H - (s.start - pos) * py, h = Math.max(12, n.dur * py - 3);
      if (bottom < 0 || bottom - h > H) continue;
      const k = keyGeometry(n.midi);
      g.fillStyle = n.hand === 'R' ? (isBlack(n.midi) ? '#5b73d6' : '#8aa2ff') : (isBlack(n.midi) ? '#c58a22' : '#f2b544');
      g.beginPath();
      g.roundRect(x0 + k.x * kw + 1, bottom - h, k.w * kw - 2, h, 5);
      g.fill();
      g.fillStyle = '#10121a'; g.font = '700 11px -apple-system, sans-serif'; g.textAlign = 'center';
      g.fillText(labelName(n.midi, arr.flats), x0 + (k.x + k.w / 2) * kw, bottom - 4);
    }
  }
  g.fillStyle = '#fff'; g.fillRect(0, H - 2, W, 2);
}

// ---------- sheets (modals) ----------
function open(...nodes) {
  $('#sheetModal').classList.remove('drill');
  $('#modalBody').replaceChildren(...nodes.filter(Boolean));
  $('#sheetModal').hidden = false;
  $('#sheetModal section').scrollTop = 0;
}
function closeModal() {
  $('#sheetModal').hidden = true;
  if (drill) { drill = null; }
  if (resetSessionOnClose) { resetSessionOnClose = false; resetSession(); }
  if (!run) { listener.onFrame = null; listener.stop(); showPlace(false); }
}
$('#sheetModal .close').onclick = closeModal;
$('#sheetModal .scrim').onclick = closeModal;

// ---------- favourites and song search ----------
const favs = () => (me().favs = me().favs || []);
const isFav = (id) => favs().includes(id);
function toggleFav(id) {
  const i = favs().indexOf(id);
  if (i >= 0) favs().splice(i, 1); else favs().push(id);
  save();
  updateFav();
}
function updateFav() {
  const on = isFav(songId);
  $('#favBtn').textContent = on ? '★' : '☆';
  $('#favBtn').setAttribute('aria-pressed', on);
  $('#favBtn').setAttribute('aria-label', on ? 'Remove from favourites' : 'Add to favourites');
}

function tile(s, redraw) {
  const stars = '★'.repeat(me().stars[`${s.id}.${me().level}`] || 0);
  const heart = el('button', { className: 'fav' + (isFav(s.id) ? ' on' : ''), textContent: isFav(s.id) ? '★' : '☆',
    onclick: () => { toggleFav(s.id); redraw(); } });
  heart.setAttribute('aria-label', (isFav(s.id) ? 'Remove from' : 'Add to') + ' favourites: ' + s.title);
  return el('div', { className: 'tilewrap' },
    el('button', { className: 'tile', onclick: () => { closeModal(); loadSong(s.id); } },
      el('span', { className: 'emoji', textContent: s.emoji }), el('b', { textContent: s.title }), el('small', { textContent: stars ? `${stars} played` : ' ' })),
    heart);
}

// One search box for the songs on this iPad and the online catalogue.
function songBrowser(autofocus) {
  const input = el('input', { type: 'search', placeholder: 'Type a song name', enterKeyHint: 'search', className: 'search' });
  input.setAttribute('autocorrect', 'off');
  const local = el('div'), online = el('div'), tamil = el('div');
  const isTamil = (t) => /[\u0B80-\u0BFF]|tamil|thamizh|tamizh|carnatic|kollywood|swaram|varisai|geetham|varnam/i.test(t);
  const drawTamil = (term) => tamil.replaceChildren(...(isTamil(term) ? [
    el('h3', { textContent: 'Tamil and Carnatic songs' }),
    el('p', { textContent: 'Film and modern Tamil songs are copyrighted, and the free online catalogue has none. You can still learn any Tamil song here: type it in Sa Ri Ga Ma (swara) notation from your notebook or a music book, or import a MIDI file you have. Notes then show as Sa Ri Ga Ma on the sheet and keyboard.' }),
    el('div', { className: 'actions' },
      button('Type a song in Sa Ri Ga Ma', () => { closeModal(); addSong(null, SWARA_TEMPLATE); }, 'primary'),
      button('Learn from YouTube', () => fromYoutube(input.value.trim())))] : []));
  let timer = 0, abort = null;

  const drawLocal = () => {
    const term = input.value.trim().toLowerCase();
    drawTamil(term);
    const songs = allSongs().map((s) => ({ ...s, title: parseSong(s.text).title })).filter((s) => `${s.title} ${s.tags || ''}`.toLowerCase().includes(term));
    const block = (name, list) => (list.length ? [el('h3', { textContent: name }), el('div', { className: 'grid' }, ...list.map((s) => tile(s, drawLocal)))] : []);
    local.replaceChildren(
      ...block(`★ ${me().name}'s favourites`, songs.filter((s) => isFav(s.id))),
      ...block('Your songs', songs.filter((s) => s.own && !isFav(s.id))),
      ...block('Built in', songs.filter((s) => !s.own && !isFav(s.id))),
      ...(songs.length ? [] : [el('p', { textContent: 'Not on this iPad yet. See the online results below.' })]));
  };

  const add = async (r, btn, fav) => {
    btn.textContent = 'Getting notes…';
    try {
      const song = await fetchSong(r);
      const text = songToText(song);
      if (!parseSong(text).notes.length) throw new Error('No playable notes in this file.');
      let entry = state.songs.find((x) => x.url === r.url);
      if (!entry) { entry = { id: 'u' + Date.now().toString(36), text, url: r.url }; state.songs.push(entry); }
      if (fav && !isFav(entry.id)) favs().push(entry.id);
      save(); closeModal(); loadSong(entry.id);
      coach('Online versions vary in quality. Tap Listen first to check it.');
    } catch (e) {
      btn.textContent = 'Failed';
      online.prepend(el('p', { className: 'error', textContent: e.message }));
    }
  };

  const searchWeb = async () => {
    const term = input.value.trim();
    abort?.abort();
    if (term.length < 3) { online.replaceChildren(); return; }
    abort = new AbortController();
    online.replaceChildren(el('h3', { textContent: 'Online' }), el('p', { textContent: 'Searching…' }));
    try {
      const results = await searchOnline(term, abort.signal);
      const rows = results.map((r) => {
        const play = el('button', { textContent: 'Add', onclick: () => add(r, play, false) });
        const fav = el('button', { className: 'primary', textContent: '★ Add', onclick: () => add(r, fav, true) });
        fav.setAttribute('aria-label', 'Add to favourites: ' + r.title);
        return el('div', { className: 'row' }, el('span', {}, el('b', { textContent: r.title }), el('br'), el('small', { textContent: [r.license, r.artist].filter(Boolean).join(' · ') })),
          el('span', { className: 'pair' }, play, fav));
      });
      online.replaceChildren(el('h3', { textContent: 'Online: free music from Wikimedia Commons' }),
        rows.length ? el('div', { className: 'group' }, ...rows)
          : el('p', { textContent: 'Nothing found. Try the original or German title. Newer copyrighted songs are not in this catalogue: import a MIDI or MusicXML file you have.' }));
    } catch (e) {
      if (e.name === 'AbortError') return;
      online.replaceChildren(el('h3', { textContent: 'Online' }), el('p', { className: 'error', textContent: navigator.onLine ? e.message : 'You are offline. Online search needs internet.' }));
    }
  };

  input.oninput = () => { drawLocal(); clearTimeout(timer); timer = setTimeout(searchWeb, 600); };
  input.onkeydown = (e) => { if (e.key === 'Enter') { clearTimeout(timer); input.blur(); searchWeb(); } };
  drawLocal();
  if (autofocus) setTimeout(() => input.focus(), 50);
  return [input, tamil, local, online];
}

function library() {
  pause();
  open(el('h2', { textContent: 'Songs' }),
    ...songBrowser(false),
    el('div', { className: 'actions' }, button('＋ Add a song', () => addSong(), 'primary'), button('▶ Learn from YouTube', () => fromYoutube())));
}

const fromYoutube = (term = '') => openListen({
  el, button, open, listener, isOpen: () => !$('#sheetModal').hidden,
  onText: (text) => { closeModal(); addSong(null, text); },
}, term);

const SWARA_TEMPLATE = `title: My Tamil song
notation: swara
raga: shankarabharanam
sa: C
time: 4/4
tempo: 80

S R G M | P D N S' |
L: ஸ ரி க ம ப த நி ஸ
`;

const TEMPLATE = `title: My song
key: C
time: 4/4
tempo: 100

[C] G4 E5 D5 C5 | G4:3 G4:.5 G4:.5 |
L: Dash- ing through the snow, in a
`;

function addSong(existing, template) {
  const area = el('textarea', { value: existing ? existing.text : template || TEMPLATE, spellcheck: false, autocapitalize: 'off' });
  area.setAttribute('autocorrect', 'off');
  const msg = el('p', { className: 'error' });
  const file = el('input', { type: 'file', accept: '.mid,.midi,.xml,.musicxml,.mxl,audio/midi' });
  file.hidden = true;
  file.onchange = async () => {
    try {
      const s = await importFile(file.files[0]);
      area.value = songToText(s);
      msg.textContent = s.errors.join(' ') || 'Imported. Check the notes below, then save.';
    } catch (e) { msg.textContent = e.message; }
    file.value = '';
  };
  const saveIt = () => {
    const s = parseSong(area.value);
    if (s.errors.length) { msg.textContent = s.errors.slice(0, 4).join(' · '); return; }
    if (!s.notes.length) { msg.textContent = 'Add at least one note.'; return; }
    const id = existing?.id || 'u' + Date.now().toString(36);
    const i = state.songs.findIndex((x) => x.id === id);
    if (i >= 0) state.songs[i] = { ...state.songs[i], text: area.value }; else state.songs.push({ id, text: area.value });
    save(); closeModal(); loadSong(id);
  };
  const actions = el('div', { className: 'actions' }, button('Save and play', saveIt, 'primary'),
    button('Import MIDI or MusicXML file', () => file.click()),
    existing ? null : button('Learn from YouTube', () => fromYoutube()),
    existing ? null : button('Tamil / Carnatic template', () => { area.value = SWARA_TEMPLATE; msg.textContent = ''; }));
  if (existing) actions.append(button('Delete song', () => {
    open(el('h2', { textContent: 'Delete this song?' }), el('div', { className: 'actions' },
      button('Cancel', closeModal),
      button('Delete', () => { state.songs = state.songs.filter((x) => x.id !== existing.id); state.players.forEach((pl) => { pl.favs = (pl.favs || []).filter((x) => x !== existing.id); }); save(); closeModal(); loadSong('jingle'); }, 'danger')));
  }, 'danger'));
  open(el('h2', { textContent: existing ? 'Edit song' : 'Add a song' }),
    ...(existing ? [] : [el('p', { textContent: 'Search by name, then tap ★ Add to keep it in your favourites.' }), ...songBrowser(true),
      el('h3', { textContent: 'Or type the notes, or import a file' })]),
    area, msg, actions, file,
    el('h3', { textContent: 'How to type' }),
    el('p', { textContent: 'Notes: C D E F G A B, with # or b. Add the octave if you like (C4 is middle C). Length in beats after a colon: G:2 is a half note, G:.5 an eighth. r is a rest. Chords go in [ ]. A line starting L: puts words under the notes above it. If you leave out chords, the app chooses them.' }),
    el('h3', { textContent: 'Tamil and Carnatic (Sa Ri Ga Ma)' }),
    el('p', { textContent: 'Start with the line notation: swara and sa: C (the key of Sa). Write S R G M P D N. Add a number for the variant: R1 R2, G2 G3, M1 M2, D1 D2, N2 N3; without a number the raga line decides (default Shankarabharanam, like C major). S\' is the higher Sa, .S the lower. A comma holds the last note one more beat, a dash is a rest, :2 makes a note two beats. Put Tamil or English words on an L: line.' }));
}

function settings() {
  pause();
  const p = me(), s = state.settings;
  const name = el('input', { type: 'text', value: p.name, maxLength: 20, onchange: () => { p.name = name.value.trim() || p.name; save(); updateHeader(); } });
  const sens = el('input', { type: 'range', min: 0.5, max: 2.5, step: 0.1, value: s.sensitivity, oninput: () => { s.sensitivity = +sens.value; listener.sensitivity = s.sensitivity; save(); } });
  const check = (label, key) => {
    const box = el('input', { type: 'checkbox', checked: s[key], onchange: () => { s[key] = box.checked; save(); } });
    return el('label', { className: 'row' }, el('span', { textContent: label }), box);
  };
  const trans = el('select', { onchange: () => { ui.transpose = +trans.value; rebuild(); } });
  for (let t = -6; t <= 6; t++) {
    const tonic = pc(song.key.tonic + t);
    trans.append(el('option', { value: t, textContent: `${noteName(tonic)}${song.key.minor ? ' minor' : ' major'} (${t > 0 ? '+' : ''}${t})`, selected: t === arr.transpose }));
  }
  const own = allSongs().find((x) => x.id === songId && x.own);
  open(el('h2', { textContent: 'Settings' }),
    el('div', { className: 'group' }, el('label', { className: 'row' }, el('span', { textContent: 'Player name' }), name)),
    el('h3', { textContent: 'This song' }),
    el('div', { className: 'group' }, el('label', { className: 'row' }, el('span', { textContent: 'Key' }), trans)),
    el('div', { className: 'actions' },
      button((ui.letters ?? arr.level !== 'hard') ? 'Hide note letters' : 'Show note letters', () => { ui.letters = !(ui.letters ?? arr.level !== 'hard'); render(); closeModal(); }),
      button('Print or save as PDF', () => { closeModal(); setTimeout(() => window.print(), 100); }),
      own ? button('Edit song', () => addSong(own)) : null),
    el('h3', { textContent: 'Listening' }),
    el('div', { className: 'group' },
      el('label', { className: 'row' }, el('span', { textContent: 'Microphone sensitivity' }), sens),
      check('Accept the right letter in any octave', 'anyOctave'),
      check('Metronome click', 'metronome')),
    el('div', { className: 'actions' }, button('Microphone check', micCheck, 'primary')));
}

async function micCheck() {
  const big = el('div', { className: 'big', textContent: '–' });
  const info = el('p', { textContent: 'Press middle C on your keyboard. You should see C4.' });
  const bar = el('i');
  open(el('h2', { textContent: 'Microphone check' }), info, big, el('div', { className: 'meter' }, bar));
  try { await listener.start(); } catch (e) { info.textContent = e.name === 'NotAllowedError' ? 'Microphone is blocked. Allow it in iPad Settings → Apps → Safari → Microphone.' : e.message; return; }
  listener.sensitivity = state.settings.sensitivity;
  listener.expect = [];
  listener.onFrame = (f) => {
    bar.style.width = Math.min(100, f.level * 600) + '%';
    if (f.midi !== null) {
      big.textContent = fullName(f.midi);
      info.textContent = f.midi === 60 ? 'Perfect: that is middle C.' : `Heard ${fullName(f.midi)} (${f.cents > 0 ? '+' : ''}${f.cents} cents). Middle C should read C4.`;
    }
  };
}

function lessons() {
  pause();
  const row = (l) => el('button', { className: 'row', onclick: () => lesson(l) },
    el('span', {}, el('b', { textContent: l.title }), el('br'), el('small', { textContent: l.who })),
    el('span', { textContent: me().lessons[l.id] ? '✓' : '›' }));
  open(el('h2', { textContent: 'Lessons' }), el('div', { className: 'group' }, ...LESSONS.map(row)));
}

function lesson(l) {
  const done = () => { me().lessons[l.id] = true; save(); };
  const status = el('div', { className: 'big' });
  const hint = el('p');
  const body = [el('h2', { textContent: l.title }), ...l.body.map((t) => el('p', { textContent: t }))];
  const actions = el('div', { className: 'actions' }, button('‹ All lessons', () => { drill = null; listener.stop(); lessons(); }));
  if (!l.drill) {
    actions.append(button('Done', () => { done(); lessons(); }, 'primary'));
    return open(...body, actions);
  }
  actions.append(button('Start exercise', async () => {
    audio();
    const matcher = new Matcher({ anyOctave: state.settings.anyOctave });
    let i = 0, tapped = new Set();
    const want = () => [].concat(l.drill[i]);
    const show = () => {
      status.textContent = want().map((m) => noteName(m)).join(' + ');
      hint.textContent = `${i + 1} of ${l.drill.length}: play ${want().map((m) => fullName(m)).join(' + ')} on your keyboard (or tap it below).`;
      matcher.set(want()); listener.expect = want(); tapped = new Set();
      keyboard.show(want().map((m) => ({ midi: m, hand: m < 60 ? 'L' : 'R' })), false);
    };
    const next = () => {
      if (++i >= l.drill.length) {
        done(); drill = null; listener.onFrame = null; listener.stop(); keyboard.clear();
        status.textContent = '★'; hint.textContent = 'Lesson complete!'; addPractice(60); updateHeader();
      } else show();
    };
    drill = { tap: (m) => { if (!want().includes(m)) return; tapped.add(m); if (want().every((x) => tapped.has(x))) next(); } };
    // shrink the sheet so the keyboard stays visible during the exercise
    $('#sheetModal').classList.add('drill');
    show();
    status.scrollIntoView({ block: 'center' });
    try { await listener.start(); } catch { hint.textContent += ' (Microphone unavailable.)'; return; }
    listener.sensitivity = state.settings.sensitivity;
    listener.onFrame = (f) => { if (drill && matcher.feed(f) === 'hit') next(); };
  }, 'primary'));
  open(...body, actions, status, hint);
}

function progress() {
  pause();
  const p = me();
  const days = [...Array(7)].map((_, i) => { const d = new Date(); d.setDate(d.getDate() - 6 + i); return d; });
  const goal = state.settings.goal * 60;
  const stat = (v, l) => el('div', { className: 'stat' }, el('b', { textContent: v }), l);
  const week = el('div', { className: 'week' }, ...days.map((d) => {
    const secs = p.days[today(d)] || 0;
    const bar = el('i'); bar.style.height = Math.min(100, (secs / goal) * 100) + '%';
    return el('div', {}, bar, d.toLocaleDateString('en-GB', { weekday: 'short' }));
  }));
  const totalStars = Object.values(p.stars).reduce((a, b) => a + b, 0);
  const mins = Math.floor((p.days[today()] || 0) / 60);
  const plan = [
    mins >= state.settings.goal ? '✓ Today’s goal reached' : `${state.settings.goal - mins} min left today`,
    '1. Warm up: one lesson exercise (2 min)',
    `2. “Wait for me”, one hand at a time, on ${arr.title} (5 min)`,
    '3. “Play along” at 70% speed, then raise the speed (3 min)',
  ];
  open(el('h2', { textContent: `${p.emoji} ${p.name}` }),
    el('div', { className: 'stats' }, stat(streak(), 'day streak'), stat(mins, 'minutes today'), stat(totalStars, 'stars')),
    el('h3', { textContent: `Last 7 days (full bar = ${state.settings.goal} min)` }), week,
    el('h3', { textContent: '10-minute plan' }), ...plan.map((t) => el('p', { textContent: t })));
}

// ---------- header and controls ----------
function updateHeader() {
  const p = me();
  $('#player').textContent = `${p.emoji} ${p.name}`;
  $('#streak').textContent = streak() ? `${streak()} day streak` : 'Progress';
  document.querySelectorAll('#levels button').forEach((b) => b.classList.toggle('on', b.dataset.level === p.level));
  document.querySelectorAll('#modes button').forEach((b) => b.classList.toggle('on', b.dataset.mode === ui.mode));
  document.querySelectorAll('#hands button').forEach((b) => b.classList.toggle('on', b.dataset.hand === ui.hand));
}

$('#player').onclick = () => { pause(); resetSession(); state.current = 1 - state.current; save(); ui.letters = null; updateHeader(); rebuild(); showPlace(); coach(`${me().name}'s turn`); setTimeout(() => !run && coach(''), 1500); };
$('#songBtn').onclick = library;
$('#songsBtn').onclick = library;
$('#favBtn').onclick = () => { toggleFav(songId); coach(isFav(songId) ? 'Added to favourites' : 'Removed from favourites'); setTimeout(() => !run && coach(''), 1500); };
$('#learnBtn').onclick = lessons;
$('#progressBtn').onclick = progress;
$('#moreBtn').onclick = settings;
$('#go').onclick = () => start();
$('#restartBtn').onclick = startOver;
$('#prevBtn').onclick = () => stepBy(-1);
$('#nextBtn').onclick = () => stepBy(1);
$('#levels').onclick = (e) => { const l = e.target.dataset.level; if (!l) return; pause(); resetSession(); me().level = l; save(); ui.loop = null; ui.picking = false; ui.letters = null; ui.transpose = null; updateHeader(); rebuild(); showPlace(); coach(''); };
$('#modes').onclick = (e) => { const m = e.target.dataset.mode; if (!m) return; pause(); ui.mode = m; updateHeader(); showPlace(); coach({ listen: 'The iPad plays the song for you.', wait: 'Play each note on your Yamaha. I wait until it is right.', along: 'Play with the beat after the count-in.' }[m]); };
$('#hands').onclick = (e) => { const h = e.target.dataset.hand; if (!h) return; pause(); ui.hand = h; updateHeader(); showPlace(); };
$('#speed').oninput = (e) => { pause(); ui.speed = +e.target.value; $('#speedOut').textContent = ui.speed + '%'; };
$('#loopBtn').onclick = () => {
  pause();
  if (ui.loop || ui.picking) { ui.loop = null; ui.picking = false; resetSession(); markBars(); showPlace(false); coach(''); }
  else { ui.picking = true; markBars(); coach('Loop: tap the first bar, then a later bar. Tap Loop again to stop looping.'); }
};
$('#viewBtn').onclick = () => {
  ui.view = ui.view === 'sheet' ? 'falling' : 'sheet';
  $('#falling').hidden = ui.view !== 'falling';
  $('#sheetWrap').style.visibility = ui.view === 'falling' ? 'hidden' : '';
  $('#viewLabel').textContent = ui.view === 'sheet' ? 'Falling' : 'Sheet';
  if (!run) showPlace(false);
};
// Jump to the first note at or after a bar; optionally keep or start playing.
function startFrom(bar, play) {
  const playing = !!run;
  if (playing) halt();
  if (ui.loop && (bar < ui.loop[0] || bar > ui.loop[1])) { ui.loop = null; markBars(); }
  const list = currentSteps();
  const i = list.findIndex((s) => s.bar >= bar);
  if (i < 0) return showPlace(false);
  resetSession();
  setPos(i === 0 ? null : list[i].start);
  showPlace(false);
  if (playing || play) start();
  else coach(`Starting at bar ${list[i].bar + (arr.pickup ? 0 : 1)}. Tap ${i ? 'Resume' : 'Play'}.`);
}

$('#sheet').onclick = (e) => {
  const lineBtn = e.target.closest('[data-line]');
  if (lineBtn) return startFrom(+lineBtn.dataset.line, true);
  const bar = e.target.closest('[data-bar]');
  let i = bar ? +bar.dataset.bar : null;
  if (i === null) {
    // taps land on notes drawn over the bar: find the bar from the position
    const svg = $('#sheet svg').getBoundingClientRect();
    const k = +$('#sheet svg').getAttribute('width') / svg.width;
    const x = (e.clientX - svg.left) * k, y = (e.clientY - svg.top) * k;
    const found = rendered.barBoxes.findIndex((b) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h);
    if (found < 0) return;
    i = found;
  }
  if (!ui.picking) return startFrom(i, false);
  pause();
  if (!ui.loop) ui.loop = [i, i];
  else if (i > ui.loop[1]) ui.loop = [ui.loop[0], i];
  else if (i < ui.loop[0]) ui.loop = [i, ui.loop[1]];
  else ui.loop = [i, i];
  resetSession(); setPos(null); markBars(); showPlace(false);
};

let lastWidth = 0;
new ResizeObserver(() => {
  const w = $('#sheetWrap').clientWidth;
  if (arr && Math.abs(w - lastWidth) > 20) { lastWidth = w; pause(); render(); showPlace(); }
}).observe($('main'));
document.addEventListener('visibilitychange', () => { if (document.hidden) { pause(); if (!$('#sheetModal').hidden) closeModal(); } });

updateHeader();
loadSong(songId);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
