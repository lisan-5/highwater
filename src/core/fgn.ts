import { fft, nextPow2 } from "./fft";
import type { Rng } from "./types";

let last: { key: string; scale: Float64Array } | null = null;

/** Square roots of the circulant eigenvalues: the same for every series of this length and memory. */
function scales(half: number, h: number): Float64Array {
  const key = `${half}:${h}`;
  if (last?.key === key) return last.scale;
  const m = 2 * half, cov = (k: number) => 0.5 * ((k + 1) ** (2 * h) - 2 * k ** (2 * h) + Math.abs(k - 1) ** (2 * h));
  const re = new Float64Array(m);
  for (let k = 0; k <= half; k++) re[k] = cov(k);
  for (let k = 1; k < half; k++) re[m - k] = re[k];
  fft(re, new Float64Array(m));
  const scale = re.map((v) => Math.sqrt(Math.max(0, v) / m));
  last = { key, scale };
  return scale;
}

/** Exact fractional Gaussian noise (Davies-Harte): unit variance, with a chosen memory H. */
export function fgn(n: number, h: number, rng: Rng): Float64Array {
  const s = scales(nextPow2(n), h), re = s.map((v) => v * rng.normal()), im = s.map((v) => v * rng.normal());
  fft(re, im);
  return re.slice(0, n);
}
