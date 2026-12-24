import { gzipSync } from "node:zlib";
import { expect, it } from "vitest";
import { fromPrometheus, latest, readFile, timeOf } from "@/core/ingest/parse";

const text = (s: string) => new Blob([s]);

it("reads the time formats logs really use", () => {
  const t = Date.UTC(1995, 6, 1, 4, 0, 1);
  expect(timeOf('199.72.81.55 - - [01/Jul/1995:00:00:01 -0400] "GET /history/apollo/ HTTP/1.0" 200 6245')).toBe(t);
  expect(timeOf('{"time":"1995-07-01T00:00:01-04:00","path":"/"}')).toBe(t);
  expect(timeOf("1995-07-01 04:00:01,000 INFO started")).toBe(t);
  expect(timeOf("ts=1766563200 job=42")).toBe(1766563200_000);
  expect(timeOf("ts=1766563200123 job=42")).toBe(1766563200_123);
  expect(timeOf("no time here, id 12345")).toBeNull();
});

it("counts log lines in any order and reports unreadable ones", async () => {
  const at = (s: number) => `h - - [01/Jul/1995:00:00:0${s} +0000] "GET /" 200 1`;
  const r = await readFile(text([at(3), at(0), "garbage", at(3), at(1), ""].join("\n")));
  expect([...r.series.counts]).toEqual([1, 1, 0, 2]);
  expect(r).toMatchObject({ format: "log", read: 5, silt: 1, firstSilt: 3 });
});

it("reads gzip", async () => {
  const r = await readFile(new Blob([gzipSync("2026-01-01T00:00:00Z a\n2026-01-01T00:00:02Z b\n")]));
  expect([...r.series.counts]).toEqual([1, 0, 1]);
});

it("reads a table of time and count, with a header and a missing row", async () => {
  const r = await readFile(text("time,requests\n2026-01-01T00:00:00Z,5\n2026-01-01T00:01:00Z,7\n2026-01-01T00:03:00Z,2\n2026-01-01T00:04:00Z,1\n"));
  expect(r).toMatchObject({ format: "table", silt: 0 });
  expect(r.series.binMs).toBe(60_000);
  expect([...r.series.counts]).toEqual([5, 7, 0, 2, 1]);
});

it("adds up Prometheus series and turns rates into counts", () => {
  const r = fromPrometheus({ status: "success", data: { result: [{ values: [[100, "2"], [115, "4"]] }, { values: [[100, "1"], [115, "NaN"]] }] } });
  expect(r.series.binMs).toBe(15_000);
  expect([...r.series.counts]).toEqual([45, 60]);
});

it("explains itself when there is nothing to read", async () => {
  await expect(readFile(text("hello\nworld\n"))).rejects.toThrow(/No timestamps found/);
});

it("keeps the latest stretch of a long record", () => {
  const s = latest({ start: 0, binMs: 1000, counts: Float64Array.from([9, 9, 1, 2, 3]) }, 6);
  expect(s.start).toBe(2000);
  expect([...s.counts]).toEqual([1, 2, 3]);
});
