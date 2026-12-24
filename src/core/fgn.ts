import { fft, nextPow2 } from "./fft";
import type { Rng } from "./types";

/** Exact fractional Gaussian noise (Davies-Harte): unit variance, with a chosen memory H. */
export function fgn(n: number, h: number, rng: Rng): Float64Array {
  const half = nextPow2(n), m = 2 * half;
  const cov = (k: number) => 0.5 * ((k + 1) ** (2 * h) - 2 * k ** (2 * h) + Math.abs(k - 1) ** (2 * h));
  const re = new Float64Array(m), im = new Float64Array(m);
  for (let k = 0; k <= half; k++) re[k] = cov(k);
  for (let k = 1; k < half; k++) re[m - k] = re[k];
  fft(re, im);
  for (let k = 0; k < m; k++) {
    const s = Math.sqrt(Math.max(0, re[k]) / m);
    re[k] = s * rng.normal();
    im[k] = s * rng.normal();
  }
  fft(re, im);
  return re.slice(0, n);
}
