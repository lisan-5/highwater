import { expect, it } from "vitest";
import { buildDam, forget, future } from "@/core/dam";
import { fgn } from "@/core/fgn";
import { localWhittle, measureMemory } from "@/core/hurst";
import { createRng } from "@/core/rng";
import { mean } from "./helpers";
import type { DamResult, Series } from "@/core/types";

const of = (d: DamResult, kind: string) => d.sizings.find((s) => s.kind === kind)!.workers;
const jobs = { meanMs: 5000, cv: 1 }, target = { waitMs: 60_000, percentile: 0.99 };
const traffic = (h: number, seed: number): Series => {
  const rng = createRng(seed), z = fgn(720, h, rng);
  return { start: null, binMs: 60_000, counts: z.map((v) => rng.poisson(Math.max(2, 120 * (1 + 0.5 * v)))) };
};

it("futures keep every reading and the memory they were given", () => {
  const rng = createRng(9), counts = Float64Array.from({ length: 4096 }, () => rng.poisson(20)), f = future({ start: null, binMs: 1000, counts }, 0.85, rng);
  expect(f.slice().sort()).toEqual(counts.slice().sort());
  expect(Math.abs(localWhittle(f) - 0.85)).toBeLessThan(0.08);
});

it("forgetting keeps the day and the total, and loses only the memory", () => {
  const rng = createRng(12), z = fgn(144 * 14, 0.9, rng), day = (i: number) => 60 + 40 * Math.sin((2 * Math.PI * i) / 144);
  const s: Series = { start: 0, binMs: 600_000, counts: z.map((v, i) => rng.poisson(Math.max(1, day(i) * (1 + 0.25 * v)))) };
  const f = forget(s, rng), sum = (v: Float64Array) => v.reduce((a, b) => a + b, 0);
  const noon = (v: Float64Array) => mean(v.filter((_, i) => i % 144 >= 30 && i % 144 < 42)), night = (v: Float64Array) => mean(v.filter((_, i) => i % 144 >= 102 && i % 144 < 114));
  expect(Math.abs(sum(f) / sum(s.counts) - 1)).toBeLessThan(0.02);
  expect(noon(f) / night(f)).toBeGreaterThan(3.5);
  expect(measureMemory(s).verdict).toBe("strong");
  expect(measureMemory({ ...s, counts: f }).h).toBeLessThan(0.6);
});

it("traffic that remembers needs more workers than the same traffic shuffled", () => {
  const d = buildDam(traffic(0.87, 4), 0.87, jobs, target, { futures: 12 });
  expect(of(d, "textbook-mean")).toBeLessThan(of(d, "forgotten"));
  expect(of(d, "forgotten")).toBeLessThan(of(d, "futures"));
  expect(d.atRecommended.lateShare).toBeLessThanOrEqual(0.01);
  expect(d.atTextbook.lateShare).toBeGreaterThan(0.01);
});

it("the same seed gives the same answer", () => {
  const s = traffic(0.7, 2), run = () => buildDam(s, 0.7, jobs, target, { seed: 5, futures: 6 });
  expect(run()).toEqual(run());
});

it("says so when there is no traffic", () => {
  expect(() => buildDam({ start: null, binMs: 1000, counts: new Float64Array(300) }, 0.5, jobs, target)).toThrow(/no traffic/i);
});
