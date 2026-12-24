export const whole = (n: number) => Math.round(n).toLocaleString("en-US");

export function duration(ms: number): string {
  if (ms < 1) return "0 s";
  if (ms < 950) return `${Math.round(ms)} ms`;
  const s = ms / 1000;
  if (s < 90) return `${s < 10 ? +s.toFixed(1) : Math.round(s)} s`;
  if (s < 5400) return `${Math.round(s / 60)} min`;
  if (s < 172_800) return `${+(s / 3600).toFixed(1)} h`;
  return `${+(s / 86_400).toFixed(1)} days`;
}

export function percent(share: number): string {
  const p = share * 100;
  return p === 0 ? "0%" : p < 0.1 ? "under 0.1%" : p < 10 ? `${p.toFixed(1)}%` : `${Math.round(p)}%`;
}
