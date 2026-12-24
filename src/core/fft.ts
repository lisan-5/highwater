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
  const { cos, sin } = twiddles(n);
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1, stride = n / len;
    for (let s = 0; s < n; s += len)
      for (let k = 0, w = 0; k < half; k++, w += stride) {
        const i = s + k, j = i + half, wr = cos[w], wi = sin[w];
        const tr = re[j] * wr - im[j] * wi, ti = re[j] * wi + im[j] * wr;
        re[j] = re[i] - tr;
        im[j] = im[i] - ti;
        re[i] += tr;
        im[i] += ti;
      }
  }
}

const tables = new Map<number, { cos: Float64Array; sin: Float64Array }>();
function twiddles(n: number) {
  let t = tables.get(n);
  if (!t) {
    t = { cos: new Float64Array(n / 2), sin: new Float64Array(n / 2) };
    for (let k = 0; k < n / 2; k++) {
      t.cos[k] = Math.cos((-2 * Math.PI * k) / n);
      t.sin[k] = Math.sin((-2 * Math.PI * k) / n);
    }
    if (tables.size > 6) tables.clear();
    tables.set(n, t);
  }
  return t;
}

export const nextPow2 = (n: number) => 2 ** Math.ceil(Math.log2(Math.max(1, n)));

interface Chirp {
  n: number;
  cr: Float64Array;
  ci: Float64Array;
  br: Float64Array;
  bi: Float64Array;
}
let last: Chirp | null = null;

/** The fixed half of Bluestein's algorithm for length n, kept because many series share a length. */
function chirp(n: number): Chirp {
  if (last?.n === n) return last;
  const size = nextPow2(2 * n), cr = new Float64Array(n), ci = new Float64Array(n), br = new Float64Array(size), bi = new Float64Array(size);
  for (let i = 0; i < n; i++) {
    const a = (Math.PI * ((i * i) % (2 * n))) / n;
    cr[i] = br[i] = Math.cos(a);
    bi[i] = Math.sin(a);
    ci[i] = -bi[i];
    if (i) {
      br[size - i] = br[i];
      bi[size - i] = bi[i];
    }
  }
  fft(br, bi);
  return (last = { n, cr, ci, br, bi });
}

/** Periodogram at Fourier frequencies 1..m for a series of any length (Bluestein's algorithm). */
export function periodogram(x: Float64Array, m: number): Float64Array {
  const n = x.length, { cr, ci, br, bi } = chirp(n), size = br.length;
  let mean = 0;
  for (const v of x) mean += v / n;
  const ar = new Float64Array(size), ai = new Float64Array(size);
  for (let i = 0; i < n; i++) {
    ar[i] = (x[i] - mean) * cr[i];
    ai[i] = (x[i] - mean) * ci[i];
  }
  fft(ar, ai);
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
