// Turns the raw downloads in data/raw into the small files the site ships in public/data.
// Run: node scripts/build-data.mjs [nile] [bellcore] [nasa]
import { createReadStream, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { createGunzip } from "node:zlib";

const raw = (p) => new URL(`../data/raw/${p}`, import.meta.url);
const out = (p) => new URL(`../public/data/${p}`, import.meta.url);
mkdirSync(out(""), { recursive: true });
const want = process.argv.slice(2), on = (k) => !want.length || want.includes(k);
const bin = (name, arr, meta) => {
  const max = arr.reduce((a, b) => Math.max(a, b), 0), T = max < 65536 ? Uint16Array : Uint32Array;
  writeFileSync(out(`${name}.bin`), Buffer.from(T.from(arr).buffer));
  writeFileSync(out(`${name}.json`), JSON.stringify({ ...meta, type: T === Uint16Array ? "u16le" : "u32le", bins: arr.length, total: arr.reduce((a, b) => a + b, 0) }));
  console.log(name, { bins: arr.length, total: arr.reduce((a, b) => a + b, 0), max });
};

if (on("nile")) {
  const src = readFileSync(raw("nile-minima/NileMin.R"), "latin1");
  const values = src.slice(src.indexOf("c(") + 2, src.indexOf(")", src.indexOf("c("))).match(/-?\d+/g).map((v) => 1000 + +v);
  if (values.length !== 663) throw new Error(`expected 663 Nile minima, got ${values.length}`);
  writeFileSync(out("nile-minima.json"), JSON.stringify({ firstYear: 622, values }));
  const flow = readFileSync(raw("nile-flow/Nile.csv"), "utf8").trim().split(/\r?\n/).slice(1).map((l) => +l.split(",").at(-1));
  if (flow.length !== 100) throw new Error(`expected 100 Aswan flows, got ${flow.length}`);
  writeFileSync(out("nile-flow.json"), JSON.stringify({ firstYear: 1871, values: flow }));
  console.log("nile", { minima: values.length, lowest: Math.min(...values), highest: Math.max(...values), flow: flow.length });
}

if (on("bellcore")) {
  const text = readFileSync(raw("bellcore/BC-pAug89.TL"), "latin1"), packets = [], bytes = [];
  let n = 0, last = 0;
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    const [t, size] = line.trim().split(/\s+/).map(Number), b = Math.floor(t * 10);
    packets[b] = (packets[b] ?? 0) + 1;
    bytes[b] = (bytes[b] ?? 0) + size;
    n++;
    last = t;
  }
  if (n !== 1_000_000) throw new Error(`expected 1,000,000 packets, got ${n}`);
  const full = Math.floor(last * 10); // drop the last, partly filled bin
  const fill = (a) => Array.from({ length: full }, (_, i) => a[i] ?? 0);
  console.log("bellcore span", last, "s");
  bin("bellcore-packets", fill(packets), { binMs: 100, start: null });
  bin("bellcore-bytes", fill(bytes), { binMs: 100, start: null });
}

if (on("nasa")) {
  const MON = { Jul: 6, Aug: 7 };
  const read = async (file) => {
    const counts = new Map();
    let lines = 0, silt = 0;
    const rl = createInterface({ input: createReadStream(raw(`nasa-http/${file}`)).pipe(createGunzip()).setEncoding("latin1"), crlfDelay: Infinity });
    for await (const line of rl) {
      if (!line) continue;
      lines++;
      const m = /\[(\d\d)\/(Jul|Aug)\/1995:(\d\d):(\d\d):(\d\d) -0400\]/.exec(line);
      if (!m) { silt++; continue; }
      const s = Date.UTC(1995, MON[m[2]], +m[1], +m[3] + 4, +m[4], +m[5]) / 1000, b = Math.floor(s / 10);
      counts.set(b, (counts.get(b) ?? 0) + 1);
    }
    return { file, counts, lines, silt };
  };
  for (const { file, counts, lines, silt } of await Promise.all(["NASA_access_log_Jul95.gz", "NASA_access_log_Aug95.gz"].map(read))) {
    let first = Infinity, end = -Infinity;
    for (const k of counts.keys()) { first = Math.min(first, k); end = Math.max(end, k); }
    const arr = Array.from({ length: end - first + 1 }, (_, i) => counts.get(first + i) ?? 0);
    let gap = 0, run = 0, at = 0;
    arr.forEach((v, i) => { run = v ? 0 : run + 1; if (run > gap) { gap = run; at = i - run + 1; } });
    console.log(file, { lines, silt, longestSilenceHours: +(gap / 360).toFixed(1), from: new Date((first + at) * 1e4).toISOString() });
    bin(file.includes("Jul") ? "nasa-jul95" : "nasa-aug95", arr, { binMs: 10_000, start: first * 10_000 });
  }
}
