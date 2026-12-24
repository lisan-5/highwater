import { useEffect, useMemo, useRef, useState } from "react";
import { createRng, shuffled } from "../core/rng";
import { Burin } from "../engrave/burin";
import { useInk } from "../ui/useInk";

const SCALES = [1, 2, 5, 10, 20, 50, 100, 200, 310], BARS = 100;
const say = (s: number) => `${s / 10} second${s === 10 ? "" : "s"}`;

function bars(x: Float64Array, scale: number): number[] {
  const n = Math.min(BARS, Math.floor(x.length / scale)), out = Array.from({ length: n }, (_, k) => {
    let s = 0;
    for (let i = 0; i < scale; i++) s += x[k * scale + i];
    return s;
  });
  const mean = out.reduce((a, b) => a + b, 0) / n;
  return out.map((v) => v / mean);
}

export function Networks() {
  const [x, setX] = useState<Float64Array | null>(null), [at, setAt] = useState(0), [failed, setFailed] = useState(false), box = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      fetch("/data/bellcore-bytes.bin")
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error("missing"))))
        .then((b) => setX(Float64Array.from(b.byteLength === 125_712 ? new Uint32Array(b) : new Uint16Array(b))))
        .catch(() => setFailed(true));
    }, { rootMargin: "900px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const both = useMemo(() => x && ([x, shuffled(x, createRng(1989))] as const), [x]);
  const view = useMemo(() => both?.map((v) => bars(v, SCALES[at])), [both, at]);
  const peak = view?.map((v) => Math.max(...v).toFixed(1));

  const ink = useInk(({ ctx, W, H, c }) => {
    const b = new Burin(ctx, 8), half = H / 2, most = Math.max(2, ...(view ?? []).flat());
    view?.forEach((v, k) => {
      const base = half * (k + 1) - 26, w = W / v.length;
      ctx.fillStyle = k ? c.ink : c.silt;
      v.forEach((h, i) => {
        const y = base - (h / most) * (half - 44);
        for (let u = 1; u < w - 1; u += 2.4) b.line(i * w + u, base, i * w + u, y, 1.15, 0.15);
      });
      ctx.fillStyle = c.ink;
      b.line(0, base + 1, W, base + 1, 1.4, 0.2);
      ctx.font = "italic 18px Castoro, serif";
      ctx.fillText(k ? "the same traffic, shuffled" : "real traffic", 2, base + 20);
    });
  }, [view]);

  return (
    <section id="networks" className="plate" ref={box} aria-labelledby="networks-h">
      <h2 id="networks-h">Networks remember too.</h2>
      <p className="lead">
        In August 1989, engineers at Bellcore recorded a million packets crossing an office network. Averages were supposed to smooth such traffic
        out. Move across the plate to count it in longer and longer stretches. The shuffled copy settles into a calm canal. The real one keeps
        flooding.
      </p>
      <figure>
        <canvas
          ref={ink}
          className="chart tall"
          role="img"
          aria-label={`Traffic counted every ${say(SCALES[at])}. The busiest stretch is ${peak?.[0] ?? ""} times the average in the real record and ${peak?.[1] ?? ""} times in the shuffled one.`}
          onPointerMove={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            if (e.pointerType === "mouse") setAt(Math.min(SCALES.length - 1, Math.max(0, Math.floor(((e.clientX - r.left) / r.width) * SCALES.length))));
          }}
        />
        <figcaption>
          <span>
            {failed
              ? "The record could not be loaded. Reload the page to try again."
              : peak
                ? `One bar is ${say(SCALES[at])}. Busiest bar against the average: ${peak[0]}× real, ${peak[1]}× shuffled.`
                : "Drawing the record…"}
          </span>
          <span>Pl. 4</span>
        </figcaption>
      </figure>
      <label className="slide">
        <span>Length of one bar</span>
        <input type="range" min={0} max={SCALES.length - 1} value={at} onChange={(e) => setAt(+e.target.value)} aria-valuetext={say(SCALES[at])} />
      </label>
      <p>
        Will Leland, Murad Taqqu, Walter Willinger and Daniel Wilson published this in 1994. It was the river’s pattern again, in a cable in New
        Jersey.
      </p>
    </section>
  );
}
