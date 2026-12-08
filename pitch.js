// Pure pitch analysis (no browser APIs), so it can be unit-tested.
export const freqOf = (m, a4 = 440) => a4 * 2 ** ((m - 69) / 12);
export const midiOf = (f, a4 = 440) => 69 + 12 * Math.log2(f / a4);

export function rms(buf) {
  let s = 0;
  for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i];
  return Math.sqrt(s / buf.length);
}

// McLeod pitch method: robust for single notes from C2 to C7.
export function detectPitch(buf, rate, minF = 60, maxF = 2200) {
  const W = Math.min(buf.length, 2048);
  const off = buf.length - W;                 // newest samples
  const maxLag = Math.min(Math.floor(rate / minF), W - 2);
  const nsdf = new Float32Array(maxLag + 1);
  for (let lag = 0; lag <= maxLag; lag++) {
    let acf = 0, m = 0;
    for (let i = off; i < off + W - lag; i++) {
      const a = buf[i], b = buf[i + lag];
      acf += a * b; m += a * a + b * b;
    }
    nsdf[lag] = m > 0 ? (2 * acf) / m : 0;
  }
  const peaks = [];
  let i = 1;
  while (i < maxLag && nsdf[i] > 0) i++;
  while (i < maxLag) {
    while (i < maxLag && nsdf[i] <= 0) i++;
    let best = -1;
    while (i < maxLag && nsdf[i] > 0) {
      if (nsdf[i] > nsdf[i - 1] && nsdf[i] >= nsdf[i + 1] && (best < 0 || nsdf[i] > nsdf[best])) best = i;
      i++;
    }
    if (best > 0) peaks.push(best);
  }
  if (!peaks.length) return null;
  const top = Math.max(...peaks.map((p) => nsdf[p]));
  const pick = peaks.find((p) => nsdf[p] >= 0.88 * top);
  const a = nsdf[pick - 1], b = nsdf[pick], c = nsdf[pick + 1];
  const shift = (a - c) / (2 * (a - 2 * b + c) || 1);
  const freq = rate / (pick + shift);
  if (freq < minF || freq > maxF) return null;
  return { freq, clarity: b };
}

// Strength of the spectral peak near a frequency (magnitudes are linear).
function peakAt(mag, f, binHz) {
  const lo = Math.max(1, Math.floor((f * 0.975) / binHz)), hi = Math.min(mag.length - 2, Math.ceil((f * 1.025) / binHz));
  let best = 0;
  for (let k = lo; k <= hi; k++) {
    if (mag[k] >= mag[k - 1] && mag[k] >= mag[k + 1] && mag[k] > best) best = mag[k];
  }
  return best;
}

// Chord check: we know which notes we expect, so look for each of them in the spectrum.
export function chordPresent(mag, rate, fftSize, midis, a4 = 440) {
  const binHz = rate / fftSize;
  let max = 0;
  const lo = Math.floor(55 / binHz), hi = Math.min(mag.length, Math.ceil(4000 / binHz));
  for (let k = lo; k < hi; k++) if (mag[k] > max) max = mag[k];
  if (max <= 0) return { found: [], missing: midis.slice() };
  const found = [], missing = [];
  for (const m of midis) {
    const f = freqOf(m, a4);
    const h1 = peakAt(mag, f, binHz), h2 = peakAt(mag, f * 2, binHz), h3 = peakAt(mag, f * 3, binHz);
    // low piano notes often have a weak fundamental, so harmonics count too
    const ok = h1 > max * 0.12 || (f < 200 && h2 > max * 0.12 && (h1 > max * 0.025 || h3 > max * 0.06));
    (ok ? found : missing).push(m);
  }
  return { found, missing };
}
