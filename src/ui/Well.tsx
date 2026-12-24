import { useEffect, useRef } from "react";
import { drawTile, TILE } from "../engrave/shaft";
import { palette, THEME_EVENT } from "../engrave/theme";

/** The masonry behind the whole page: drawn once, then repeated by CSS, so scrolling costs nothing. */
export function Well() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let url = "", width = 0, timer = 0;
    const show = (next: string, w: number) => {
      const old = url;
      url = next;
      el.dataset.ready = String(Math.round(performance.now()));
      el.style.backgroundImage = `url(${next})`;
      el.style.backgroundSize = `${w}px ${TILE}px`;
      if (old) setTimeout(() => URL.revokeObjectURL(old), 1000);
    };
    const mason = typeof OffscreenCanvas === "undefined" ? null : new Worker(new URL("../workers/tile.worker.ts", import.meta.url), { type: "module" });
    if (mason) mason.onmessage = ({ data }: MessageEvent<{ width: number; blob: Blob }>) => data.width === width && show(URL.createObjectURL(data.blob), data.width);
    const draw = () => {
      width = el.clientWidth;
      if (!width) return;
      const scale = Math.min(2, window.devicePixelRatio || 1);
      if (mason) return mason.postMessage({ width, scale, colours: palette() });
      const canvas = document.createElement("canvas"), ctx = canvas.getContext("2d");
      if (!ctx) return;
      canvas.width = Math.round(width * scale);
      canvas.height = TILE * scale;
      ctx.scale(scale, scale);
      drawTile(ctx, width, palette());
      show(canvas.toDataURL(), width);
    };
    const ro = new ResizeObserver(() => {
      if (el.clientWidth === width) return;
      clearTimeout(timer);
      timer = window.setTimeout(draw, width ? 160 : 0);
    });
    ro.observe(el);
    window.addEventListener(THEME_EVENT, draw);
    return () => {
      mason?.terminate();
      clearTimeout(timer);
      ro.disconnect();
      window.removeEventListener(THEME_EVENT, draw);
      if (url) URL.revokeObjectURL(url);
    };
  }, []);
  return <div ref={ref} className="well" aria-hidden />;
}
