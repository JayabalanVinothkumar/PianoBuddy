// On-screen copy of the PSR-E383 keyboard (61 keys, C2..C7).
import { LOW, HIGH, labelName, pc } from './music.js';

const BLACK = [1, 3, 6, 8, 10];
export const isBlack = (m) => BLACK.includes(pc(m));
const WHITES = [];
for (let m = LOW; m <= HIGH; m++) if (!isBlack(m)) WHITES.push(m);

// left position and width of a key, as fractions of the keyboard width
export function keyGeometry(m) {
  const w = 1 / WHITES.length;
  if (!isBlack(m)) return { x: WHITES.indexOf(m) * w, w };
  return { x: (WHITES.indexOf(m - 1) + 1) * w - w * 0.32, w: w * 0.64 };
}

export class Keyboard {
  constructor(el, onPress) {
    this.keys = new Map();
    for (let m = LOW; m <= HIGH; m++) {
      const k = document.createElement('div'), g = keyGeometry(m);
      k.className = 'key ' + (isBlack(m) ? 'black' : 'white');
      k.style.left = g.x * 100 + '%'; k.style.width = g.w * 100 + '%';
      k.dataset.midi = m;
      el.appendChild(k);
      this.keys.set(m, k);
    }
    this.flats = false;
    this.clear();
    el.addEventListener('pointerdown', (e) => {
      const k = e.target.closest('.key');
      if (!k) return;
      k.classList.add('down');
      setTimeout(() => k.classList.remove('down'), 180);
      onPress(+k.dataset.midi);
    });
  }

  label(m) {
    if (m === 60) return 'C4';
    return pc(m) === 0 ? 'C' : '';
  }

  clear() {
    for (const [m, k] of this.keys) {
      k.classList.remove('R', 'L', 'hit', 'wrong');
      k.textContent = this.label(m);
    }
  }

  // notes: [{midi, hand, finger}]
  show(notes, fingers = true) {
    this.clear();
    for (const n of notes) {
      const k = this.keys.get(n.midi);
      if (!k) continue;
      k.classList.add(n.hand);
      k.textContent = '';
      if (fingers && n.finger) {
        const f = document.createElement('span');
        f.className = 'fg'; f.textContent = n.finger;
        k.appendChild(f);
      }
      k.appendChild(document.createTextNode(labelName(n.midi, this.flats)));
    }
  }

  flash(m, cls, ms = 350) {
    const k = this.keys.get(m);
    if (!k) return;
    k.classList.add(cls);
    setTimeout(() => k.classList.remove(cls), ms);
  }
}
