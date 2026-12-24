import { useEffect, useRef } from "react";
import { palette, THEME_EVENT, type Palette } from "../engrave/theme";

export interface Frame {
  ctx: CanvasRenderingContext2D;
  W: number;
  H: number;
  c: Palette;
  /** Seconds since the drawing first ran, or 0 when motion is reduced. */
  t: number;
  still: boolean;
}

export const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * A canvas that redraws when its size, the theme or `deps` change. Return true from `draw` to ask for another frame.
 * Nothing runs while the canvas is off screen or the tab is hidden.
 */
export function useInk(draw: (f: Frame) => boolean | void, deps: unknown[]) {
  const ref = useRef<HTMLCanvasElement>(null), latest = useRef(draw), kick = useRef<() => void>(() => {});
  useEffect(() => {
    latest.current = draw;
    kick.current();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => {
    const el = ref.current, ctx = el?.getContext("2d");
    if (!el || !ctx) return;
    let raf = 0, seen = false, last = 0;
    const began = performance.now(), motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const frame = (now: number) => {
      raf = 0;
      if (!seen || document.hidden) return;
      // engraving does not need more than 40 frames a second
      if (now - last < 24) return void (raf = requestAnimationFrame(frame));
      last = now;
      const W = el.clientWidth, H = el.clientHeight, d = Math.min(2, window.devicePixelRatio || 1);
      if (!W || !H) return;
      if (el.width !== Math.round(W * d) || el.height !== Math.round(H * d)) {
        el.width = Math.round(W * d);
        el.height = Math.round(H * d);
      }
      ctx.setTransform(d, 0, 0, d, 0, 0);
      ctx.clearRect(0, 0, W, H);
      ctx.save();
      const more = latest.current({ ctx, W, H, c: palette(), t: motion.matches ? 0 : (now - began) / 1000, still: motion.matches });
      ctx.restore();
      if (more && !motion.matches) raf = requestAnimationFrame(frame);
    };
    const wake = () => {
      if (!raf) raf = requestAnimationFrame(frame);
    };
    kick.current = wake;
    const io = new IntersectionObserver(([e]) => {
      seen = e.isIntersecting;
      if (seen) wake();
    }, { rootMargin: "120px" });
    const ro = new ResizeObserver(wake);
    io.observe(el);
    ro.observe(el);
    window.addEventListener(THEME_EVENT, wake);
    document.addEventListener("visibilitychange", wake);
    void document.fonts.ready.then(wake);
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      window.removeEventListener(THEME_EVENT, wake);
      document.removeEventListener("visibilitychange", wake);
    };
  }, []);
  return ref;
}
