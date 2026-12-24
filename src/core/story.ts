/** The running total of departures from the average: Hurst's reservoir. */
export function reservoir(x: ArrayLike<number>): { level: Float64Array; high: number; low: number; range: number } {
  const n = x.length, level = new Float64Array(n);
  let mean = 0, run = 0, high = 0, low = 0;
  for (let i = 0; i < n; i++) mean += x[i] / n;
  for (let i = 0; i < n; i++) {
    level[i] = run += x[i] - mean;
    high = Math.max(high, run);
    low = Math.min(low, run);
  }
  return { level, high, low, range: high - low };
}

/** Longest unbroken run on one side of the average, as indexes. */
export function longestRun(x: ArrayLike<number>, side: "above" | "below"): { from: number; to: number; length: number } {
  let mean = 0, best = 0, at = 0, run = 0;
  for (let i = 0; i < x.length; i++) mean += x[i] / x.length;
  for (let i = 0; i < x.length; i++) {
    run = (side === "below" ? x[i] < mean : x[i] > mean) ? run + 1 : 0;
    if (run > best) {
      best = run;
      at = i;
    }
  }
  return { from: at - best + 1, to: at, length: best };
}

/** Largest and typical value inside each of `n` equal slices. */
export function squeeze(x: Float64Array, n: number): { max: Float32Array; mean: Float32Array } {
  const m = Math.min(n, x.length), max = new Float32Array(m), mean = new Float32Array(m);
  for (let k = 0; k < m; k++) {
    const a = Math.floor((k * x.length) / m), b = Math.max(a + 1, Math.floor(((k + 1) * x.length) / m));
    for (let i = a; i < b; i++) {
      max[k] = Math.max(max[k], x[i]);
      mean[k] += x[i] / (b - a);
    }
  }
  return { max, mean };
}
