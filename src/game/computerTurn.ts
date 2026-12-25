import type { PlannedShot } from "./ai";

export const COMPUTER_THINK_MS = 420;
export const COMPUTER_LINE_MS = 1100;
export const COMPUTER_PRACTICE_MS = 480;
export const COMPUTER_SHOT_DEADLINE_MS = 6000;

export type ComputerPhase = "idle" | "place" | "think" | "line" | "practice" | "strike";

export interface ComputerTurn {
  phase: ComputerPhase;
  plan: PlannedShot | null;
  startedAt: number;
  thinkUntil: number;
  lineUntil: number;
  practiceAt: number;
}

export function idleComputerTurn(): ComputerTurn {
  return {
    phase: "idle",
    plan: null,
    startedAt: 0,
    thinkUntil: 0,
    lineUntil: 0,
    practiceAt: 0,
  };
}

export function startComputerTurn(now: number, needsPlace: boolean): ComputerTurn {
  return {
    phase: needsPlace ? "place" : "think",
    plan: null,
    startedAt: now,
    thinkUntil: now + COMPUTER_THINK_MS,
    lineUntil: 0,
    practiceAt: 0,
  };
}

/**
 * Old turn timing, kept so the stall can be reproduced.
 * A plan that arrives before the think pause ends is discarded.
 */
export function rememberPlanLate(turn: ComputerTurn, plan: PlannedShot | undefined, now: number): ComputerTurn {
  if (turn.phase !== "think" && turn.phase !== "place") return turn;
  if (now < turn.thinkUntil) return turn;
  return {
    ...turn,
    plan: plan ?? null,
    phase: "line",
    lineUntil: now + COMPUTER_LINE_MS,
  };
}

export function storePlan(turn: ComputerTurn, plan: PlannedShot): ComputerTurn {
  if (turn.phase === "idle" || turn.phase === "strike") return turn;
  return { ...turn, plan };
}

export function finishPlacement(turn: ComputerTurn, now: number): ComputerTurn {
  if (turn.phase !== "place") return turn;
  return { ...turn, phase: "think", thinkUntil: Math.max(turn.thinkUntil, now) };
}

export function advanceComputerTurn(turn: ComputerTurn, now: number): ComputerTurn {
  if (turn.phase === "idle") return turn;
  const overdue = now - turn.startedAt >= COMPUTER_SHOT_DEADLINE_MS;
  if (overdue && turn.plan) {
    return { ...turn, phase: "strike" };
  }
  if (turn.phase === "place") return turn;
  if (turn.phase === "think") {
    if (!turn.plan || now < turn.thinkUntil) return turn;
    return { ...turn, phase: "line", lineUntil: now + COMPUTER_LINE_MS };
  }
  if (turn.phase === "line") {
    // The lining-up message is already on screen. A missing plan must not
    // leave the cue frozen there.
    if (!turn.plan) return turn;
    if (now < turn.lineUntil) return turn;
    return { ...turn, phase: "practice", practiceAt: now };
  }
  if (turn.phase === "practice") {
    if (!turn.plan) return turn;
    if (now - turn.practiceAt < COMPUTER_PRACTICE_MS && !overdue) return turn;
    return { ...turn, phase: "strike" };
  }
  return turn;
}

export function computerTurnExpired(turn: ComputerTurn, now: number): boolean {
  return turn.phase !== "idle" && now - turn.startedAt >= COMPUTER_SHOT_DEADLINE_MS;
}
