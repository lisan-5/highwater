import type { Series } from "../types";

export interface Intake {
  series: Series;
  format: "log" | "table" | "prometheus";
  /** Lines or samples read, and how many had no usable time. */
  read: number;
  silt: number;
  /** The first unreadable line, for the error message. */
  firstSilt: number | null;
}

const MONTHS = "JanFebMarAprMayJunJulAugSepOctNovDec";
const COMMON = /\[(\d{2})\/([A-Z][a-z]{2})\/(\d{4}):(\d{2}):(\d{2}):(\d{2}) ([+-])(\d{2})(\d{2})\]/;
const ISO = /\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:[.,]\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?/;
const EPOCH = /(?:^|[^\d.])(1\d{9}(?:\.\d+)?|1\d{12})(?![\d])/;

/** The first timestamp in a line, in epoch milliseconds. Times without a zone are read as UTC. */
export function timeOf(line: string): number | null {
  const c = COMMON.exec(line);
  if (c) {
    const month = MONTHS.indexOf(c[2]) / 3;
    if (!Number.isInteger(month) || month < 0) return null;
    const offset = (+c[8] * 60 + +c[9]) * (c[7] === "-" ? -1 : 1);
    return Date.UTC(+c[3], month, +c[1], +c[4], +c[5], +c[6]) - offset * 60_000;
  }
  const i = ISO.exec(line);
  if (i) {
    const s = i[0].replace(" ", "T").replace(",", "."), t = Date.parse(/(?:Z|[+-]\d{2}:?\d{2})$/.test(s) ? s : `${s}Z`);
    return Number.isNaN(t) ? null : t;
  }
  const e = EPOCH.exec(line);
  return e ? (e[1].length === 13 ? +e[1] : +e[1] * 1000) : null;
}

const NICE = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600].map((s) => s * 1000);
export const niceBin = (spanMs: number, bins = 60_000) => NICE.find((b) => spanMs / b <= bins) ?? NICE[NICE.length - 1];

/** Collects lines in any order and turns them into evenly spaced counts. */
export class Reader {
  private seconds = new Map<number, number>();
  private samples: { t: number; v: number }[] = [];
  private table: boolean | null = null;
  read = 0;
  silt = 0;
  firstSilt: number | null = null;

  line(text: string) {
    if (!text.trim()) return;
    this.read++;
    // "time,count" rows: exactly two fields, and the second one is a number
    const row = /^\s*"?([^",;\t]+)"?\s*[,;\t]\s*"?(-?\d+(?:\.\d+)?)"?\s*$/.exec(text);
    if (this.table === null && (row || !/^[\w "().%-]+[,;\t][\w "().%-]+$/.test(text))) this.table = !!row;
    const t = timeOf(this.table && row ? row[1] : text);
    if (t === null || (this.table && !row)) {
      // a header row is not silt
      if (this.read === 1) return void this.read--;
      this.silt++;
      this.firstSilt ??= this.read;
      return;
    }
    if (this.table && row) this.samples.push({ t, v: Math.max(0, +row[2]) });
    else {
      const s = Math.floor(t / 1000);
      this.seconds.set(s, (this.seconds.get(s) ?? 0) + 1);
    }
  }

  finish(): Intake {
    const about = { read: this.read, silt: this.silt, firstSilt: this.firstSilt };
    if (this.table && this.samples.length) return { series: fromSamples(this.samples), format: "table", ...about };
    if (!this.seconds.size) throw new Error("No timestamps found. Highwater reads access logs, lines with a date and time, and two-column tables of time and count.");
    let first = Infinity, last = -Infinity;
    for (const s of this.seconds.keys()) {
      first = Math.min(first, s);
      last = Math.max(last, s);
    }
    const binMs = niceBin((last - first + 1) * 1000), start = Math.floor((first * 1000) / binMs) * binMs;
    const counts = new Float64Array(Math.floor((last * 1000 - start) / binMs) + 1);
    for (const [s, n] of this.seconds) counts[Math.floor((s * 1000 - start) / binMs)] += n;
    return { series: { start, binMs, counts }, format: "log", ...about };
  }
}

/** Evenly spaced samples of "how many since the last one". Missing steps count as zero. */
function fromSamples(samples: { t: number; v: number }[]): Series {
  const s = [...samples].sort((a, b) => a.t - b.t);
  const gaps = s.slice(1).map((p, i) => p.t - s[i].t).filter((g) => g > 0).sort((a, b) => a - b);
  if (!gaps.length) throw new Error("The table needs at least two different times.");
  const binMs = gaps[Math.floor(gaps.length / 2)], start = s[0].t, bins = Math.round((s[s.length - 1].t - start) / binMs) + 1;
  if (bins > 5_000_000) throw new Error("The times in this table are too far apart to line up.");
  const counts = new Float64Array(bins);
  for (const p of s) counts[Math.round((p.t - start) / binMs)] += p.v;
  return { start, binMs, counts };
}

/** A Prometheus range query, read as requests per second (what rate() returns). All matching series are added up. */
export function fromPrometheus(json: unknown): Intake {
  const result = (json as { data?: { result?: { values?: [number, string][] }[] } })?.data?.result;
  if (!Array.isArray(result)) throw new Error("This JSON is not a Prometheus range query.");
  const at = new Map<number, number>();
  for (const r of result) for (const [t, v] of r.values ?? []) if (Number.isFinite(+v)) at.set(t * 1000, (at.get(t * 1000) ?? 0) + Math.max(0, +v));
  const series = fromSamples([...at].map(([t, v]) => ({ t, v })));
  return { series: { ...series, counts: series.counts.map((v) => (v * series.binMs) / 1000) }, format: "prometheus", read: at.size, silt: 0, firstSilt: null };
}

/** Read a file of any size without loading it whole. Gzip is fine; nothing is uploaded. */
export async function readFile(file: Blob & { name?: string }): Promise<Intake> {
  const head = new Uint8Array(await file.slice(0, 2).arrayBuffer()), gz = head[0] === 0x1f && head[1] === 0x8b;
  const bytes = gz ? file.stream().pipeThrough(new DecompressionStream("gzip")) : file.stream();
  const text = bytes.pipeThrough(new TextDecoderStream() as unknown as ReadableWritablePair<string, Uint8Array<ArrayBuffer>>).getReader();
  const reader = new Reader();
  let rest = "", json: string | null = null, started = false;
  for (;;) {
    const { done, value } = await text.read();
    if (done) break;
    if (!started && value.trim()) {
      started = true;
      if (/^\s*\{\s*"(status|data)"/.test(value)) json = "";
    }
    if (json !== null) {
      json += value;
      continue;
    }
    const lines = (rest + value).split(/\r?\n/);
    rest = lines.pop() ?? "";
    for (const l of lines) reader.line(l);
  }
  if (json !== null) return fromPrometheus(JSON.parse(json));
  reader.line(rest);
  return reader.finish();
}

/** Keep the most recent stretch that holds at most `max` jobs, so the simulator stays quick. */
export function latest(series: Series, max: number): Series {
  let total = 0, i = series.counts.length;
  while (i > 0 && total + series.counts[i - 1] <= max) total += series.counts[--i];
  return i === 0 ? series : { ...series, start: series.start === null ? null : series.start + i * series.binMs, counts: series.counts.slice(i) };
}
