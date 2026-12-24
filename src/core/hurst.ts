import { periodogram } from "./fft";
import { createRng, shuffled } from "./rng";
import type { HurstEstimate, HurstMethod, MemoryReading, Series } from "./types";

const DAY = 86_400_000;
export const MIN_BINS = 256;
const MAX_BINS = 16_384;

function fit(points: { x: number; y: number }[]) {
  const n = points.length;
  const mx = points.reduce((s, p) => s + p.x, 0) / n, my = points.reduce((s, p) => s + p.y, 0) / n;
  let sxy = 0, sxx = 0;
  for (const p of points) {
    sxy += (p.x - mx) * (p.y - my);
    sxx += (p.x - mx) ** 2;
  }
  const slope = sxx ? sxy / sxx : 0;
  return { slope, intercept: my - slope * mx };
}

function windows(lo: number, hi: number, count: number): number[] {
  const out = new Set<number>();
  for (let i = 0; i < count; i++) out.add(Math.round(lo * (hi / lo) ** (i / (count - 1))));
  return [...out];
}

const point = (x: number, y: number) => ({ x: Math.log10(x), y: Math.log10(y) });

/** Hurst's own method: how far the running total strays, next to how much single readings vary. */
function rescaledRange(x: Float64Array): HurstEstimate {
  const points = [];
  for (const w of windows(8, x.length / 2, 16)) {
    let total = 0, used = 0;
    for (let s = 0; s + w <= x.length; s += w) {
      let mean = 0;
      for (let i = s; i < s + w; i++) mean += x[i] / w;
      let sum = 0, max = 0, min = 0, sq = 0;
      for (let i = s; i < s + w; i++) {
        const d = x[i] - mean;
        sum += d;
        sq += d * d;
        if (sum > max) max = sum;
        if (sum < min) min = sum;
      }
      if (sq > 0) {
        total += (max - min) / Math.sqrt(sq / w);
        used++;
      }
    }
    if (used) points.push(point(w, total / used));
  }
  const f = fit(points);
  return { method: "rs", h: f.slope, points, ...f };
}

/** Detrended fluctuation analysis: the same idea, with a straight line taken out of every window. */
function dfa(x: Float64Array): HurstEstimate {
  const n = x.length, y = new Float64Array(n);
  let mean = 0, run = 0;
  for (const v of x) mean += v / n;
  for (let i = 0; i < n; i++) y[i] = run += x[i] - mean;
  const points = [];
  for (const w of windows(8, n / 4, 18)) {
    const tm = (w - 1) / 2, tt = (w * (w * w - 1)) / 12;
    let total = 0, used = 0;
    for (let s = 0; s + w <= n; s += w) {
      let sy = 0, sty = 0, syy = 0;
      for (let i = 0; i < w; i++) {
        const v = y[s + i];
        sy += v;
        sty += (i - tm) * v;
        syy += v * v;
      }
      total += Math.max(0, syy - (sy * sy) / w - (sty * sty) / tt) / w;
      used++;
    }
    if (total > 0) points.push(point(w, Math.sqrt(total / used)));
  }
  const f = fit(points);
  return { method: "dfa", h: f.slope, points, ...f };
}

/** Averages over longer blocks settle down slowly when there is memory. */
function aggregatedVariance(x: Float64Array): HurstEstimate {
  const points = [];
  for (const w of windows(1, x.length / 10, 16)) {
    const k = Math.floor(x.length / w);
    let sum = 0, sq = 0;
    for (let b = 0; b < k; b++) {
      let m = 0;
      for (let i = 0; i < w; i++) m += x[b * w + i] / w;
      sum += m;
      sq += m * m;
    }
    const v = sq / k - (sum / k) ** 2;
    if (v > 0) points.push(point(w, v));
  }
  const f = fit(points);
  return { method: "aggvar", h: 1 + f.slope / 2, points, ...f };
}

const bandwidth = (n: number) => Math.floor(n ** 0.65);

/** Local Whittle (Robinson 1995): reads memory from the slowest cycles only. Standard error is 1 / (2 sqrt m). */
export function localWhittle(x: Float64Array): number {
  const m = bandwidth(x.length), power = periodogram(x, m), logs = new Float64Array(m);
  let meanLog = 0;
  for (let j = 0; j < m; j++) meanLog += (logs[j] = Math.log(j + 1)) / m;
  const cost = (d: number) => {
    let g = 0;
    for (let j = 0; j < m; j++) g += (Math.exp(2 * d * logs[j]) * power[j]) / m;
    return Math.log(g) - 2 * d * meanLog;
  };
  // the cost is convex in d, so a golden-section search finds the minimum
  const phi = (Math.sqrt(5) - 1) / 2;
  let a = -0.49, b = 0.99;
  for (let i = 0; i < 40; i++) {
    const c = b - phi * (b - a), e = a + phi * (b - a);
    if (cost(c) < cost(e)) b = e;
    else a = c;
  }
  return (a + b) / 2 + 0.5;
}

export function estimateHurst(x: Float64Array, method: HurstMethod): HurstEstimate {
  if (method === "rs") return rescaledRange(x);
  if (method === "dfa") return dfa(x);
  if (method === "aggvar") return aggregatedVariance(x);
  return { method: "whittle", h: localWhittle(x), points: [], slope: 0, intercept: 0 };
}

/** Sum neighbouring bins until at most `max` remain. Long memory survives this. */
export function aggregate(x: Float64Array, max: number): { x: Float64Array; factor: number } {
  const factor = Math.max(1, Math.ceil(x.length / max));
  if (factor === 1) return { x, factor };
  const out = new Float64Array(Math.floor(x.length / factor));
  for (let i = 0; i < out.length; i++) for (let k = 0; k < factor; k++) out[i] += x[i * factor + k];
  return { x: out, factor };
}

/**
 * Take out the straight-line trend and the average day or week, so ordinary cycles don't pass for memory.
 * The two are fitted in turns (backfitting): a slope bends the daily profile and a cycle tilts the slope.
 */
export function removeCycles(x: Float64Array, binMs: number, hasClock: boolean) {
  const n = x.length, tm = (n - 1) / 2, out = new Float64Array(n);
  const slotsIn = (periodMs: number, cycles: number) => {
    const slots = Math.floor(periodMs / binMs);
    return hasClock && slots >= 4 && n * binMs >= cycles * periodMs ? slots : 0;
  };
  // a weekly profile already contains the daily one
  const weekly = slotsIn(7 * DAY, 3), slots = weekly || slotsIn(DAY, 3), period = weekly ? 7 * DAY : DAY;
  const slot = (i: number) => Math.min(slots - 1, Math.floor(((i * binMs) % period) / binMs));
  const profile = new Float64Array(slots), count = new Float64Array(slots);
  for (let i = 0; slots && i < n; i++) count[slot(i)]++;
  for (let round = 0; round < (slots ? 8 : 1); round++) {
    let mean = 0, sty = 0;
    for (let i = 0; i < n; i++) {
      const v = x[i] - (slots ? profile[slot(i)] : 0);
      mean += v / n;
      sty += (i - tm) * v;
    }
    const slope = (sty * 12) / (n * (n * n - 1));
    for (let i = 0; i < n; i++) out[i] = x[i] - mean - slope * (i - tm);
    if (!slots) break;
    profile.fill(0);
    for (let i = 0; i < n; i++) profile[slot(i)] += out[i] / count[slot(i)];
    for (let i = 0; i < n; i++) out[i] -= profile[slot(i)];
  }
  const removed: MemoryReading["removed"] = ["trend"];
  if (slots) removed.push(weekly ? "weekly" : "daily");
  return { x: out, removed };
}

export function measureMemory(series: Series, { seed = 622, shuffles = 99 } = {}): MemoryReading {
  const { x: coarse, factor } = aggregate(series.counts, MAX_BINS), n = coarse.length;
  const { x, removed } = removeCycles(coarse, series.binMs * factor, series.start !== null);
  const flat = x.every((v) => Math.abs(v) < 1e-9);
  if (n < MIN_BINS || flat)
    return { h: 0.5, lo: 0, hi: 1, estimates: [], pValue: 1, forgottenH: 0.5, verdict: "too-short", n, removed };
  const estimates = (["rs", "dfa", "aggvar", "whittle"] as const).map((m) => estimateHurst(x, m));
  const h = estimates[3].h, margin = 1.96 / (2 * Math.sqrt(bandwidth(n)));
  const rng = createRng(seed);
  let sum = 0, atLeast = 0;
  for (let i = 0; i < shuffles; i++) {
    const s = localWhittle(shuffled(x, rng));
    sum += s;
    if (s >= h) atLeast++;
  }
  const pValue = (1 + atLeast) / (1 + shuffles);
  const verdict = pValue > 0.05 || h < 0.55 ? "none" : h - margin >= 1 ? "drifting" : h - margin > 0.65 ? "strong" : "some";
  return { h, lo: h - margin, hi: h + margin, estimates, pValue, forgottenH: sum / shuffles, verdict, n, removed };
}
