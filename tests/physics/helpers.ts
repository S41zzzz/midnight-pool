import { BALL_RADIUS } from "../../src/physics/constants";
import type { Ball, TableState } from "../../src/physics/types";

export function ball(partial: Partial<Ball> & { id: number; x: number; y: number }): Ball {
  return {
    vx: 0,
    vy: 0,
    wx: 0,
    wy: 0,
    wz: 0,
    pocketed: false,
    ...partial,
  };
}

export function stateOf(balls: Ball[]): TableState {
  return { balls, time: 0 };
}

export function nearly(actual: number, expected: number, tolerance: number): boolean {
  return Math.abs(actual - expected) <= tolerance;
}

export { BALL_RADIUS };
