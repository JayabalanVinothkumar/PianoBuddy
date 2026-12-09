// "Learn from YouTube": play a video inside the app, listen through the microphone, write the notes.
import { videoId, createPlayer, PLAYING, clock, parseClock } from './youtube.js';
import { transcribe, toText } from './transcribe.js';
import { noteName } from './music.js';

const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function openListen(d, term = '') {
  const { el, button, open, listener, onText, isOpen } = d;
  const status = el('p', { className: 'hint', textContent: '' });
  const live = el('div', { className: 'livenote', textContent: '' });
  const resultBox = el('div');
  const ytBox = el('div', { className: 'yt', hidden: true });
  const partBox = el('div', { hidden: true });
  let player = null, state = -1, running = false, stopFlag = false, lastT = 0, cur = null, t0 = 0;
  const manual = [];

  const alive = () => isOpen() && ytBox.isConnected;
  const say = (m, bad) => { status.textContent = m; status.className = bad ? 'error' : 'hint'; };

  // ---- find and load a video
  const search = el('input', { type: 'search', className: 'search', placeholder: 'Song name, to look it up on YouTube', value: term, enterKeyHint: 'search' });
  const openYt = () => {
    const q = (search.value.trim() || 'tamil song') + ' song';
    window.open('https://www.youtube.com/results?search_query=' + encodeURIComponent(q), '_blank', 'noopener');
    say('YouTube opened in another tab. Tap Share, then Copy Link, come back here and tap Paste.');
  };
  const link = el('input', { type: 'url', className: 'search', placeholder: 'Paste the YouTube link here', autocapitalize: 'off' });
  link.setAttribute('autocorrect', 'off');
  const load = async () => {
    const id = videoId(link.value);
    if (!id) return say('That does not look like a YouTube link.', true);
    say('Loading the video…');
    try {
      player = await createPlayer(ytBox, id, { onState: (s) => { state = s; } });
      ytBox.hidden = false; partBox.hidden = false;
      say('Press play on the video once to check the sound. Then choose the part to learn.');
    } catch (e) { say(e.message + ' You can still use "Listen to another device" below.', true); }
  };
  const paste = async () => {
    try { link.value = await navigator.clipboard.readText(); load(); } catch { say('Long-press the link box and choose Paste.'); }
  };

  // ---- choose the part
  const startIn = el('input', { type: 'text', className: 'mini', value: '0:00', inputMode: 'numeric' });
  const endIn = el('input', { type: 'text', className: 'mini', value: '0:30', inputMode: 'numeric' });
  const nowBtn = (input) => button('Use now', () => { if (player) input.value = clock(player.getCurrentTime()); });
  const passes = el('select', {}, ...[1, 3, 5].map((n) => el('option', { value: n, textContent: `${n} time${n > 1 ? 's' : ''}`, selected: n === 3 })));

  // ---- listening
  const startMic = async () => {
    await listener.start();
    listener.minF = 110; listener.maxF = 1100;      // a voice or a melody line, not bass or hiss
    listener.onFrame = (f) => {
      lastT = f.time;
      live.textContent = f.midi != null ? noteName(f.midi) : '';
      if (cur) cur.push({ t: f.time - t0, midi: f.midi });
    };
  };
  const stopMic = () => { listener.onFrame = null; listener.minF = 60; listener.maxF = 2200; listener.stop(); live.textContent = ''; cur = null; };
  const until = async (test, maxMs) => {
    const begin = performance.now();
    while (!stopFlag && alive() && performance.now() - begin < maxMs) { if (test()) return true; await sleep(80); }
    return false;
  };

  const listenAll = async () => {
    if (running || !player) return;
    const a = parseClock(startIn.value), b = parseClock(endIn.value), n = +passes.value;
    if (a == null || b == null || b - a < 3 || b - a > 90) return say('Choose a part that is 3 to 90 seconds long, like 0:20 to 0:50.', true);
    running = true; stopFlag = false; resultBox.replaceChildren();
    const got = [];
    try {
      await startMic();
      for (let k = 0; k < n && !stopFlag && alive(); k++) {
        say(`Listening, round ${k + 1} of ${n}. Keep the iPad quiet and the volume up.`);
        cur = null;
        player.seekTo(a, true);
        player.playVideo();
        let ok = await until(() => state === PLAYING, 2500);
        if (!ok && !stopFlag) { say('Tap the play button on the video to start.'); ok = await until(() => state === PLAYING, 60000); }
        if (!ok) break;
        t0 = lastT; cur = [];
        await until(() => player.getCurrentTime() >= b - 0.05, (b - a) * 1000 + 8000);
        got.push(cur); cur = null;
      }
      try { player.pauseVideo(); } catch { /* player gone */ }
    } catch (e) {
      say(e.message || 'The microphone could not be used. Allow it in the iPad settings for this app.', true);
    }
    stopMic(); running = false;
    if (alive() && got.length) show(got);
    else if (alive() && !stopFlag) say('Nothing was recorded.', true);
  };

  // Another device or window plays the song; this listens once for a number of seconds.
  const secs = el('select', {}, ...[20, 30, 45, 60].map((n) => el('option', { value: n, textContent: `${n} seconds`, selected: n === 30 })));
  const manualInfo = el('p', { className: 'hint', textContent: '' });
  const listenOnce = async () => {
    if (running) return;
    running = true; stopFlag = false;
    try {
      await startMic();
      const total = +secs.value;
      cur = []; t0 = lastT;
      for (let s = total; s > 0 && !stopFlag && alive(); s--) { say(`Listening… ${s} s. Start the song now.`); await sleep(1000); }
      if (cur.length) manual.push(cur);
      manualInfo.textContent = `${manual.length} recording${manual.length === 1 ? '' : 's'} so far. Start each one from the same place in the song.`;
      say('Done. Record again for more accuracy, or tap Make notes.');
    } catch (e) { say(e.message || 'The microphone could not be used.', true); }
    stopMic(); running = false;
  };

  // ---- result
  const show = (list) => {
    const res = transcribe(list);
    if (!res.notes.length) {
      resultBox.replaceChildren(el('p', { className: 'error', textContent: 'No clear notes were heard. Turn the volume up, take off headphones, use a quiet room, and pick a part where the singer is clear.' }));
      return say('');
    }
    say(`Heard ${res.notes.length} notes. Check them, then open the editor.`);
    const sa = el('select', {}, ...NAMES.map((n, i) => el('option', { value: i, textContent: n, selected: i === res.sa })));
    const bpm = el('input', { type: 'number', className: 'mini', min: 40, max: 200, value: res.bpm });
    const fmt = el('select', {}, el('option', { value: 'swara', textContent: 'Sa Ri Ga Ma' }), el('option', { value: 'western', textContent: 'C D E F G A B' }));
    const area = el('textarea', { spellcheck: false });
    const redo = () => { area.value = toText(res.notes, { sa: +sa.value, bpm: Math.max(40, Math.min(200, +bpm.value || res.bpm)), notation: fmt.value, title: search.value.trim() || 'Heard song' }); };
    sa.onchange = bpm.onchange = fmt.onchange = redo;
    redo();
    resultBox.replaceChildren(
      el('h3', { textContent: 'What was heard' }),
      el('div', { className: 'group' },
        el('label', { className: 'row' }, el('span', { textContent: 'Sa (the home note)' }), sa),
        el('label', { className: 'row' }, el('span', { textContent: 'Tempo' }), bpm),
        el('label', { className: 'row' }, el('span', { textContent: 'Write notes as' }), fmt)),
      area,
      el('p', { className: 'hint', textContent: 'Voices bend and slide, so expect a few wrong notes. Fix them in the editor, then save.' }),
      el('div', { className: 'actions' }, button('Open in editor', () => onText(area.value), 'primary')));
  };

  open(el('h2', { textContent: 'Learn a song from YouTube' }),
    el('p', { textContent: 'Play the song here. The iPad listens to it with its microphone and writes the notes. Use the speaker, not headphones, and a quiet room.' }),
    el('h3', { textContent: '1. Find the song' }),
    search, el('div', { className: 'actions' }, button('Open YouTube', openYt)),
    link, el('div', { className: 'actions' }, button('Paste', paste), button('Load video', load, 'primary')),
    ytBox,
    partBox,
    status, live, resultBox,
    el('h3', { textContent: 'Or listen to another device' }),
    el('p', { textContent: 'If the video cannot play here, play it on a phone or another window and let the iPad listen.' }),
    el('div', { className: 'group' }, el('label', { className: 'row' }, el('span', { textContent: 'Listen for' }), secs)),
    el('div', { className: 'actions' }, button('Listen once', listenOnce), button('Make notes', () => { if (manual.length) show(manual.slice()); else say('Record first with Listen once.', true); })),
    manualInfo);
  partBox.append(
    el('h3', { textContent: '2. Choose the part to learn' }),
    el('div', { className: 'group' },
      el('div', { className: 'row' }, el('span', { textContent: 'From' }), el('span', { className: 'pair' }, startIn, nowBtn(startIn))),
      el('div', { className: 'row' }, el('span', { textContent: 'To' }), el('span', { className: 'pair' }, endIn, nowBtn(endIn))),
      el('label', { className: 'row' }, el('span', { textContent: 'Listen in a loop' }), passes)),
    el('p', { className: 'hint', textContent: 'Pause the video where the part starts and tap Use now, then the same at its end. More rounds give better notes.' }),
    el('div', { className: 'actions' }, button('Listen and write notes', listenAll, 'primary'), button('Stop', () => { stopFlag = true; try { player?.pauseVideo(); } catch { /* ignore */ } })));
  if (term) setTimeout(() => search.focus(), 50);
}
