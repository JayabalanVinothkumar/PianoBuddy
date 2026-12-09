// iPad sound (piano-like synth + metronome click) and microphone listening.
import { freqOf, midiOf, rms, detectPitch, chordPresent } from './pitch.js';

let ctx = null, master = null;
export function audio() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createDynamicsCompressor();
    master.connect(ctx.destination);
  }
  if (ctx.state !== 'running') ctx.resume();
  return ctx;
}
export const now = () => audio().currentTime;

const session = (type) => { try { if (navigator.audioSession) navigator.audioSession.type = type; } catch { /* older iPadOS */ } };
const voices = new Set();

export function playNote(midi, when = now(), dur = 0.8, vol = 0.22) {
  const c = audio(), f = freqOf(midi);
  const g = c.createGain(), lp = c.createBiquadFilter();
  lp.type = 'lowpass'; lp.frequency.value = Math.min(9000, f * 7);
  g.gain.setValueAtTime(0, when);
  g.gain.linearRampToValueAtTime(vol, when + 0.006);
  g.gain.exponentialRampToValueAtTime(vol * 0.25, when + Math.max(0.1, dur));
  g.gain.exponentialRampToValueAtTime(0.001, when + dur + 0.18);
  lp.connect(g); g.connect(master);
  [[1, 'triangle', 1], [2, 'sine', 0.35], [3, 'sine', 0.12]].forEach(([h, type, a]) => {
    const o = c.createOscillator(), og = c.createGain();
    o.type = type; o.frequency.value = f * h; og.gain.value = a;
    o.connect(og); og.connect(lp);
    o.start(when); o.stop(when + dur + 0.22);
    voices.add(o); o.onended = () => voices.delete(o);
  });
}

export function click(when = now(), accent = false) {
  const c = audio(), o = c.createOscillator(), g = c.createGain();
  o.type = 'sine'; o.frequency.value = accent ? 4200 : 3300;       // above the notes we listen for
  g.gain.setValueAtTime(0.2, when);
  g.gain.exponentialRampToValueAtTime(0.001, when + 0.035);
  o.connect(g); g.connect(master); o.start(when); o.stop(when + 0.04);
  voices.add(o); o.onended = () => voices.delete(o);
}

export function silence() {
  voices.forEach((o) => { try { o.stop(); } catch { /* already stopped */ } });
  voices.clear();
}

// ---------- microphone ----------
export class Listener {
  constructor() { this.stream = null; this.timer = null; this.onFrame = null; this.sensitivity = 1; this.a4 = 440; this.minF = 60; this.maxF = 2200; this.expect = []; }
  get active() { return !!this.stream; }

  async start() {
    if (this.stream) return;
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser cannot use the microphone. Open the app from its https address.');
    session('play-and-record');
    const c = audio();
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    this.src = c.createMediaStreamSource(this.stream);
    this.time = c.createAnalyser(); this.time.fftSize = 4096; this.time.smoothingTimeConstant = 0;
    this.spec = c.createAnalyser(); this.spec.fftSize = 8192; this.spec.smoothingTimeConstant = 0;
    this.src.connect(this.time); this.src.connect(this.spec);
    this.buf = new Float32Array(this.time.fftSize);
    this.db = new Float32Array(this.spec.frequencyBinCount);
    this.mag = new Float32Array(this.spec.frequencyBinCount);
    this.floor = 0.004; this.prevLevel = 0; this.onsetAt = -1; this.last = null; this.stable = 0;
    this.timer = setInterval(() => this.tick(), 40);
  }

  stop() {
    clearInterval(this.timer); this.timer = null;
    this.stream?.getTracks().forEach((t) => t.stop());
    try { this.src?.disconnect(); } catch { /* nothing connected */ }
    this.stream = null;
    session('playback');
  }

  tick() {
    const c = audio();
    this.time.getFloatTimeDomainData(this.buf);
    const level = rms(this.buf.subarray(this.buf.length - 1024));
    const gate = Math.max(0.006, this.floor * 3) / this.sensitivity;
    const loud = level > gate;
    if (!loud) this.floor = this.floor * 0.95 + level * 0.05;
    // a new key press shows up as a jump in loudness
    if (loud && level > this.prevLevel * 1.35 + 0.002 && c.currentTime - this.onsetAt > 0.12) this.onsetAt = c.currentTime;
    this.prevLevel = level;
    const frame = { time: c.currentTime, level, loud, onsetAt: this.onsetAt, midi: null, cents: 0, chord: null };
    if (loud) {
      const p = detectPitch(this.buf, c.sampleRate, this.minF, this.maxF);
      if (p && p.clarity > 0.8) {
        const exact = midiOf(p.freq, this.a4), m = Math.round(exact);
        this.stable = m === this.last ? this.stable + 1 : 1;
        this.last = m;
        if (this.stable >= 2) { frame.midi = m; frame.cents = Math.round((exact - m) * 100); }
      } else this.stable = 0;
      if (this.expect.length > 1) {
        this.spec.getFloatFrequencyData(this.db);
        for (let i = 0; i < this.db.length; i++) this.mag[i] = 10 ** (this.db[i] / 20);
        frame.chord = chordPresent(this.mag, c.sampleRate, this.spec.fftSize, this.expect, this.a4);
      }
    } else this.stable = 0;
    this.onFrame?.(frame);
  }
}
