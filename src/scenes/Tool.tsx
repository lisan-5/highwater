import { useCallback, useEffect, useRef, useState } from "react";
import type { MemoryReading, RunMetrics, Sizing } from "../core/types";
import { Burin, water, type P } from "../engrave/burin";
import { duration, percent, whole } from "../ui/format";
import { useInk } from "../ui/useInk";
import type { Ask, Job, Opened, Source, Tell } from "../workers/protocol";

type Kind = Sizing["kind"];
type Pick = Source | "file";
interface Form {
  mean: string;
  cv: string;
  wait: string;
  percentile: string;
}

const PRESET: Record<Pick, Form> = {
  nasa: { mean: "5", cv: "1", wait: "60", percentile: "0.99" },
  bellcore: { mean: "0.02", cv: "1", wait: "0.1", percentile: "0.99" },
  file: { mean: "0.2", cv: "1", wait: "1", percentile: "0.99" },
};
const NAMES: Record<Source, string> = { nasa: "NASA’s web server, one week of July 1995", bellcore: "Bellcore’s office network, 52 minutes of August 1989" };
const ROWS: { kind: Kind; label: string }[] = [
  { kind: "textbook-mean", label: "Textbook, average traffic" },
  { kind: "textbook-peak", label: "Textbook, busiest hour" },
  { kind: "forgotten", label: "This traffic with its memory shuffled away" },
  { kind: "river", label: "What this record needed" },
  { kind: "futures", label: "Enough for 9 in 10 simulated futures" },
];

function toJob(f: Form): Job | string {
  const mean = +f.mean, wait = +f.wait;
  if (!(mean > 0) || mean > 86_400) return "Time per job must be a number of seconds above 0.";
  if (!(wait >= 0) || f.wait.trim() === "") return "The longest wait must be 0 seconds or more.";
  return { spec: { meanMs: mean * 1000, cv: +f.cv }, target: { waitMs: wait * 1000, percentile: +f.percentile } };
}

function memoryLine(m: MemoryReading): string {
  const h = `H is ${m.h.toFixed(2)}, where 0.5 means no memory.`;
  if (m.verdict === "too-short") return "This record is too short or too even to measure its memory. The sizes below still hold for the record itself.";
  if (m.verdict === "none") return `This traffic shows no memory. ${h} The textbook should do.`;
  if (m.verdict === "some") return `This traffic has some memory. ${h}`;
  if (m.verdict === "drifting") return `This traffic drifts: its level itself keeps moving. ${h} Treat any fixed size with care, and scale with demand if you can.`;
  return `This traffic remembers strongly. ${h}${m.hi >= 1 ? " It is close to drifting, so treat the futures as a rough guide." : ""}`;
}

export function Tool() {
  const worker = useRef<Worker>(null), ids = useRef(0), busy = useRef(false), wanted = useRef<number | null>(null), section = useRef<HTMLElement>(null), picker = useRef<HTMLInputElement>(null), touched = useRef(false);
  const [pick, setPick] = useState<Pick>("nasa"), [name, setName] = useState(NAMES.nasa), [form, setForm] = useState<Form>(PRESET.nasa);
  const [opened, setOpened] = useState<Opened | null>(null), [memory, setMemory] = useState<MemoryReading | null>(null), [error, setError] = useState<string | null>(null);
  const [sizes, setSizes] = useState<Partial<Record<Kind, number>>>({}), [progress, setProgress] = useState({ done: 0, of: 40, spread: [] as number[] }), [sized, setSized] = useState(false);
  const [workers, setWorkers] = useState(0), [tried, setTried] = useState<{ metrics: RunMetrics; backlog: Float32Array } | null>(null), [scale, setScale] = useState(0);
  const [over, setOver] = useState(false), [copied, setCopied] = useState(false), formNow = useRef(form), latestId = useRef(0);

  const hear = useRef<(m: Tell) => void>(() => {});
  /** The simulator starts with the first question, whoever asks it. */
  const send = useCallback((m: Ask) => {
    if (!worker.current) {
      const w = new Worker(new URL("../workers/river.worker.ts", import.meta.url), { type: "module" });
      w.onmessage = (e: MessageEvent<Tell>) => hear.current(e.data);
      w.onerror = () => setError("The simulator could not start in this browser.");
      worker.current = w;
    }
    worker.current.postMessage(m);
  }, []);
  const attempt = useCallback((n: number) => {
    setWorkers(n);
    if (busy.current) return void (wanted.current = n);
    busy.current = true;
    send({ type: "try", id: latestId.current, workers: n });
  }, [send]);
  const size = useCallback((f: Form) => {
    const job = toJob(f);
    if (typeof job === "string") return setError(job);
    setError(null);
    setSizes({});
    setSized(false);
    setTried(null);
    setScale(0);
    setProgress({ done: 0, of: 40, spread: [] });
    touched.current = busy.current = false;
    wanted.current = null;
    send({ type: "size", id: (latestId.current = ++ids.current), job });
  }, [send]);

  const begin = useCallback((what: Pick, file?: File) => {
    setPick(what);
    setName(file ? file.name : NAMES[what as Source]);
    formNow.current = PRESET[what];
    setForm(PRESET[what]);
    setOpened(null);
    setMemory(null);
    setSizes({});
    setTried(null);
    setError(null);
    setSized(false);
    const id = (latestId.current = ++ids.current);
    if (file) send({ type: "file", id, file });
    else send({ type: "open", id, source: what as Source });
  }, [send]);

  useEffect(() => {
    hear.current = (m) => {
      if (m.id !== latestId.current) return;
      if (m.type === "opened") setOpened(m.opened);
      else if (m.type === "memory") {
        setMemory(m.memory);
        size(formNow.current);
      } else if (m.type === "step") {
        setSizes((s) => ({ ...s, [m.kind]: m.workers }));
        if (m.kind === "futures") setProgress({ done: m.done, of: m.of, spread: m.spread });
        // open at the textbook's answer, so the first thing you see is the flood it allows
        if (m.kind === "textbook-mean" && !touched.current) attempt(m.workers);
      } else if (m.type === "sized") setSized(true);
      else if (m.type === "tried") {
        setTried({ metrics: m.metrics, backlog: m.backlog });
        setScale((s) => s || Math.max(10, m.backlog.reduce((a, b) => Math.max(a, b), 0)));
        busy.current = false;
        if (wanted.current !== null) {
          const n = wanted.current;
          wanted.current = null;
          attempt(n);
        }
      } else {
        setError(m.message);
        busy.current = false;
      }
    };
  }, [attempt, size]);

  useEffect(() => {
    const el = section.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      if (!worker.current) begin("nasa");
    }, { rootMargin: "700px" });
    io.observe(el);
    return () => {
      io.disconnect();
      worker.current?.terminate();
      worker.current = null;
    };
  }, [begin]);

  const ink = useInk(({ ctx, W, H, c }) => {
    const b = new Burin(ctx, 12), mid = H * 0.42, floor = H - 6;
    ctx.fillStyle = c.ink;
    if (opened) {
      const r = opened.river, most = r.reduce((a, v) => Math.max(a, v), 1e-9);
      for (let x = 1; x < W; x += 2.3) {
        const v = r[Math.min(r.length - 1, Math.floor((x / W) * r.length))];
        b.line(x, mid - 24, x, mid - 24 - (v / most) * (mid - 34), 1, 0.15);
      }
    }
    b.line(0, mid - 23, W, mid - 23, 1.4, 0.2);
    ctx.font = "italic 18px Castoro, serif";
    ctx.fillText("jobs arriving", 2, mid - 4);
    if (tried && scale) {
      const q = tried.backlog, h = (v: number) => (Math.log1p(v) / Math.log1p(scale)) * (floor - mid - 26);
      water(b, { x0: 0, x1: W, bottom: floor }, (x) => floor - Math.min(floor - mid - 14, h(q[Math.min(q.length - 1, Math.max(0, Math.floor((x / W) * q.length)))])), { paper: c.paper, line: c.silt });
      ctx.fillStyle = c.ink;
      if (scale > 40) {
        ctx.font = "11px 'Martian Mono Variable', monospace";
        for (const v of [10, 100, 1000, 10_000, 100_000]) if (v < scale) {
          b.line(W - 10, floor - h(v), W, floor - h(v), 1.2, 0);
          ctx.textAlign = "right";
          ctx.lineWidth = 5;
          ctx.strokeStyle = c.paper;
          ctx.strokeText(whole(v), W - 14, floor - h(v) + 4);
          ctx.fillText(whole(v), W - 14, floor - h(v) + 4);
        }
        ctx.textAlign = "left";
      }
    }
    b.line(0, floor + 1, W, floor + 1, 2.2, 0.3);
    ctx.font = "italic 18px Castoro, serif";
    ctx.lineWidth = 6;
    ctx.strokeStyle = c.paper;
    ctx.strokeText("jobs waiting", 2, floor - 8);
    ctx.fillText("jobs waiting", 2, floor - 8);
  }, [opened, tried, scale]);

  const dots = useInk(({ ctx, W, H, c }) => {
    const s = progress.spread;
    if (!s.length) return;
    const lo = Math.min(...s) - 1, hi = Math.max(...s) + 1, x = (v: number) => 16 + ((v - lo) / (hi - lo)) * (W - 32), b = new Burin(ctx, 2), seen = new Map<number, number>();
    const tall = Math.min(8, (H - 34) / Math.max(...[...new Set(s)].map((v) => s.filter((u) => u === v).length)));
    ctx.fillStyle = c.silt;
    for (const v of s) {
      const k = seen.get(v) ?? 0;
      seen.set(v, k + 1);
      const p: P[] = [[x(v) - 5, H - 26 - k * tall], [x(v) + 5, H - 26 - k * tall]];
      b.cut(p, Math.min(5, tall * 0.65), 0.2);
    }
    ctx.fillStyle = c.ink;
    b.line(4, H - 20, W - 4, H - 20, 1.3, 0.2);
    ctx.font = "11px 'Martian Mono Variable', monospace";
    ctx.textAlign = "center";
    for (const v of new Set([s[0], sizes.futures ?? s[0], s[s.length - 1]])) ctx.fillText(whole(v), x(v), H - 4);
  }, [progress, sizes]);

  const change = (k: keyof Form, value: string, now = false) => {
    const next = { ...form, [k]: value };
    formNow.current = next;
    setForm(next);
    if (now && memory) size(next);
  };
  const take = (n: number) => {
    touched.current = true;
    attempt(n);
  };
  const plan = sizes.river && sizes.futures ? Math.max(sizes.river, sizes.futures) : null, text = sizes["textbook-mean"], share = percent(+form.percentile), m = tried?.metrics;
  const most = Math.max(4, Math.ceil(Math.max(plan ?? 0, progress.spread[progress.spread.length - 1] ?? 0, sizes["textbook-peak"] ?? 0, text ?? 0) * 1.25));
  const report = () => [
    `Highwater reading: ${name}`,
    opened ? `${whole(opened.jobs)} jobs over ${duration(opened.spanMs)}` : "",
    `Each job takes ${form.mean} s on average (spread ${form.cv}). Goal: ${share} start within ${form.wait} s.`,
    memory ? memoryLine(memory) : "",
    ...ROWS.map((r) => `${r.label}: ${sizes[r.kind] ?? "?"} workers`),
    plan ? `Plan for ${plan} workers.` : "",
  ].filter(Boolean).join("\n");

  return (
    <section
      id="tool"
      className="plate"
      ref={section}
      aria-labelledby="tool-h"
      data-over={over}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={(e) => e.currentTarget.contains(e.relatedTarget as Node) || setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const f = e.dataTransfer.files[0];
        if (f) begin("file", f);
      }}
    >
      <h2 id="tool-h">Now read your own river.</h2>
      <p className="lead">
        Drop a log file anywhere on this plate, or start with a real one. Access logs, lines with a date and time, tables of time and count, and
        Prometheus JSON all work, gzipped or not. Your file is read in this tab and never uploaded.
      </p>
      <div className="sources" role="group" aria-label="Choose a record">
        <button aria-pressed={pick === "nasa"} onClick={() => begin("nasa")}>
          NASA web server, 1995
        </button>
        <button aria-pressed={pick === "bellcore"} onClick={() => begin("bellcore")}>
          Bellcore network, 1989
        </button>
        <button aria-pressed={pick === "file"} onClick={() => picker.current?.click()}>
          Your own file
        </button>
        <input
          ref={picker}
          type="file"
          hidden
          aria-label="Choose a log file"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) begin("file", f);
            e.target.value = "";
          }}
        />
      </div>

      <form
        className="job"
        onSubmit={(e) => {
          e.preventDefault();
          size(form);
        }}
      >
        <label>
          If each job takes
          <span>
            <input inputMode="decimal" value={form.mean} onChange={(e) => change("mean", e.target.value)} onBlur={() => memory && size(form)} aria-label="Average seconds per job" /> s
          </span>
        </label>
        <label>
          and times vary
          <select value={form.cv} onChange={(e) => change("cv", e.target.value, true)}>
            <option value="0.3">a little</option>
            <option value="1">as usual</option>
            <option value="2.5">a lot</option>
          </select>
        </label>
        <label>
          then
          <select value={form.percentile} onChange={(e) => change("percentile", e.target.value, true)} aria-label="Share of jobs">
            <option value="0.95">95%</option>
            <option value="0.99">99%</option>
            <option value="0.999">99.9%</option>
          </select>
        </label>
        <label>
          should start within
          <span>
            <input inputMode="decimal" value={form.wait} onChange={(e) => change("wait", e.target.value)} onBlur={() => memory && size(form)} aria-label="Longest wait in seconds" /> s
          </span>
        </label>
        <button type="submit" hidden>
          Size it
        </button>
      </form>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      <p className="verdict" role="status">
        {plan && sized ? (
          <>
            Plan for <strong>{whole(plan)}</strong> {plan === 1 ? "worker" : "workers"}.
          </>
        ) : error ? (
          "Nothing to size yet."
        ) : !memory ? (
          "Reading the record…"
        ) : (
          <>
            Simulating futures: <strong>{progress.done}</strong> of {progress.of}
          </>
        )}
      </p>
      <p className="under">
        {memory ? memoryLine(memory) : " "} {opened?.notes.join(" ")}
      </p>

      <figure>
        <canvas ref={ink} className="chart tall" role="img" aria-label={m ? `With ${workers} workers, ${percent(m.lateShare)} of jobs wait longer than ${form.wait} seconds and the longest queue is ${whole(m.maxQueue)}.` : "Traffic over time."} />
        <figcaption>
          <span>
            {name}
            {opened && `: ${whole(opened.jobs)} jobs in ${duration(opened.spanMs)}`}. Water is on a log scale.
          </span>
          <span>Pl. 5</span>
        </figcaption>
      </figure>

      <label className="slide">
        <span>
          <strong>{workers || "…"}</strong> {workers === 1 ? "worker" : "workers"}
        </span>
        <input type="range" min={1} max={most} value={Math.min(workers || 1, most)} disabled={!tried} onChange={(e) => take(+e.target.value)} aria-label="Workers" />
      </label>
      <dl className="readings">
        <div>
          <dt>wait too long</dt>
          <dd>{m ? percent(m.lateShare) : "…"}</dd>
        </div>
        <div>
          <dt>1 in 100 waits over</dt>
          <dd>{m ? duration(m.p99WaitMs) : "…"}</dd>
        </div>
        <div>
          <dt>longest queue</dt>
          <dd>{m ? whole(m.maxQueue) : "…"}</dd>
        </div>
        <div>
          <dt>time spent busy</dt>
          <dd>{m ? percent(m.utilisation) : "…"}</dd>
        </div>
      </dl>

      <div className="pair">
        <ul className="ways">
          {ROWS.map((r) => (
            <li key={r.kind}>
              <button disabled={!sizes[r.kind]} aria-pressed={!!sizes[r.kind] && sizes[r.kind] === workers} onClick={() => take(sizes[r.kind]!)}>
                <strong>{sizes[r.kind] ?? "·"}</strong> <span>{r.label}</span>
              </button>
            </li>
          ))}
        </ul>
        <div>
          <figure>
            <canvas ref={dots} className="chart small" role="img" aria-label={`Workers needed in each simulated future, from ${progress.spread[0] ?? 0} to ${progress.spread[progress.spread.length - 1] ?? 0}.`} />
            <figcaption>
              <span>Workers needed in each future. Every future keeps your surges and your daily rhythm, in a new order with the same memory.</span>
            </figcaption>
          </figure>
          <p className="actions">
            <button
              disabled={!sized}
              onClick={() => {
                void navigator.clipboard.writeText(report()).then(() => {
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1800);
                }, () => setError("The browser would not let Highwater copy. Select the text instead."));
              }}
            >
              {copied ? "Copied" : "Copy this reading"}
            </button>
          </p>
        </div>
      </div>
    </section>
  );
}
