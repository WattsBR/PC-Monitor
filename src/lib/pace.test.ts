import { expect, test } from "vitest";
import { MIN_ELAPSED_MS, quotaPace } from "@/lib/pace";

const H = 3_600_000;
const now = Date.UTC(2026, 11, 19, 12);
// a 5 h window that started `elapsedH` hours ago
const win = (used: number, elapsedH: number, windowMin = 300) =>
  ({ id: "5h", label: "Sessão", used, windowMin, resetsAt: now - elapsedH * H + windowMin * 60_000 });

test("fast pace: full before the reset", () => {
  // 50% in 1 h of 5 h → 50%/h → full in 1 more hour, reset in 4 h
  const p = quotaPace(win(50, 1), now)!;
  expect(p.expected).toBeCloseTo(20);
  expect(p.projected).toBeCloseTo(250);
  expect(p.fullAt).toBe(now + H);
});

test("slow pace: lasts until the reset", () => {
  const p = quotaPace(win(20, 2), now)!; // 10%/h → 50% at the reset
  expect(p.expected).toBeCloseTo(40);
  expect(p.projected).toBeCloseTo(50);
  expect(p.fullAt).toBeNull();
});

test("too early or nothing used: no projection", () => {
  expect(quotaPace(win(30, (MIN_ELAPSED_MS - 1) / H), now)).toMatchObject({ projected: null, fullAt: null });
  expect(quotaPace(win(0, 2), now)).toMatchObject({ expected: 40, projected: null, fullAt: null });
});

test("already full: full now", () => {
  expect(quotaPace(win(100, 1), now)!.fullAt).toBe(now);
});

test("no window info or already renewed: null", () => {
  expect(quotaPace({ id: "x", label: "x", used: 10, resetsAt: null, windowMin: 300 }, now)).toBeNull();
  expect(quotaPace({ id: "x", label: "x", used: 10, resetsAt: now + H, windowMin: null }, now)).toBeNull();
  expect(quotaPace(win(10, 6), now)).toBeNull(); // reset was an hour ago
});
