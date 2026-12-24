import { erlangWorkers } from "./erlang";
import { fgn } from "./fgn";
import { backlog, makeWorkload, metrics, totalJobs, waits, workersFor } from "./queue";
import { createRng, shuffled } from "./rng";
import type { DamResult, Rng, Series, ServiceSpec, Target } from "./types";

const HOUR = 3_600_000, DAY = 24 * HOUR;

/** The usual count for each bin: the average hour of the day (or week) when the record has a clock, otherwise flat. */
export function rhythm(s: Series): Float64Array {
  const n = s.counts.length, span = n * s.binMs, out = new Float64Array(n);
  const period = s.start === null ? 0 : span >= 21 * DAY ? 7 * DAY : span >= 3 * DAY ? DAY : 0;
  const slotMs = Math.max(HOUR, s.binMs), slots = period && slotMs <= 6 * HOUR ? Math.ceil(period / slotMs) : 1;
  const slot = (i: number) => (slots === 1 ? 0 : Math.floor(((i * s.binMs) % period) / slotMs));
  const sum = new Float64Array(slots), count = new Float64Array(slots);
  for (let i = 0; i < n; i++) {
    sum[slot(i)] += s.counts[i];
    count[slot(i)]++;
  }
  for (let i = 0; i < n; i++) out[i] = sum[slot(i)] / count[slot(i)];
  return out;
}

/** The same traffic with its surges in a new order, on top of its usual rhythm. Rounds at random so the total holds. */
function reordered(s: Series, usual: Float64Array, reorder: (surge: Float64Array) => Float64Array, rng: Rng): Float64Array {
  const surge = reorder(s.counts.map((v, i) => (usual[i] > 0 ? v / usual[i] : 1)));
  return surge.map((v, i) => {
    const x = v * usual[i], near = Math.round(x);
    return Math.abs(x - near) < 1e-6 ? near : Math.floor(x + rng.next());
  });
}

/** The same surges with no memory: the order is random. */
export const forget = (s: Series, rng: Rng) => reordered(s, rhythm(s), (x) => shuffled(x, rng), rng);

/** Another history that could have happened: the same surges, ordered to have memory `h`. */
export function future(s: Series, h: number, rng: Rng): Float64Array {
  return reordered(s, rhythm(s), (surge) => {
    const n = surge.length, noise = fgn(n, Math.min(0.99, Math.max(0.01, h)), rng), sorted = surge.slice().sort();
    const out = new Float64Array(n);
    Array.from({ length: n }, (_, i) => i).sort((a, b) => noise[a] - noise[b]).forEach((at, rank) => (out[at] = sorted[rank]));
    return out;
  }, rng);
}

/** Highest arrival rate (jobs per ms) over any full hour, or over the whole record if it is shorter. */
export function peakRate(s: Series): number {
  const w = Math.min(s.counts.length, Math.max(1, Math.round(HOUR / s.binMs)));
  let run = 0, best = 0;
  for (let i = 0; i < s.counts.length; i++) {
    run += s.counts[i] - (i >= w ? s.counts[i - w] : 0);
    if (i >= w - 1) best = Math.max(best, run);
  }
  return best / (w * s.binMs);
}

const median = (v: number[]) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)];

/** How big does the dam have to be? Every way of sizing the same traffic, side by side. */
export function buildDam(series: Series, h: number, spec: ServiceSpec, target: Target, opts: { seed?: number; futures?: number } = {}): DamResult {
  const { seed = 1951, futures = 40 } = opts, rng = createRng(seed);
  const rate = totalJobs(series) / (series.counts.length * series.binMs);
  if (!(rate > 0)) throw new Error("There is no traffic in this record.");
  const size = (counts: Float64Array) => workersFor(makeWorkload(counts, series.binMs, spec, rng), target);

  const real = makeWorkload(series.counts, series.binMs, spec, rng), river = workersFor(real, target);
  const forgotten = median(Array.from({ length: 5 }, () => size(forget(series, rng))));
  const spread = Array.from({ length: futures }, () => size(future(series, h, rng))).sort((a, b) => a - b);
  const p90 = spread[Math.min(spread.length - 1, Math.ceil(0.9 * spread.length) - 1)];
  const textbook = erlangWorkers(rate, spec.meanMs, target.waitMs, target.percentile);
  const recommended = Math.max(river, p90);

  const atText = waits(real, textbook), atRec = waits(real, recommended);
  return {
    sizings: [
      { kind: "textbook-mean", workers: textbook },
      { kind: "textbook-peak", workers: erlangWorkers(peakRate(series), spec.meanMs, target.waitMs, target.percentile) },
      { kind: "forgotten", workers: forgotten },
      { kind: "river", workers: river },
      { kind: "futures", workers: p90 },
    ],
    futures: { workers: spread, p90 },
    atRecommended: metrics(real, atRec, recommended, target),
    atTextbook: metrics(real, atText, textbook, target),
    backlogTextbook: backlog(real, atText, series.binMs),
    backlogRecommended: backlog(real, atRec, series.binMs),
  };
}
