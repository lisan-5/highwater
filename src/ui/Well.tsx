import { useEffect, useRef } from "react";
import { drawTile, TILE } from "../engrave/shaft";
import { palette, THEME_EVENT } from "../engrave/theme";

/** The masonry behind the whole page: drawn once, then repeated by CSS, so scrolling costs nothing. */
export function Well() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let url = "", width = 0, timer = 0, gone = false;
    const draw = () => {
      width = el.clientWidth;
      const d = Math.min(2, window.devicePixelRatio || 1), canvas = document.createElement("canvas"), ctx = canvas.getContext("2d");
      if (!ctx || !width) return;
      canvas.width = Math.round(width * d);
      canvas.height = TILE * d;
      ctx.scale(d, d);
      drawTile(ctx, width, palette());
      canvas.toBlob((blob) => {
        if (!blob || gone) return;
        const next = URL.createObjectURL(blob), old = url;
        url = next;
        el.dataset.ready = String(Math.round(performance.now()));
        el.style.backgroundImage = `url(${next})`;
        el.style.backgroundSize = `${width}px ${TILE}px`;
        if (old) setTimeout(() => URL.revokeObjectURL(old), 1000);
      });
    };
    const ro = new ResizeObserver(() => {
      if (el.clientWidth === width) return;
      clearTimeout(timer);
      timer = window.setTimeout(draw, width ? 160 : 0);
    });
    ro.observe(el);
    window.addEventListener(THEME_EVENT, draw);
    return () => {
      gone = true;
      clearTimeout(timer);
      ro.disconnect();
      window.removeEventListener(THEME_EVENT, draw);
      if (url) URL.revokeObjectURL(url);
    };
  }, []);
  return <div ref={ref} className="well" aria-hidden />;
}
