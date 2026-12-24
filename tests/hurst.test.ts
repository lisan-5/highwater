import { describe, expect, it } from "vitest";
import { fgn } from "@/core/fgn";
import { estimateHurst, localWhittle, measureMemory } from "@/core/hurst";
import { createRng } from "@/core/rng";
import { loadSeries, mean, nileMinima } from "./helpers";

const DAY = 86_400_000;

describe("recovers a memory it was given", () => {
  for (const h of [0.5, 0.7, 0.9])
    it(`H = ${h}`, () => {
      const rng = createRng(h * 1000), runs = Array.from({ length: 12 }, () => fgn(4096, h, rng));
      expect(Math.abs(mean(runs.map(localWhittle)) - h)).toBeLessThan(0.03);
      expect(Math.abs(mean(runs.map((x) => estimateHurst(x, "dfa").h)) - h)).toBeLessThan(0.05);
      // the two older methods are known to be biased on short records, so they only get a loose check
      expect(Math.abs(mean(runs.map((x) => estimateHurst(x, "rs").h)) - h)).toBeLessThan(0.1);
      expect(Math.abs(mean(runs.map((x) => estimateHurst(x, "aggvar").h)) - h)).toBeLessThan(0.1);
    });
});

it("the 95% interval covers the truth about 95% of the time", () => {
  const rng = createRng(7), series = Array.from({ length: 150 }, () => ({ start: null, binMs: 1000, counts: fgn(2048, 0.8, rng) }));
  const hits = series.map((s) => measureMemory(s, { shuffles: 1 })).filter((r) => r.lo <= 0.8 && r.hi >= 0.8).length;
  expect(hits / 150).toBeGreaterThan(0.88);
});

it("finds strong memory in the Nile, and none once it is shuffled", () => {
  const r = measureMemory({ start: null, binMs: 365 * DAY, counts: nileMinima() });
  expect(r.verdict).toBe("strong");
  expect(r.h).toBeGreaterThan(0.75);
  expect(r.h).toBeLessThan(1);
  expect(Math.abs(r.forgottenH - 0.5)).toBeLessThan(0.05);
});

it("finds strong memory in the 1989 Bellcore trace", () => {
  expect(measureMemory(loadSeries("bellcore-bytes")).verdict).toBe("strong");
});

for (const [days, cycle] of [[10, "daily"], [21, "weekly"]] as const)
  it(`does not mistake a daily cycle for memory (${days} days)`, () => {
    const rng = createRng(3), bins = 144 * days;
    const counts = Float64Array.from({ length: bins }, (_, i) => rng.poisson(50 + 40 * Math.sin((2 * Math.PI * i) / 144)));
    const r = measureMemory({ start: 0, binMs: 600_000, counts });
    expect(r.removed).toContain(cycle);
    expect(r.h).toBeLessThan(0.6);
    // the same numbers without a clock would look like memory
    expect(localWhittle(counts)).toBeGreaterThan(0.7);
  });

it("refuses to measure a record that is too short or flat", () => {
  expect(measureMemory({ start: null, binMs: 1000, counts: new Float64Array(100).fill(3) }).verdict).toBe("too-short");
  expect(measureMemory({ start: null, binMs: 1000, counts: new Float64Array(5000).fill(3) }).verdict).toBe("too-short");
});
