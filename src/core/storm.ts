/** A retry storm in one pool of workers: a small fluid model, stepped in tenths of a second. */
export interface StormSettings {
  /** New requests per second, and how many the pool can finish per second. */
  arrivals: number;
  capacity: number;
  /** Callers give up after this many seconds, then try again up to `retries` times. */
  timeout: number;
  retries: number;
}

export interface StormReading {
  queue: number;
  /** Per second: everything that arrives (retries included), work finished in time, and requests turned away. */
  offered: number;
  good: number;
  shed: number;
}

interface Cohort {
  at: number;
  attempt: number;
  size: number;
  gaveUp: boolean;
}

export const STORM: StormSettings = { arrivals: 80, capacity: 100, timeout: 2, retries: 3 };
const DT = 0.1, BACKOFF = 0.5;

export class Storm {
  time = 0;
  /** While the clock is below this, twice as many new requests arrive. */
  surgeUntil = 0;
  /** The spillway: turn away requests that could not be finished in time, and drop work nobody is waiting for. */
  spillway = false;
  private queue: Cohort[] = [];
  private due: { at: number; attempt: number; size: number }[] = [];
  private s: StormSettings;
  constructor(settings: StormSettings = STORM) {
    this.s = settings;
  }

  surge(seconds = 8) {
    this.surgeUntil = this.time + seconds;
  }

  depth = () => this.queue.reduce((a, c) => a + c.size, 0);

  step(): StormReading {
    const { arrivals, capacity, timeout, retries } = this.s;
    this.time += DT;
    const t = this.time, incoming = [{ attempt: 0, size: arrivals * DT * (t < this.surgeUntil ? 2 : 1) }];
    this.due = this.due.filter((d) => d.at > t || (incoming.push(d), false));
    let offered = 0, shed = 0, depth = this.depth();
    for (const { attempt, size } of incoming) {
      offered += size;
      // half the timeout leaves room to finish the work that is let in
      const room = this.spillway ? Math.max(0, capacity * timeout * 0.5 - depth) : Infinity, let_in = Math.min(size, room);
      shed += size - let_in;
      depth += let_in;
      if (let_in > 0) this.queue.push({ at: t, attempt, size: let_in, gaveUp: false });
    }
    // dropping dead work is cheap, but not free: twenty times faster than doing it
    for (let drain = this.spillway ? 20 * capacity * DT : 0; drain > 1e-9 && this.queue.length && t - this.queue[0].at > timeout; ) {
      const take = Math.min(drain, this.queue[0].size);
      this.queue[0].size -= take;
      drain -= take;
      if (this.queue[0].size <= 1e-9) this.queue.shift();
    }
    let budget = capacity * DT, good = 0;
    while (budget > 1e-9 && this.queue.length) {
      const c = this.queue[0], take = Math.min(budget, c.size);
      // the pool cannot tell that a caller has gone: it does the work anyway
      if (t - c.at <= timeout) good += take;
      c.size -= take;
      budget -= take;
      if (c.size <= 1e-9) this.queue.shift();
    }
    for (const c of this.queue)
      if (!c.gaveUp && t - c.at > timeout) {
        c.gaveUp = true;
        if (c.attempt < retries) this.due.push({ at: t + BACKOFF, attempt: c.attempt + 1, size: c.size });
      }
    return { queue: this.depth(), offered: offered / DT, good: good / DT, shed: shed / DT };
  }
}
