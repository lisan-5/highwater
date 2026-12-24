import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { erlangC, erlangWait, erlangWorkers } from "@/core/erlang";
import { backlog, makeWorkload, metrics, quantile, waits, workersFor } from "@/core/queue";
import { createRng } from "@/core/rng";
import { mean } from "./helpers";

const flat = (perBin: number, bins: number) => new Float64Array(bins).fill(perBin);

describe("Erlang C", () => {
  it("matches values worked out by hand", () => {
    expect(erlangC(0.5, 1)).toBeCloseTo(0.5, 12); // one worker: chance of waiting is the load
    expect(erlangC(1, 2)).toBeCloseTo(1 / 3, 12);
    expect(erlangC(3, 2)).toBe(1);
  });
  it("sizes the reference job queue at 11 workers", () => expect(erlangWorkers(2, 5, 60, 0.99)).toBe(11));
});

it("the simulator reproduces Erlang C on memoryless traffic", () => {
  const rng = createRng(1917), w = makeWorkload(flat(20, 40_000), 1000, { meanMs: 400, cv: 1 }, rng, true);
  const wait = waits(w, 10), waited = wait.filter((v) => v > 0).length / wait.length;
  expect(Math.abs(waited - erlangC(8, 10))).toBeLessThan(0.02);
  const p99 = quantile(wait.slice().sort(), 0.99), theory = erlangWait(20 / 1000, 400, 10, 0.99);
  expect(Math.abs(p99 / theory - 1)).toBeLessThan(0.08);
});

it("draws service times with the mean and spread it was asked for", () => {
  for (const cv of [0, 1, 2]) {
    const s = makeWorkload(flat(100, 3000), 1000, { meanMs: 250, cv }, createRng(5)).service, m = mean(s);
    expect(Math.abs(m / 250 - 1)).toBeLessThan(0.03);
    expect(Math.abs(Math.sqrt(mean(s.map((v) => (v - m) ** 2))) / m - cv)).toBeLessThan(0.12);
  }
});

describe("holds for any traffic", () => {
  const traffic = fc.array(fc.integer({ min: 0, max: 12 }), { minLength: 5, maxLength: 60 });
  const work = (c: number[], seed: number) => makeWorkload(Float64Array.from(c), 1000, { meanMs: 700, cv: 1.5 }, createRng(seed));

  it("another worker never makes anyone wait longer", () => {
    fc.assert(fc.property(traffic, fc.integer(), fc.integer({ min: 1, max: 8 }), (c, seed, k) => {
      const w = work(c, seed), a = waits(w, k), b = waits(w, k + 1);
      return a.every((v, i) => b[i] <= v + 1e-6);
    }));
  });

  it("the size it recommends meets the target, and one fewer does not", () => {
    fc.assert(fc.property(traffic, fc.integer(), fc.integer({ min: 1, max: 60 }), (c, seed, guess) => {
      const w = work(c, seed), t = { waitMs: 500, percentile: 0.9 }, k = workersFor(w, t, guess);
      const late = (n: number) => metrics(w, waits(w, n), n, t).lateShare;
      return late(k) <= 0.1 + 1e-9 && (k === 1 || late(k - 1) > 0.1);
    }));
  });

  it("the backlog matches a direct count", () => {
    fc.assert(fc.property(traffic, fc.integer(), (c, seed) => {
      const w = work(c, seed), wait = waits(w, 2), b = backlog(w, wait, 1000);
      return b.every((v, i) => {
        const t = (i + 1) * 1000;
        let n = 0;
        for (let j = 0; j < wait.length; j++) if (w.arrivals[j] < t && w.arrivals[j] + wait[j] >= t) n++;
        return v === n;
      });
    }));
  });
});
