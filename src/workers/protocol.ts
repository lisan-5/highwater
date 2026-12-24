import type { MemoryReading, RunMetrics, ServiceSpec, Sizing, Target } from "../core/types";

export type Source = "nasa" | "bellcore";
export interface Job {
  spec: ServiceSpec;
  target: Target;
}

export type Ask =
  | { type: "open"; id: number; source: Source }
  | { type: "file"; id: number; file: File }
  | { type: "size"; id: number; job: Job }
  | { type: "try"; id: number; workers: number };

export interface Opened {
  jobs: number;
  spanMs: number;
  start: number | null;
  river: Float32Array;
  notes: string[];
}

export type Tell =
  | { type: "opened"; id: number; opened: Opened }
  | { type: "memory"; id: number; memory: MemoryReading }
  | { type: "step"; id: number; kind: Sizing["kind"]; workers: number; done: number; of: number; spread: number[] }
  | { type: "sized"; id: number }
  | { type: "tried"; id: number; metrics: RunMetrics; backlog: Float32Array }
  | { type: "failed"; id: number; message: string };
