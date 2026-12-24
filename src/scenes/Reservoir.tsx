import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import nile from "../data/nile-minima.json";
import { estimateHurst } from "../core/hurst";
import { createRng, shuffled } from "../core/rng";
import { reservoir } from "../core/story";
import { Burin, water, type P } from "../engrave/burin";
import { useInk } from "../ui/useInk";
import { percent } from "../ui/format";

const REAL = Float64Array.from(nile.values);
const read = (x: Float64Array) => ({ ...reservoir(x), rs: estimateHurst(x, "rs") });
const MEMORY = read(REAL);

export function Reservoir() {
  const [turn, setTurn] = useState(0), forgot = turn > 0;
  const now = useMemo(() => (turn ? read(shuffled(REAL, createRng(turn * 77))) : MEMORY), [turn]);
  const move = useRef({ from: MEMORY.level, to: MEMORY.level, high: MEMORY.high, low: MEMORY.low, at: -9 }), clock = useRef(0);

  const well = useInk(({ ctx, W, H, c, t, still }) => {
    clock.current = t;
    const m = move.current, k = still ? 1 : Math.min(1, (t - m.at) / 1.1), e = 1 - (1 - k) ** 3, n = REAL.length;
    const lerp = (i: number) => m.from[i] + (m.to[i] - m.from[i]) * e;
    let high = 0, low = 0;
    for (let i = 0; i < n; i++) {
      high = Math.max(high, lerp(i));
      low = Math.min(low, lerp(i));
    }
    // a shuffled river can peak higher than the real one, so keep its highest mark on the plate
    const y = (v: number) => 26 + ((Math.max(high, MEMORY.high) - v) / MEMORY.range) * (H - 70);
    const right = W - (W < 600 ? 58 : 92), b = new Burin(ctx, 9);
    water(b, { x0: 6, x1: right, bottom: H }, (x) => y(lerp(Math.min(n - 1, Math.max(0, Math.round(((x - 6) / (right - 6)) * (n - 1)))))), { paper: c.paper, line: c.silt }, { fade: H * 0.9, open: 0.03 });
    ctx.fillStyle = c.ink;
    b.line(4, 0, 4, H, 2.2);
    b.line(right + 2, 0, right + 2, H, 2.2);
    b.line(6, y(high), right + 22, y(high), 1, 0.2);
    b.line(6, y(low), right + 22, y(low), 1, 0.2);
    b.line(right + 14, y(high), right + 14, y(low), 1.8, 0.2);
    ctx.save();
    ctx.translate(right + 36, (y(high) + y(low)) / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.font = "italic 17px Castoro, serif";
    ctx.textAlign = "center";
    ctx.fillText(high - low > MEMORY.range * 0.22 ? "storage needed" : "storage", 0, 5);
    ctx.restore();
    return k < 1;
  }, [turn]);

  const stairs = useInk(({ ctx, W, H, c }) => {
    const pts = now.rs.points, x0 = pts[0].x, x1 = pts[pts.length - 1].x, base = MEMORY.rs.points[0].y - 0.1, topY = MEMORY.rs.points[MEMORY.rs.points.length - 1].y + 0.12;
    const x = (v: number) => 14 + ((v - x0) / (x1 - x0)) * (W - 28), y = (v: number) => H - 26 - ((v - base) / (topY - base)) * (H - 44), b = new Burin(ctx, 4);
    ctx.fillStyle = c.ink;
    const flat = pts[0].y;
    b.line(x(x0), y(flat), x(x1), y(flat + 0.5 * (x1 - x0)), (t) => (Math.floor(t * 24) % 2 ? 0 : 1.1), 0.1);
    const step: P[] = [];
    pts.forEach((p, i) => {
      if (i) step.push([x(p.x), y(pts[i - 1].y)]);
      step.push([x(p.x), y(p.y)]);
    });
    ctx.fillStyle = c.silt;
    b.cut(step, 2.6, 0.2);
    ctx.fillStyle = c.ink;
    pts.slice(1).forEach((p, i) => b.line(x(pts[i].x) + 2, y(pts[i].y) + 5, x(p.x) - 2, y(pts[i].y) + 5, 0.7, 0.1));
    ctx.font = "11px 'Martian Mono Variable', monospace";
    ctx.fillText("8 years", 12, H - 6);
    ctx.textAlign = "right";
    ctx.fillText("330 years", W - 12, H - 6);
  }, [now]);

  const go = useCallback((next: number) => {
    const target = next ? reservoir(shuffled(REAL, createRng(next * 77))) : MEMORY;
    move.current = { from: move.current.to, to: target.level, high: target.high, low: target.low, at: clock.current };
    setTurn(next);
  }, []);
  useEffect(() => {
    const on = () => go(turn ? 0 : 1);
    window.addEventListener("highwater:forget", on);
    return () => window.removeEventListener("highwater:forget", on);
  }, [go, turn]);

  return (
    <section id="reservoir" className="plate" aria-labelledby="reservoir-h">
      <h2 id="reservoir-h">Memory needs a bigger reservoir.</h2>
      <p className="lead">
        Add up how far each year landed above or below average, and keep the running total. That total is the water below. The gap between its
        highest and lowest marks is how much you would have to store to even the river out. Harold Hurst used this measure to study reservoirs
        for the Nile, and in 1951 he showed that long records need far more storage than chance suggests.
      </p>
      <figure>
        <canvas ref={well} className="chart tall" role="img" aria-label={forgot ? "The running total after shuffling: the water barely moves." : "The running total of the Nile record swings between a deep low and a high mark."} />
        <figcaption>
          <span>{forgot ? `Same 663 readings, order forgotten. Storage needed: ${percent(now.range / MEMORY.range)} of the real river’s.` : "The river as it happened, 622 to 1284."}</span>
          <span>Pl. 2</span>
        </figcaption>
      </figure>
      <div className="pair">
        <div>
          <p className="actions">
            <button className="gate" onClick={() => go(turn + 1)}>
              {forgot ? "Shuffle again" : "Forget the order"}
            </button>
            {forgot && <button onClick={() => go(0)}>Remember</button>}
          </p>
          <p>
            Nothing about the readings changes, only their order. The staircase shows the same thing: its slope is the <em>Hurst exponent</em>,
            or H. With no memory it climbs at about 0.5, the dashed line. The Nile climbs at {MEMORY.rs.h.toFixed(2)}.
          </p>
        </div>
        <figure>
          <canvas ref={stairs} className="chart small" role="img" aria-label={`How the swing grows with longer windows. Slope ${now.rs.h.toFixed(2)}.`} />
          <figcaption>
            <span>
              Slope now: <strong>{now.rs.h.toFixed(2)}</strong>
            </span>
            <span>Pl. 3</span>
          </figcaption>
        </figure>
      </div>
    </section>
  );
}
