import { drawTile, TILE } from "../engrave/shaft";
import type { Palette } from "../engrave/theme";

/** Cuts the masonry off the main thread, so the water never holds it up. */
self.onmessage = async ({ data }: MessageEvent<{ width: number; scale: number; colours: Palette }>) => {
  const { width, scale, colours } = data, canvas = new OffscreenCanvas(Math.round(width * scale), TILE * scale), ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.scale(scale, scale);
  drawTile(ctx as unknown as CanvasRenderingContext2D, width, colours);
  self.postMessage({ width, blob: await canvas.convertToBlob() });
};
