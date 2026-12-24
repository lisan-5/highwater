/** Shared types for the engine. The engine is pure: no DOM, no network, no clock, no Math.random. */

/** Evenly spaced counts: how many requests, jobs, packets or readings fell in each bin. */
export interface Series {
  /** Start of the first bin, in epoch milliseconds, or null when the data has no clock (e.g. yearly readings). */
  start: number | null;
  /** Length of one bin in milliseconds. */
  binMs: number;
  counts: Float64Array;
}

/** A deterministic random source: the same seed always gives the same futures. */
export interface Rng {
  /** Uniform in [0, 1). */
  next(): number;
  /** Standard normal. */
  normal(): number;
  /** Exponential with the given mean. */
  exp(mean: number): number;
  /** Poisson with the given mean. */
  poisson(mean: number): number;
}

export type HurstMethod = "rs" | "dfa" | "aggvar" | "whittle";

export interface HurstEstimate {
  method: HurstMethod;
  h: number;
  /** The points behind the fit, in log10-log10 space, for drawing the staircase. Empty for Whittle. */
  points: { x: number; y: number }[];
  slope: number;
  intercept: number;
}

export interface MemoryReading {
  /** Headline estimate (local Whittle, bias-aware) with an approximate 95% interval. */
  h: number;
  lo: number;
  hi: number;
  estimates: HurstEstimate[];
  /** Share of shuffled copies whose H is at least as high: small means the memory is real. */
  pValue: number;
  /** Mean H of the shuffled copies: what the same data looks like with no memory. */
  forgottenH: number;
  /** "drifting" means H is at or above 1: the level itself wanders, so one fixed size is a poor answer. */
  verdict: "drifting" | "strong" | "some" | "none" | "too-short";
  /** Bins used after trimming. */
  n: number;
  /** Which cycles were removed before measuring. */
  removed: ("trend" | "daily" | "weekly")[];
}

/** How long one unit of work takes on one worker. */
export interface ServiceSpec {
  meanMs: number;
  /** Coefficient of variation: 0 = always the same, 1 = exponential, above 1 = heavy tailed (lognormal). */
  cv: number;
}

export interface Target {
  /** The slowest acceptable wait before work starts, at the given percentile. */
  waitMs: number;
  percentile: number; // e.g. 0.99
}

export interface RunMetrics {
  workers: number;
  /** Jobs that reached a worker. */
  served: number;
  p50WaitMs: number;
  p95WaitMs: number;
  p99WaitMs: number;
  maxWaitMs: number;
  /** Share of jobs that waited longer than the target. */
  lateShare: number;
  /** Mean busy fraction across workers. */
  utilisation: number;
  /** Longest queue seen. */
  maxQueue: number;
}

/** One line of the comparison: a way of sizing, and how many workers it asks for. */
export interface Sizing {
  kind: "textbook-mean" | "textbook-peak" | "forgotten" | "river" | "futures";
  workers: number;
}

export interface FutureDistribution {
  /** Workers needed in each simulated future, sorted ascending. */
  workers: number[];
  /** Workers that suffice in 9 of 10 futures. */
  p90: number;
}

export interface DamResult {
  sizings: Sizing[];
  futures: FutureDistribution;
  /** Metrics for the real traffic at the recommended size and at the textbook size. */
  atRecommended: RunMetrics;
  atTextbook: RunMetrics;
  /** Work waiting at the end of each bin at the textbook size, in jobs: the water that rises. */
  backlogTextbook: Float64Array;
  backlogRecommended: Float64Array;
}
