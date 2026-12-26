import type { Ball } from "../physics/types";

/**
 * Physics spin in Three.js axes.
 *
 * Physics is right-handed with z up. The scene maps physics (x, y) to
 * Three.js (X, Z) with Y up. Swapping Y and Z flips handedness, so the
 * mapped spin has to change sign. Without that flip a ball rolling forward
 * turns backwards on the cloth.
 */
export function threeSpin(ball: Pick<Ball, "wx" | "wy" | "wz">): { x: number; y: number; z: number } {
  return { x: -ball.wx, y: -ball.wz, z: -ball.wy };
}

/**
 * Velocity of the top of the ball from its spin alone, in Three.js axes.
 * For pure rolling this matches the travel direction (vx, 0, vy).
 */
export function topSpinVelocity(
  ball: Pick<Ball, "wx" | "wy" | "wz">,
  radius: number,
): { x: number; y: number; z: number } {
  const omega = threeSpin(ball);
  // ω × (0, R, 0) = (-ωz R, 0, ωx R)
  return { x: -omega.z * radius, y: 0, z: omega.x * radius };
}
