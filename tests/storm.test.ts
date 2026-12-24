import { expect, it } from "vitest";
import { STORM, Storm } from "@/core/storm";

const run = (s: Storm, seconds: number) => {
  let good = 0;
  for (let i = 0; i < seconds * 10; i++) good += s.step().good / (seconds * 10);
  return good;
};

it("serves everyone before the surge", () => expect(run(new Storm(), 30)).toBeCloseTo(STORM.arrivals, 0));

it("stays broken long after the surge has passed, because callers keep retrying", () => {
  const s = new Storm();
  run(s, 5);
  s.surge();
  run(s, 60);
  expect(run(s, 120)).toBeLessThan(5);
});

it("recovers by itself when callers do not retry", () => {
  const s = new Storm({ ...STORM, retries: 0 });
  s.surge();
  run(s, 90);
  expect(run(s, 30)).toBeCloseTo(STORM.arrivals, 0);
});

it("recovers once the spillway opens, and stays well after it closes", () => {
  const s = new Storm();
  s.surge();
  run(s, 60);
  s.spillway = true;
  run(s, 60);
  expect(run(s, 30)).toBeCloseTo(STORM.arrivals, 0);
  s.spillway = false;
  expect(run(s, 60)).toBeCloseTo(STORM.arrivals, 0);
});
