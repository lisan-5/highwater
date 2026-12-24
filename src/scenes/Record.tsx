import { useEffect, useRef, useState } from "react";
import nile from "../data/nile-minima.json";
import { longestRun } from "../core/story";
import { Burin } from "../engrave/burin";
import { useInk } from "../ui/useInk";

const V = nile.values, N = V.length, Y0 = nile.firstYear, MEAN = V.reduce((a, b) => a + b, 0) / N;
const DRY = longestRun(V, "below"), WET = longestRun(V, "above");
const pad = (W: number) => ({ l: W < 600 ? 8 : 30, r: W < 600 ? 8 : 30, t: 30, b: 40 });

export function Record() {
  const track = useRef<HTMLElement>(null), [p, setP] = useState(0), [year, setYear] = useState<number | null>(null);
  useEffect(() => {
    let raf = 0;
    const read = () => {
      raf = 0;
      const box = track.current?.getBoundingClientRect();
      if (box) setP(Math.min(1, Math.max(0, -box.top / (box.height - window.innerHeight))));
    };
    const on = () => (raf ||= requestAnimationFrame(read));
    read();
    window.addEventListener("scroll", on, { passive: true });
    window.addEventListener("resize", on);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", on);
      window.removeEventListener("resize", on);
    };
  }, []);
  const drawn = Math.round(Math.min(1, 0.12 + p / 0.42) * N), step = p < 0.42 ? 0 : p < 0.72 ? 1 : 2, focus = step === 1 ? DRY : step === 2 ? WET : null;

  const ink = useInk(({ ctx, W, H, c }) => {
    const m = pad(W), w = W - m.l - m.r, x = (i: number) => m.l + (i / N) * w, y = (v: number) => m.t + ((1480 - v) / 560) * (H - m.t - m.b), b = new Burin(ctx, 3);
    ctx.fillStyle = c.ink;
    b.line(m.l, y(MEAN), W - m.r, y(MEAN), 1.1, 0.3);
    for (let i = 0; i < drawn; i++) {
      const lit = !focus || (i >= focus.from && i <= focus.to), low = V[i] < MEAN, bw = Math.max(0.55, (w / N) * (lit && focus ? 0.95 : 0.62));
      ctx.globalAlpha = lit ? 1 : 0.24;
      ctx.fillStyle = low ? c.silt : c.ink;
      ctx.fillRect(x(i), Math.min(y(V[i]), y(MEAN)), bw, Math.abs(y(V[i]) - y(MEAN)));
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = c.ink;
    ctx.font = "11px 'Martian Mono Variable', monospace";
    ctx.textAlign = "center";
    for (let yr = 700; yr <= 1200; yr += 100) {
      b.line(x(yr - Y0), H - m.b + 6, x(yr - Y0), H - m.b + 13, 1, 0);
      ctx.fillText(String(yr), x(yr - Y0), H - m.b + 28);
    }
    if (focus) {
      const x0 = x(focus.from), x1 = x(focus.to + 1), yy = step === 1 ? H - m.b - 4 : m.t - 6, s = step === 1 ? -7 : 7;
      b.cut([[x0, yy + s], [x0, yy], [x1, yy], [x1, yy + s]], 1.6, 0.2);
    }
    if (year !== null && year - Y0 < drawn) b.line(x(year - Y0 + 0.5), m.t - 14, x(year - Y0 + 0.5), H - m.b, 0.9, 0.2);
  }, [drawn, step, year]);

  const point = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const box = e.currentTarget.getBoundingClientRect(), m = pad(box.width), i = Math.floor(((e.clientX - box.left - m.l) / (box.width - m.l - m.r)) * N);
    setYear(i >= 0 && i < drawn ? Y0 + i : null);
  };
  const diff = year === null ? 0 : V[year - Y0] - MEAN;

  return (
    <section id="record" className="plate pinned" ref={track} aria-labelledby="record-h">
      <div className="pin">
        <h2 id="record-h">Low years follow low years.</h2>
        <figure>
          <canvas ref={ink} className="chart" onPointerMove={point} onPointerLeave={() => setYear(null)} role="img" aria-label="Lowest level of the Nile at Roda island for every year from 622 to 1284, drawn above or below the average. Highs and lows come in long runs." />
          <figcaption>
            <span>
              {year === null
                ? "The Nile’s lowest level each year at Roda, Cairo, 622 to 1284. Point at a year."
                : `Year ${year}: ${Math.abs(Math.round(diff))} ${diff < 0 ? "below" : "above"} the average mark`}
            </span>
            <span>Pl. 1</span>
          </figcaption>
        </figure>
        <div className="steps">
          <p data-on={step === 0}>
            This is 663 years of low water, read on Roda island in Cairo. The well you are in was built there in 861, on the site of an older
            gauge.
          </p>
          <p data-on={step === 1}>
            From 758 to 790 the low mark stayed below average for 33 years in a row. Shuffle these same readings and the longest dry run is
            usually about 8.
          </p>
          <p data-on={step === 2}>
            High years do it too: 33 in a row, from 1099 to 1131. A reservoir sized for ordinary luck fails in runs like these.
          </p>
        </div>
      </div>
    </section>
  );
}
