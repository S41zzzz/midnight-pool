import { BALL_INERTIA, BALL_MASS } from "./constants";
import type { Ball } from "./types";

/** Translational plus rotational kinetic energy of one ball, in joules. */
export function ballEnergy(ball: Ball): number {
  if (ball.pocketed) return 0;
  const linear = 0.5 * BALL_MASS * (ball.vx * ball.vx + ball.vy * ball.vy);
  const spin = 0.5 * BALL_INERTIA * (ball.wx * ball.wx + ball.wy * ball.wy + ball.wz * ball.wz);
  return linear + spin;
}

export function totalEnergy(balls: readonly Ball[]): number {
  let sum = 0;
  for (const ball of balls) sum += ballEnergy(ball);
  return sum;
}

export function linearMomentum(balls: readonly Ball[]): { x: number; y: number } {
  let x = 0;
  let y = 0;
  for (const ball of balls) {
    if (ball.pocketed) continue;
    x += BALL_MASS * ball.vx;
    y += BALL_MASS * ball.vy;
  }
  return { x, y };
}
