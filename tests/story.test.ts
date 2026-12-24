import { expect, it } from "vitest";
import { createRng, shuffled } from "@/core/rng";
import { longestRun, reservoir, squeeze } from "@/core/story";
import { nileMinima } from "./helpers";

it("the figures printed on the site are true of the record", () => {
  const x = nileMinima(), low = longestRun(x, "below"), high = longestRun(x, "above"), rng = createRng(1);
  expect([622 + low.from, 622 + low.to, low.length]).toEqual([758, 790, 33]);
  expect([622 + high.from, 622 + high.to, high.length]).toEqual([1099, 1131, 33]);
  const runs = Array.from({ length: 501 }, () => longestRun(shuffled(x, rng), "below").length).sort((a, b) => a - b);
  expect(runs[250]).toBe(8);
  // "a new lowest mark": 981
  expect(622 + x.indexOf(Math.min(...x))).toBe(981);
  const ranges = Array.from({ length: 101 }, () => reservoir(shuffled(x, rng)).range).sort((a, b) => a - b);
  expect(ranges[50] / reservoir(x).range).toBeLessThan(0.3);
});

it("squeeze keeps the peak", () => {
  const s = squeeze(Float64Array.from([0, 0, 9, 0, 1, 1]), 3);
  expect([...s.max]).toEqual([0, 9, 1]);
  expect([...s.mean]).toEqual([0, 4.5, 1]);
});
