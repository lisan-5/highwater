import { useRef, useState } from "react";
import { STORM, Storm, type StormReading } from "../core/storm";
import { Burin, noise, water } from "../engrave/burin";
import { calm, useInk } from "../ui/useInk";
import { whole } from "../ui/format";

const SPEED = 2, KEEP = 600;
const start = () => {
  const s = new Storm();
  for (let i = 0; i < 20; i++) s.step();
  return s;
};

export function Spillway() {
  const sim = useRef<Storm>(null), past = useRef<number[]>([]), clock = useRef({ t: 0, told: 0, gate: 0 });
  const [open, setOpen] = useState(false), [flooded, setFlooded] = useState(false), [tick, setTick] = useState(0);
  const [now, setNow] = useState<StormReading>({ queue: 0, offered: STORM.arrivals, good: STORM.arrivals, shed: 0 });
  const run = (steps: number) => {
    const s = (sim.current ??= start());
    let r: StormReading = now;
    for (let i = 0; i < steps; i++) {
      r = s.step();
      past.current.push(r.good);
    }
    past.current.splice(0, Math.max(0, past.current.length - KEEP));
    return r;
  };

  const ink = useInk(({ ctx, W, H, c, t, still }) => {
    const k = clock.current, steps = still ? 0 : Math.min(10, Math.floor((t - k.t) * 10 * SPEED));
    if (steps > 0) {
      k.t = t;
      const r = run(steps);
      if (t - k.told > 0.2) {
        k.told = t;
        setNow(r);
      }
    }
    k.gate += ((open ? 1 : 0) - k.gate) * (still ? 1 : 0.12);
    const queue = sim.current?.depth() ?? 0, b = new Burin(ctx, 6), dam = W * (W < 600 ? 0.76 : 0.82), top = H * 0.36, floor = H - 14;
    // the strip on top: requests finished in time
    ctx.fillStyle = c.ink;
    const y = (v: number) => H * 0.25 - (v / 110) * H * 0.19, n = past.current.length;
    b.line(0, H * 0.25, W, H * 0.25, 1, 0.2);
    for (let x = 0; x < W; x += 2.6) {
      const v = past.current[Math.floor(n - ((W - x) / W) * KEEP)];
      if (v !== undefined && v > 0) b.line(x, H * 0.25, x, y(v), 1.1, 0.1);
    }
    ctx.font = "italic 17px Castoro, serif";
    ctx.fillText("answered in time", 2, H * 0.25 + 19);
    // the reservoir: requests waiting
    const depth = Math.min(1, Math.sqrt(queue / 6000)), level = floor - 10 - depth * (floor - top - 18);
    water(b, { x0: 0, x1: dam, bottom: floor }, (x) => level + noise(x * 0.02 + t * 0.8) * (1.5 + depth * 5) + noise(x * 0.06 - t) * 1.5, { paper: c.paper, line: c.silt }, { phase: t * 0.3 });
    ctx.fillStyle = c.ink;
    b.line(0, floor, W, floor, 2.4, 0.4);
    const w = W < 600 ? 30 : 48, sill = floor - (floor - top) * 0.34, lift = k.gate * (floor - top) * 0.2;
    ctx.fillStyle = c.paper;
    ctx.fillRect(dam, top - 8, w, floor - top + 8);
    ctx.fillStyle = c.ink;
    b.hatch(dam, top - 8, dam + w, sill - 34, 4, 1);
    b.hatch(dam, sill + 4, dam + w, floor, 4, 1);
    b.cut([[dam, floor], [dam, top - 8], [dam + w, top - 8], [dam + w, floor]], 2.2, 0.3);
    if (k.gate > 0.05) {
      ctx.fillStyle = c.silt;
      const strong = Math.min(1, 0.25 + depth + now.shed / 200);
      for (let i = 0; i < 16 * k.gate; i++) {
        const o = i * 1.9, d = Math.max(20, (W - dam - w) * (0.4 + 0.5 * strong));
        b.cut(Array.from({ length: 12 }, (_, j) => [dam + 4 + (w - 4 + d) * (j / 11), sill - o * 0.9 + (j / 11) ** 2 * (floor - sill + o * 0.9 - 4) + noise(j * 0.5 + i + t * 6) * 1.6]), (u) => 1.4 * strong * (1 - u * 0.5), 0.2);
      }
      ctx.fillStyle = c.ink;
    }
    ctx.fillStyle = c.paper;
    ctx.fillRect(dam - 5, sill - 34 - lift, 9, 40);
    ctx.fillStyle = c.ink;
    b.hatch(dam - 5, sill - 34 - lift, dam + 4, sill + 6 - lift, 2.6, 1.1);
    b.cut([[dam - 5, sill + 6 - lift], [dam - 5, sill - 34 - lift], [dam + 4, sill - 34 - lift], [dam + 4, sill + 6 - lift], [dam - 5, sill + 6 - lift]], 1.5, 0.1);
    return true;
  }, [open, tick]);

  // without motion, each action shows the pool a minute later
  const settle = () => {
    if (!calm()) return;
    setNow(run(600));
    setTick((v) => v + 1);
  };
  const stuck = flooded && !open && now.good < 40 && now.queue > 300;

  return (
    <section id="spillway" className="plate" aria-labelledby="spillway-h">
      <h2 id="spillway-h">Some floods outlive the rain.</h2>
      <p className="lead">
        This pool can answer {STORM.capacity} requests a second and gets {STORM.arrivals}. Send it a short surge. Callers give up after{" "}
        {STORM.timeout} seconds and try again, up to {STORM.retries} times, so the pool drowns in work nobody is waiting for. The surge ends. The
        flood does not.
      </p>
      <figure>
        <canvas ref={ink} className="chart tall" role="img" aria-label="A reservoir of waiting requests behind a gate, with a strip above showing how many are answered in time." />
        <figcaption>
          <span>
            {whole(now.queue)} waiting · {whole(now.offered)} arriving a second · {whole(now.good)} answered in time
          </span>
          <span>Pl. 6</span>
        </figcaption>
      </figure>
      <p className="actions">
        <button
          className="gate"
          onClick={() => {
            (sim.current ??= start()).surge();
            setFlooded(true);
            settle();
          }}
        >
          Send the surge
        </button>
        <button
          className={stuck ? "gate silt" : undefined}
          aria-pressed={open}
          onClick={() => {
            (sim.current ??= start()).spillway = !open;
            setOpen(!open);
            settle();
          }}
        >
          {open ? "Close the spillway" : "Open the spillway"}
        </button>
      </p>
      <p role="status">
        {stuck
          ? "The surge is over and almost nothing is answered in time. Adding patience will not fix this. Open the spillway."
          : open
            ? "The spillway turns away requests that cannot be finished in time and drops work whose caller has gone. Engineers call it load shedding. Once the pool is clear, you can close it."
            : flooded
              ? "Watch the strip at the top: that is the share of people who got an answer."
              : "Engineers call this a metastable failure: the overload keeps itself going after its cause has gone."}
      </p>
    </section>
  );
}
