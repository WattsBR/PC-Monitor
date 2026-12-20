import { clamp } from "@/lib/utils";
import type { QuotaWindow } from "@/types";

/** Below this much elapsed time the rate is too noisy to project (a single request early in the window). */
export const MIN_ELAPSED_MS = 15 * 60_000;

export type Pace = {
  /** Usage an even pace would have reached by now, 0–100. */
  expected: number;
  /** Usage at the reset if the pace so far continues, or null while too early to tell. */
  projected: number | null;
  /** When the window runs out at the pace so far, or null if it lasts until the reset. */
  fullAt: number | null;
};

/**
 * Compares a quota window's usage with an even pace and extrapolates the pace so far to the reset:
 * rate = used / elapsed, so the window is full after (100 − used) / rate more.
 */
export function quotaPace(w: QuotaWindow, now: number): Pace | null {
  if (!w.resetsAt || !w.windowMin || w.resetsAt <= now) return null;
  const len = w.windowMin * 60_000;
  const elapsed = now - (w.resetsAt - len);
  if (elapsed <= 0) return null;
  const expected = clamp((elapsed / len) * 100);
  if (elapsed < MIN_ELAPSED_MS || w.used <= 0) return { expected, projected: null, fullAt: null };
  const rate = w.used / elapsed; // % per ms
  const projected = w.used + rate * (w.resetsAt - now);
  const fullAt = w.used >= 100 ? now : now + (100 - w.used) / rate;
  return { expected, projected, fullAt: fullAt < w.resetsAt ? fullAt : null };
}
