import type { Rng, RunMetrics, Series, ServiceSpec, Target } from "./types";

/** One concrete stretch of work: when each job arrives and how long it takes. */
export interface Workload {
  arrivals: Float64Array;
  service: Float64Array;
  spanMs: number;
}

/** Turn counts per bin into jobs. Whole counts are kept exactly and fractions are rounded at random; `noise` redraws them as Poisson. */
export function makeWorkload(counts: Float64Array, binMs: number, spec: ServiceSpec, rng: Rng, noise = false): Workload {
  const per = new Int32Array(counts.length);
  let total = 0;
  for (let i = 0; i < counts.length; i++) {
    const c = Math.max(0, counts[i]);
    total += per[i] = noise ? rng.poisson(c) : Number.isInteger(c) ? c : Math.floor(c + rng.next());
  }
  const arrivals = new Float64Array(total), service = new Float64Array(total);
  let k = 0;
  for (let i = 0; i < per.length; i++) {
    const from = k;
    for (let j = 0; j < per[i]; j++) arrivals[k++] = (i + rng.next()) * binMs;
    arrivals.subarray(from, k).sort();
  }
  const s2 = Math.log(1 + spec.cv ** 2), mu = Math.log(spec.meanMs) - s2 / 2, sd = Math.sqrt(s2);
  for (let i = 0; i < total; i++)
    service[i] = spec.cv === 0 ? spec.meanMs : spec.cv === 1 ? rng.exp(spec.meanMs) : Math.exp(mu + sd * rng.normal());
  return { arrivals, service, spanMs: counts.length * binMs };
}

/** First come, first served, any free worker. Returns each job's wait. */
export function waits(w: Workload, workers: number): Float64Array {
  const heap = new Float64Array(workers), out = new Float64Array(w.arrivals.length);
  for (let i = 0; i < out.length; i++) {
    const t = w.arrivals[i], start = heap[0] > t ? heap[0] : t, end = start + w.service[i];
    out[i] = start - t;
    // replace the root of the min-heap with this worker's new finishing time
    let p = 0;
    for (;;) {
      let c = 2 * p + 1;
      if (c >= workers) break;
      if (c + 1 < workers && heap[c + 1] < heap[c]) c++;
      if (heap[c] >= end) break;
      heap[p] = heap[c];
      p = c;
    }
    heap[p] = end;
  }
  return out;
}

export function quantile(sorted: Float64Array, q: number): number {
  return sorted.length ? sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1))] : 0;
}

/** Jobs waiting at the end of each bin. */
export function backlog(w: Workload, wait: Float64Array, binMs: number): Float64Array {
  const bins = Math.round(w.spanMs / binMs), diff = new Float64Array(bins + 1);
  for (let i = 0; i < wait.length; i++) {
    const a = Math.floor(w.arrivals[i] / binMs), s = Math.floor((w.arrivals[i] + wait[i]) / binMs);
    if (s > a) {
      diff[a]++;
      diff[Math.min(bins, s)]--;
    }
  }
  const out = new Float64Array(bins);
  let run = 0;
  for (let i = 0; i < bins; i++) out[i] = run += diff[i];
  return out;
}

export function metrics(w: Workload, wait: Float64Array, workers: number, target: Target): RunMetrics {
  const sorted = wait.slice().sort(), n = wait.length;
  let late = 0, busy = 0, end = w.spanMs, maxQueue = 0, head = 0;
  for (let i = 0; i < n; i++) {
    if (wait[i] > target.waitMs) late++;
    busy += w.service[i];
    end = Math.max(end, w.arrivals[i] + wait[i] + w.service[i]);
    // jobs start in arrival order, so everything between `head` and `i` is still queued
    while (head < i && w.arrivals[head] + wait[head] <= w.arrivals[i]) head++;
    if (wait[i] > 0) maxQueue = Math.max(maxQueue, i - head + 1);
  }
  return {
    workers,
    served: n,
    p50WaitMs: quantile(sorted, 0.5),
    p95WaitMs: quantile(sorted, 0.95),
    p99WaitMs: quantile(sorted, 0.99),
    maxWaitMs: n ? sorted[n - 1] : 0,
    lateShare: n ? late / n : 0,
    utilisation: busy / (workers * end),
    maxQueue,
  };
}

/** Fewest workers that meet the target. More workers never make a wait longer here, so bisection is safe. */
export function workersFor(w: Workload, target: Target): number {
  const ok = (c: number) => {
    const wait = waits(w, c), allowed = Math.floor((1 - target.percentile) * wait.length + 1e-9);
    let late = 0;
    for (const v of wait) if (v > target.waitMs && ++late > allowed) return false;
    return true;
  };
  let hi = 1;
  while (!ok(hi)) hi *= 2;
  let lo = Math.floor(hi / 2) + 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (ok(mid)) hi = mid;
    else lo = mid + 1;
  }
  return hi;
}

export const totalJobs = (s: Series) => s.counts.reduce((a, b) => a + b, 0);
