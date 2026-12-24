import { expect, it } from "vitest";
import { buildDam } from "@/core/dam";
import { measureMemory } from "@/core/hurst";
import { loadSeries } from "./helpers";

it("sizes a real week of NASA's web server as a job queue", () => {
  const all = loadSeries("nasa-jul95"), day = 8640;
  const whole = measureMemory(all, { shuffles: 19 });
  const week = { ...all, start: all.start! + 3 * 864e5, counts: all.counts.slice(3 * day, 10 * day) }, r = measureMemory(week, { shuffles: 19 });
  const d = buildDam(week, r.h, { meanMs: 5000, cv: 1 }, { waitMs: 60_000, percentile: 0.99 }, { futures: 8 });
  console.log(`REAL month H ${whole.h.toFixed(2)} ${whole.verdict} ${whole.removed.join("+")} | week H ${r.h.toFixed(2)} ${r.verdict} | ${d.sizings.map((s) => `${s.kind} ${s.workers}`).join(", ")} | late at textbook ${(100 * d.atTextbook.lateShare).toFixed(0)}%`);
  expect(d.atTextbook.lateShare).toBeGreaterThan(0.01);
  expect(d.atRecommended.lateShare).toBeLessThanOrEqual(0.01);
}, 60_000);
