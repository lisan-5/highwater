/** The engraver's hand: strokes that swell, taper and wander a little, like lines cut in copper. */
export type P = [number, number];
export type Width = number | ((t: number, p: P) => number);

const NOISE = (() => {
  let s = 1251;
  return Float32Array.from({ length: 1024 }, () => ((s = (s * 16807) % 2147483647) / 2147483647) * 2 - 1);
})();

/** Smooth noise in [-1, 1]. */
export function noise(t: number): number {
  const i = Math.floor(t), f = t - i, u = f * f * (3 - 2 * f);
  return NOISE[i & 1023] * (1 - u) + NOISE[(i + 1) & 1023] * u;
}

/** A width that starts and ends fine. */
export const taper = (w: number, edge = 0.3) => (t: number) => w * (0.2 + 0.8 * Math.min(1, t / edge, (1 - t) / edge));

export class Burin {
  private seed: number;
  readonly ctx: CanvasRenderingContext2D;
  constructor(ctx: CanvasRenderingContext2D, seed = 11) {
    this.ctx = ctx;
    this.seed = seed;
  }

  rand = () => (this.seed = (this.seed * 16807) % 2147483647) / 2147483647;
  between = (a: number, b: number) => a + (b - a) * this.rand();

  /** Cut one stroke through the points. */
  cut(p: P[], width: Width, wobble = 0.3) {
    const n = p.length, { ctx } = this;
    if (n < 2) return;
    const right: P[] = [], from = this.rand() * 900;
    let run = 0;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const a = p[Math.max(0, i - 1)], b = p[Math.min(n - 1, i + 1)];
      const dx = b[0] - a[0], dy = b[1] - a[1], m = Math.hypot(dx, dy) || 1, nx = -dy / m, ny = dx / m;
      if (i) run += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
      const off = noise(from + run * 0.035) * wobble;
      const half = Math.max(0, (typeof width === "function" ? width(i / (n - 1), p[i]) : width) / 2);
      const x = p[i][0] + nx * off, y = p[i][1] + ny * off;
      if (i) ctx.lineTo(x + nx * half, y + ny * half);
      else ctx.moveTo(x + nx * half, y + ny * half);
      right.push([x - nx * half, y - ny * half]);
    }
    for (let i = n - 1; i >= 0; i--) ctx.lineTo(right[i][0], right[i][1]);
    ctx.closePath();
    ctx.fill();
  }

  line(x0: number, y0: number, x1: number, y1: number, width: Width, wobble = 0.3) {
    const n = Math.max(2, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 14));
    this.cut(Array.from({ length: n + 1 }, (_, i): P => [x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n]), width, wobble);
  }

  /** Parallel strokes across a box, as cut stone is shown in section. */
  hatch(x0: number, y0: number, x1: number, y1: number, gap: number, width: number, keep = 1) {
    const { ctx } = this, h = y1 - y0;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x0, y0, x1 - x0, h);
    ctx.clip();
    for (let u = x0 - h; u < x1; u += gap * this.between(0.85, 1.15))
      if (this.rand() < keep) this.line(u, y1 + 2, u + h + 4, y0 - 2, (t) => width * (0.45 + 0.55 * Math.sin(Math.PI * t)), 0.35);
    ctx.restore();
  }
}

/**
 * Ruled water: lines that carry the surface's shape down with them, open up and fade.
 * `surface` gives the height at x. The area is cleared to paper first.
 */
export function water(b: Burin, box: { x0: number; x1: number; bottom: number }, surface: (x: number) => number, colour: { paper: string; line: string }, opts: { fade?: number; phase?: number; open?: number } = {}) {
  const { ctx } = b, { x0, x1, bottom } = box, { fade = 0, phase = 0, open = 0.024 } = opts, step = 6;
  const n = Math.max(2, Math.ceil((x1 - x0) / step)), xs = Float64Array.from({ length: n + 1 }, (_, i) => x0 + ((x1 - x0) * i) / n), ys = xs.map(surface);
  const top = ys.reduce((a, v) => Math.min(a, v), Infinity), level = ys.reduce((a, v) => a + v, 0) / ys.length;
  if (top >= bottom) return;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x0, bottom);
  xs.forEach((x, i) => ctx.lineTo(x, ys[i]));
  ctx.lineTo(x1, bottom);
  ctx.closePath();
  ctx.fillStyle = colour.paper;
  ctx.fill();
  ctx.clip();
  ctx.fillStyle = colour.line;
  const upper = new Float64Array(n + 1);
  for (let k = 0, d = 0; level + d < bottom + (level - top); k++, d += 2.8 + d * open) {
    const damp = Math.exp(-d / 75), dim = fade ? Math.max(0, 1 - d / fade) : 1;
    if (dim === 0) break;
    ctx.beginPath();
    for (let i = 0; i <= n; i++) {
      const x = xs[i], y = level + d + (ys[i] - level) * damp + noise(x * 0.012 + k * 7) * 1.2;
      const slope = Math.max(-0.35, Math.min(1.1, (ys[Math.min(n, i + 1)] - ys[Math.max(0, i - 1)]) / (2 * step))) * (0.35 + 0.65 * damp);
      const glint = noise(x * 0.021 + k * 1.7 + phase) + noise(x * 0.006 + k * 0.31 - phase * 0.4);
      const w = Math.max(0.3, (k ? 1.1 : 2.4) + slope * 1.4 + glint * (k ? 0.75 : 0.15)) * dim;
      upper[i] = y + w / 2;
      if (i) ctx.lineTo(x, y - w / 2);
      else ctx.moveTo(x, y - w / 2);
    }
    for (let i = n; i >= 0; i--) ctx.lineTo(xs[i], upper[i]);
    ctx.fill();
  }
  ctx.restore();
}
