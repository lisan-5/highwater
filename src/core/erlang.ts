/** Erlang C: the textbook. It assumes arrivals have no memory and service times are exponential. */

/** Chance that a job has to wait at all. `load` is arrival rate times mean service time. */
export function erlangC(load: number, workers: number): number {
  if (load <= 0) return 0;
  if (workers <= load) return 1;
  let b = 1;
  for (let i = 1; i <= workers; i++) b = (load * b) / (i + load * b);
  const rho = load / workers;
  return b / (1 - rho + rho * b);
}

/** Wait at a percentile, in the same time unit as `service`. */
export function erlangWait(rate: number, service: number, workers: number, percentile: number): number {
  const load = rate * service;
  if (workers <= load) return Infinity;
  const c = erlangC(load, workers), tail = 1 - percentile;
  return c <= tail ? 0 : (Math.log(c / tail) * service) / (workers - load);
}

/** Fewest workers that meet the target, according to the textbook. */
export function erlangWorkers(rate: number, service: number, targetWait: number, percentile: number): number {
  let workers = Math.max(1, Math.floor(rate * service) + 1);
  while (erlangWait(rate, service, workers, percentile) > targetWait) workers++;
  return workers;
}
