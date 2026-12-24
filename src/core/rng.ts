import type { Rng } from "./types";

/** A small seeded generator (sfc32), so every simulated future can be replayed exactly. */
export function createRng(seed: number): Rng {
  let a = 0x9e3779b9 | 0, b = 0x243f6a88 | 0, c = seed | 0, d = 1;
  const next = () => {
    const t = (((a + b) | 0) + d) | 0;
    d = (d + 1) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    c = (c + t) | 0;
    return (t >>> 0) / 4294967296;
  };
  for (let i = 0; i < 16; i++) next();
  /** Uniform in (0, 1], safe to take the log of. */
  const open = () => 1 - next();
  let spare: number | null = null;

  const normal = () => {
    if (spare !== null) {
      const s = spare;
      spare = null;
      return s;
    }
    const r = Math.sqrt(-2 * Math.log(open())), th = 2 * Math.PI * next();
    spare = r * Math.sin(th);
    return r * Math.cos(th);
  };

  const poisson = (mean: number): number => {
    if (!(mean > 0)) return 0;
    // A Poisson count is the sum of two independent halves, which keeps exp(-mean) from underflowing.
    let total = 0, left = mean;
    while (left > 0) {
      const m = Math.min(left, 30), limit = Math.exp(-m);
      left -= m;
      for (let p = open(); p > limit; p *= open()) total++;
    }
    return total;
  };

  return { next, normal, poisson, exp: (mean) => -mean * Math.log(open()) };
}

/** Fisher-Yates on a copy: the same readings with their order, and so their memory, thrown away. */
export function shuffled(x: Float64Array, rng: Rng): Float64Array {
  const out = x.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1)), t = out[i];
    out[i] = out[j];
    out[j] = t;
  }
  return out;
}
