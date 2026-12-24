import { Burin, taper, water, type P } from "./burin";
import type { Palette } from "./theme";

export const TILE = 1200;

/** Where the well's inner walls stand for a given page width. */
export function shaft(width: number) {
  const wall = width < 760 ? 14 : Math.max(84, (width - 1120) / 2);
  return { left: wall, right: width - wall, wall };
}

/** One repeating stretch of the well: cut masonry, the ground behind it, and shade turning round the shaft. */
export function drawTile(ctx: CanvasRenderingContext2D, W: number, c: Palette) {
  const b = new Burin(ctx, 11), { left, right, wall } = shaft(W), stone = wall < 40 ? wall : Math.min(150, wall * 0.72);
  ctx.fillStyle = c.ink;
  for (const side of [-1, 1]) {
    const e = side < 0 ? left : right, rows: number[] = [];
    let sum = 0;
    while (sum < TILE - 20) {
      const h = b.between(27, 37);
      rows.push(h);
      sum += h;
    }
    let y = 0;
    rows.forEach((raw, row) => {
      const h = (raw * TILE) / sum;
      for (let d = 0, k = 0; d < stone; k++) {
        const w = k === 0 && row % 2 ? b.between(24, 34) : b.between(46, 78), end = Math.min(stone, d + w), dark = 1 - d / stone;
        const x0 = side < 0 ? e - end : e + d, x1 = side < 0 ? e - d : e + end;
        b.hatch(x0 + 1, y + 1, x1 - 1, y + h - 1, 3.1 + (1 - dark) * 2.2, 0.35 + 0.75 * dark, 0.35 + dark * 0.8);
        b.line(x0, y, x1, y, 0.4 + 0.9 * dark);
        if (end < stone) b.line(side < 0 ? x0 : x1, y, side < 0 ? x0 : x1, y + h, 0.35 + 0.7 * dark);
        d = end;
      }
      y += h;
    });
    for (let i = 0; wall > 40 && i < (wall * TILE) / 420; i++) {
      const u = b.rand() ** 1.7, x = side < 0 ? e - stone - u * (e - stone) : e + stone + u * (W - e - stone), yy = b.between(2, TILE - 2), l = b.between(5, 26) * (1 - u * 0.6);
      b.line(x - l / 2, yy, x + l / 2, yy + b.between(-1, 1), taper(0.75 * (1 - u) + 0.12), 0.6);
    }
    b.line(e, -4, e, TILE + 4, 2.6, 0.3);
    b.line(e - side * 4, -4, e - side * 4, TILE + 4, 0.5, 0.2);
    // the wall turns away: verticals crowd towards the edge
    for (let i = 0; wall > 40 && i < 16; i++) b.line(e - side * (6 + i * i * 0.34), -4, e - side * (6 + i * i * 0.34), TILE + 4, 0.8 * (1 - i / 16), 0.3);
  }
}

/** The top of the well: courses, niches, two turns of stair and the measuring column. */
export function drawHead(ctx: CanvasRenderingContext2D, W: number, H: number, c: Palette) {
  const b = new Burin(ctx, 23), { left, right } = shaft(W), span = right - left, col = W / 2, r = span / 2 - 6, small = W < 760;
  ctx.fillStyle = c.ink;
  for (let y = 26; y < H; y += 31) {
    const p = Array.from({ length: 41 }, (_, i): P => [col + (i / 20 - 1) * r, y + Math.sqrt(Math.max(0, 1 - (i / 20 - 1) ** 2)) * 7]);
    b.cut(p, (t) => 0.2 + 0.5 * Math.abs(t * 2 - 1) ** 3, 0.5);
  }
  for (const s of [-1, 1])
    for (let i = 0; i < 34; i++) b.line(col + s * r * Math.cos((i / 34) * 0.62), -5, col + s * r * Math.cos((i / 34) * 0.62), H + b.between(-60, 0), 0.95 * (1 - i / 34), 0.6);

  const niche = (cx: number, y: number, w: number, h: number) => {
    const arc = Array.from({ length: 13 }, (_, i): P => [cx - w / 2 + (w / 2) * (1 - Math.cos((i / 12) * (Math.PI / 2))), y - Math.sin((i / 12) * (Math.PI / 2)) * w * 0.72]);
    const l: P[] = [[cx - w / 2, y + h], ...arc], m = l.map(([x, yy]): P => [2 * cx - x, yy]);
    ctx.save();
    ctx.beginPath();
    [...l, ...[...m].reverse()].forEach(([x, yy], i) => (i ? ctx.lineTo(x, yy) : ctx.moveTo(x, yy)));
    ctx.closePath();
    ctx.fillStyle = c.paper;
    ctx.fill();
    ctx.clip();
    ctx.fillStyle = c.ink;
    for (let u = 0; u < w; u += 2.5) b.line(cx - w / 2 + u, y - w, cx - w / 2 + u, y + h, 1.15 * (1 - (u / w) ** 0.7) + 0.12);
    for (let v = y - w; v < y + h * 0.45; v += 3) b.line(cx - w / 2, v, cx + w / 2, v + 1, (t) => 0.7 * (1 - t * 0.6));
    ctx.restore();
    b.cut(l, 1.7);
    b.cut(m, 1.1);
    b.line(cx - w / 2 - 8, y + h, cx + w / 2 + 8, y + h, 1.4, 0.2);
  };
  const flight = (y0: number, drop: number) => {
    const n = small ? 18 : 30, step = 26;
    const p = Array.from({ length: n + 1 }, (_, i): P => {
      const a = -Math.PI / 2 + (Math.PI * i) / n;
      return [col + (r + 4) * Math.sin(a), y0 + (drop * i) / n + Math.cos(a) * 9];
    });
    ctx.beginPath();
    ctx.moveTo(p[0][0], p[0][1] - 2);
    for (let i = 0; i < n; i++) {
      ctx.lineTo(p[i + 1][0], p[i][1]);
      ctx.lineTo(p[i + 1][0], p[i + 1][1]);
    }
    for (let i = n; i >= 0; i--) ctx.lineTo(p[i][0], p[i][1] + step);
    ctx.fillStyle = c.paper;
    ctx.fill();
    ctx.fillStyle = c.ink;
    b.cut(p.slice(0, -1).flatMap((q, i): P[] => [q, [p[i + 1][0], q[1]]]), 1.25, 0.2);
    for (let i = 0; i < n; i++) {
      for (let x = p[i][0]; x < p[i + 1][0]; x += 2.7) b.line(x, p[i][1] + 1.5, x, p[i][1] + 4 + b.between(1, 4), 0.55, 0.1);
      b.line(p[i + 1][0], p[i][1], p[i + 1][0], p[i + 1][1], 0.8, 0.1);
    }
    b.cut(p.map(([x, y]): P => [x, y + step]), 1.5);
    for (let i = 0; i < span / 6; i++) {
      const t = b.rand() * (n - 1), k = Math.floor(t), f = t - k, x = p[k][0] + (p[k + 1][0] - p[k][0]) * f, y = p[k][1] + (p[k + 1][1] - p[k][1]) * f + step;
      b.line(x, y + 1, x - 7, y + b.between(9, 34), taper(0.75, 0.4));
    }
  };
  if (!small) for (const s of [-1, 1]) niche(col + s * span * 0.33, H * 0.55, 66, 88);
  flight(-H * 0.06, H * 0.2);
  flight(H * 0.5, H * 0.2);

  const cw = small ? 40 : 62, f = [-cw / 2, -cw * 0.23, cw * 0.23, cw / 2];
  ctx.fillStyle = c.paper;
  ctx.fillRect(col - cw / 2 - 5, 0, cw + 10, H);
  ctx.fillStyle = c.ink;
  f.forEach((u, i) => b.line(col + u, 0, col + u, H, i === 3 ? 2.4 : 1.25));
  for (let u = f[2] + 2; u < f[3]; u += 2.1) b.line(col + u, 0, col + u, H, 0.85, 0.25);
  for (let u = f[1] + 7; u < f[2]; u += 7) b.line(col + u, 0, col + u, H, 0.35);
  for (let y = 22; y < H; y += 48) {
    b.line(col - cw / 2, y, col + cw / 2, y, 1.6, 0.2);
    b.line(col - cw / 2, y + 3, col + cw / 2, y + 3, 0.5, 0.2);
    for (let d = 1; d < 8; d++) b.line(col + f[1], y + d * 6, col + f[1] + (d % 4 ? 6 : 12), y + d * 6, 0.65, 0.1);
  }
}

export { water };
