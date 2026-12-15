import { formatSpan } from "./datetime";

export type SlaState = "ok" | "due_soon" | "breached" | "escalated";

export interface SlaReading {
  state: SlaState;
  remainingMs: number;
  overByMs: number;
  label: string;
}

export function readSla(
  since: string | null | undefined,
  targetMs: number,
  escalateMs: number,
  now = Date.now(),
): SlaReading | null {
  if (!since) return null;
  const elapsed = now - new Date(since).getTime();
  const remainingMs = targetMs - elapsed;
  if (elapsed >= escalateMs) {
    return { state: "escalated", remainingMs, overByMs: elapsed - targetMs, label: `${formatSpan(elapsed - targetMs)} over` };
  }
  if (remainingMs <= 0) {
    return { state: "breached", remainingMs, overByMs: -remainingMs, label: `${formatSpan(-remainingMs)} over` };
  }
  if (remainingMs <= targetMs * 0.2) {
    return { state: "due_soon", remainingMs, overByMs: 0, label: `${formatSpan(remainingMs)} left` };
  }
  return { state: "ok", remainingMs, overByMs: 0, label: `${formatSpan(remainingMs)} left` };
}

export function readDeadline(
  deadline: string | null | undefined,
  warnWithinMs: number,
  now = Date.now(),
): SlaReading | null {
  if (!deadline) return null;
  const remainingMs = new Date(deadline).getTime() - now;
  if (remainingMs <= 0) {
    return { state: "breached", remainingMs, overByMs: -remainingMs, label: `${formatSpan(-remainingMs)} over` };
  }
  if (remainingMs <= warnWithinMs) {
    return { state: "due_soon", remainingMs, overByMs: 0, label: `${formatSpan(remainingMs)} left` };
  }
  return { state: "ok", remainingMs, overByMs: 0, label: `${formatSpan(remainingMs)} left` };
}
