import { useEffect, useRef, useState } from "react";
import nile from "../data/nile-minima.json";
import { Burin, water } from "../engrave/burin";
import { drawHead, shaft } from "../engrave/shaft";
import { useInk } from "../ui/useInk";

const CELLS = 180, SPAN = 150;
const smooth = nile.values.map((_, i, a) => {
  let s = 0;
  for (let k = -3; k <= 3; k++) s += a[(i + k + a.length) % a.length] / 7;
  return s - 1148;
});
/** The water's surface is the river's own record, drifting past. */
const mark = (year: number) => {
  const n = smooth.length, i = ((year % n) + n) % n, k = Math.floor(i), f = i - k;
  return smooth[k] * (1 - f) + smooth[(k + 1) % n] * f;
};

export function Hero() {
  const head = useInk(({ ctx, W, H, c }) => drawHead(ctx, W, H * 0.86, c), []);
  const ripple = useRef({ h: new Float32Array(CELLS), v: new Float32Array(CELLS) });
  const surface = useInk(({ ctx, W, H, c, t }) => {
    const { left, right } = shaft(W), span = right - left - 8, { h, v } = ripple.current, level = H * 0.26;
    for (let round = 0; round < 2; round++) {
      for (let i = 0; i < CELLS; i++) v[i] = (v[i] + 0.22 * ((h[i - 1] ?? h[i]) + (h[i + 1] ?? h[i]) - 2 * h[i])) * 0.985;
      for (let i = 0; i < CELLS; i++) h[i] += v[i];
    }
    const at = (x: number) => {
      const u = (x - left - 4) / span, k = Math.min(CELLS - 1, Math.max(0, Math.round(u * (CELLS - 1))));
      return level - mark(u * SPAN + t * 2.2) * (H / 1500) + h[k] + Math.sin(u * 19 + t * 0.9) * 1.6;
    };
    water(new Burin(ctx, 5), { x0: left + 4, x1: right - 4, bottom: H }, at, { paper: c.paper, line: c.silt }, { fade: H * 0.72, phase: t * 0.25 });
    return true;
  }, []);

  const stir = (e: React.PointerEvent<HTMLElement>) => {
    const el = surface.current, box = el?.getBoundingClientRect();
    if (!box) return;
    const { left, right } = shaft(box.width), u = (e.clientX - box.left - left) / (right - left), y = e.clientY - box.top;
    if (u <= 0 || u >= 1 || y < -20 || y > box.height) return;
    const k = Math.round(u * (CELLS - 1)), push = Math.min(3, Math.hypot(e.movementX, e.movementY) * 0.16);
    for (let i = -3; i <= 3; i++) if (ripple.current.v[k + i] !== undefined) ripple.current.v[k + i] += push * (1 - Math.abs(i) / 4);
  };

  const [flow, setFlow] = useState<number | null>(null);
  useEffect(() => {
    const stop = new AbortController();
    fetch("https://flood-api.open-meteo.com/v1/flood?latitude=11.075&longitude=35.175&daily=river_discharge&forecast_days=1", { signal: stop.signal })
      .then((r) => r.json())
      .then((j: { daily?: { river_discharge?: (number | null)[] } }) => {
        const v = j.daily?.river_discharge?.[0];
        if (typeof v === "number") setFlow(v);
      })
      .catch(() => {});
    return () => stop.abort();
  }, []);

  return (
    <section id="top" className="hero" onPointerMove={stir}>
      <canvas ref={head} className="fill" aria-hidden />
      <canvas ref={surface} className="hero-water" aria-hidden />
      <div className="hero-text">
        <h1>Highwater</h1>
        <p className="tagline">Size your servers the way the Nile was sized.</p>
      </div>
      <div className="hero-foot">
        <p>
          Busy traffic comes in long runs, like high years on the Nile. Highwater measures how long, then works out how many workers you really
          need.
        </p>
        <p className="actions">
          <a className="gate" href="#tool">
            Read my traffic
          </a>
          <a href="#record">Start with the river</a>
        </p>
        <p className="reading" aria-live="off">
          {flow === null ? "In Ethiopia the Blue Nile is called the Abay." : `The Blue Nile near the Sudan border today: ${Math.round(flow).toLocaleString("en-US")} m³ a second (modelled).`}
        </p>
      </div>
    </section>
  );
}
