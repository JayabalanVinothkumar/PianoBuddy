// Decides whether what the microphone hears is the expected step.
// Works on listener frames, so it can be unit-tested with fake frames.
export class Matcher {
  constructor({ anyOctave = false } = {}) { this.anyOctave = anyOctave; this.expect = []; this.usedOnset = -1; this.good = 0; this.bad = 0; this.badMidi = null; this.needFresh = false; }

  // expected midi notes for the next step
  set(midis) {
    const repeat = midis.some((m) => this.expect.includes(m));
    this.expect = midis.slice();
    this.good = 0; this.bad = 0; this.badMidi = null;
    // the same key again must be pressed again, not just still ringing
    this.needFresh = repeat;
  }

  same(a, b) { return this.anyOctave ? (((a - b) % 12) + 12) % 12 === 0 : a === b; }

  // returns 'hit', {wrong: midi} or null
  feed(f) {
    if (!this.expect.length || !f.loud) { if (!f.loud) this.needFresh = false; return null; }
    const fresh = f.onsetAt > this.usedOnset;
    if (this.needFresh && !fresh) return null;
    let ok;
    if (this.expect.length === 1) ok = f.midi !== null && this.same(f.midi, this.expect[0]);
    else {
      // allow one missed note in chords of three or more
      const allow = this.expect.length > 2 ? 1 : 0;
      ok = !!f.chord && f.chord.missing.length <= allow;
    }
    if (ok) {
      this.bad = 0;
      if (++this.good >= (this.expect.length === 1 ? 1 : 2)) { this.usedOnset = f.onsetAt; this.good = 0; return 'hit'; }
      return null;
    }
    this.good = 0;
    // only report a wrong note for a new, clearly pitched key press on single-note steps
    if (this.expect.length === 1 && f.midi !== null && fresh) {
      this.bad = f.midi === this.badMidi ? this.bad + 1 : 1;
      this.badMidi = f.midi;
      if (this.bad === 3) return { wrong: f.midi };
    }
    return null;
  }
}
