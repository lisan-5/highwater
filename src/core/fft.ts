/** In-place radix-2 FFT. The length must be a power of two. */
export function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  if (n & (n - 1)) throw new Error("fft length must be a power of two");
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1, step = (-2 * Math.PI) / len;
    for (let k = 0; k < half; k++) {
      const wr = Math.cos(step * k), wi = Math.sin(step * k);
      for (let i = k; i < n; i += len) {
        const j = i + half, tr = re[j] * wr - im[j] * wi, ti = re[j] * wi + im[j] * wr;
        re[j] = re[i] - tr;
        im[j] = im[i] - ti;
        re[i] += tr;
        im[i] += ti;
      }
    }
  }
}

export const nextPow2 = (n: number) => 2 ** Math.ceil(Math.log2(Math.max(1, n)));

/** Periodogram at Fourier frequencies 1..m for a series of any length (Bluestein's algorithm). */
export function periodogram(x: Float64Array, m: number): Float64Array {
  const n = x.length, size = nextPow2(2 * n);
  let mean = 0;
  for (const v of x) mean += v / n;
  const cr = new Float64Array(n), ci = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = (Math.PI * ((i * i) % (2 * n))) / n;
    cr[i] = Math.cos(a);
    ci[i] = -Math.sin(a);
  }
  const ar = new Float64Array(size), ai = new Float64Array(size), br = new Float64Array(size), bi = new Float64Array(size);
  for (let i = 0; i < n; i++) {
    ar[i] = (x[i] - mean) * cr[i];
    ai[i] = (x[i] - mean) * ci[i];
    br[i] = cr[i];
    bi[i] = -ci[i];
    if (i) {
      br[size - i] = br[i];
      bi[size - i] = bi[i];
    }
  }
  fft(ar, ai);
  fft(br, bi);
  for (let i = 0; i < size; i++) {
    const r = ar[i] * br[i] - ai[i] * bi[i];
    // conjugated, so a forward transform acts as the inverse
    ai[i] = -(ar[i] * bi[i] + ai[i] * br[i]);
    ar[i] = r;
  }
  fft(ar, ai);
  const out = new Float64Array(m);
  for (let j = 1; j <= m; j++) out[j - 1] = (ar[j] * ar[j] + ai[j] * ai[j]) / (size * size) / (2 * Math.PI * n);
  return out;
}
