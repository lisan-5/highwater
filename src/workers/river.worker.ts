import { damSteps } from "../core/dam";
import { measureMemory } from "../core/hurst";
import { latest, readFile } from "../core/ingest/parse";
import { backlog, makeWorkload, metrics, totalJobs, waits, type Workload } from "../core/queue";
import { createRng } from "../core/rng";
import { squeeze } from "../core/story";
import type { MemoryReading, Series } from "../core/types";
import type { Ask, Job, Source, Tell } from "./protocol";

const SEED = 1951, MAX_JOBS = 1_200_000, COLUMNS = 900;
const tell = (m: Tell) => self.postMessage(m);
const breathe = () => new Promise<void>((r) => setTimeout(r, 0));

let series: Series | null = null, memory: MemoryReading | null = null, job: Job | null = null, load: Workload | null = null;
let current = 0;

async function bundled(source: Source): Promise<Series> {
  const name = source === "nasa" ? "nasa-jul95" : "bellcore-packets";
  const get = async (ext: string) => {
    const r = await fetch(`/data/${name}.${ext}`);
    if (!r.ok) throw new Error("The record could not be fetched. Check your connection and try again.");
    return r;
  };
  const [meta, raw] = await Promise.all([get("json").then((r) => r.json() as Promise<{ binMs: number; start: number | null }>), get("bin").then((r) => r.arrayBuffer())]);
  const s: Series = { ...meta, counts: Float64Array.from(new Uint16Array(raw)) }, day = 86_400_000 / s.binMs;
  // one full week, 4 to 10 July
  return source === "nasa" ? { ...s, start: (s.start ?? 0) + 3 * 86_400_000, counts: s.counts.slice(3 * day, 10 * day) } : s;
}

async function open(id: number, read: () => Promise<{ series: Series; notes: string[] }>) {
  current = id;
  series = memory = load = null;
  const got = await read();
  if (id !== current) return;
  const kept = latest(got.series, MAX_JOBS);
  if (kept !== got.series) got.notes.push(`The simulator uses the latest ${MAX_JOBS.toLocaleString("en-US")} jobs.`);
  series = kept;
  tell({ type: "opened", id, opened: { jobs: totalJobs(kept), spanMs: kept.counts.length * kept.binMs, start: kept.start, river: squeeze(kept.counts, COLUMNS).mean, notes: got.notes } });
  await breathe();
  if (id !== current) return;
  memory = measureMemory(kept, { shuffles: 39 });
  tell({ type: "memory", id, memory });
}

async function size(id: number, next: Job) {
  current = id;
  job = next;
  load = null;
  if (!series || !memory) return;
  for (const step of damSteps(series, memory.h, next.spec, next.target, { seed: SEED, futures: totalJobs(series) > 700_000 ? 20 : 40 })) {
    if (id !== current) return;
    tell({ type: "step", id, ...step });
    await breathe();
  }
  if (id === current) tell({ type: "sized", id });
}

function attempt(id: number, workers: number) {
  if (!series || !job) return;
  load ??= makeWorkload(series.counts, series.binMs, job.spec, createRng(SEED));
  const w = waits(load, workers);
  tell({ type: "tried", id, metrics: metrics(load, w, workers, job.target), backlog: squeeze(backlog(load, w, series.binMs), COLUMNS).max });
}

self.onmessage = async ({ data: m }: MessageEvent<Ask>) => {
  try {
    if (m.type === "open") await open(m.id, async () => ({ series: await bundled(m.source), notes: [] }));
    else if (m.type === "file")
      await open(m.id, async () => {
        const r = await readFile(m.file), notes: string[] = [];
        if (r.silt) notes.push(`${r.silt.toLocaleString("en-US")} of ${r.read.toLocaleString("en-US")} lines were silt: no readable time (first at line ${r.firstSilt?.toLocaleString("en-US")}).`);
        return { series: r.series, notes };
      });
    else if (m.type === "size") await size(m.id, m.job);
    else attempt(m.id, m.workers);
  } catch (e) {
    tell({ type: "failed", id: m.id, message: e instanceof Error ? e.message : "Something went wrong while reading." });
  }
};
