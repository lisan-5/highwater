import { readFileSync } from "node:fs";
import type { Series } from "@/core/types";

const file = (p: string) => readFileSync(new URL(`../public/data/${p}`, import.meta.url));

export function loadSeries(name: string): Series {
  const meta = JSON.parse(file(`${name}.json`).toString()) as { binMs: number; start: number | null; type: string; bins: number };
  const b = file(`${name}.bin`), wide = meta.type === "u32le";
  const counts = Float64Array.from({ length: meta.bins }, (_, i) => (wide ? b.readUInt32LE(i * 4) : b.readUInt16LE(i * 2)));
  return { start: meta.start, binMs: meta.binMs, counts };
}

export const nileMinima = () => Float64Array.from((JSON.parse(file("nile-minima.json").toString()) as { values: number[] }).values);

export const mean = (v: ArrayLike<number>) => Array.from(v).reduce((a, b) => a + b, 0) / v.length;
