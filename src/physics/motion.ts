import {
  BALL_RADIUS,
  GRAVITY,
  MU_ROLL,
  MU_SLIDE,
  MU_SPIN,
  REST_SPEED,
  SLIP_EPSILON,
} from "./constants";
import type { Ball } from "./types";
import { hypot2 } from "./vec";

/**
 * Slip velocity of the cloth contact point.
 *
 * With z up, the contact point sits at (0, 0, -R). Its velocity is
 *   u = (vx - R * wy, vy + R * wx).
 * Pure rolling means u = 0, which is wy = vx/R and wx = -vy/R.
 */
export function slipVelocity(ball: Ball): { x: number; y: number; speed: number } {
  const x = ball.vx - BALL_RADIUS * ball.wy;
  const y = ball.vy + BALL_RADIUS * ball.wx;
  return { x, y, speed: hypot2(x, y) };
}

export function speedOf(ball: Ball): number {
  return hypot2(ball.vx, ball.vy);
}

export function isBallMoving(ball: Ball): boolean {
  if (ball.pocketed) return false;
  if (speedOf(ball) > REST_SPEED) return true;
  if (slipVelocity(ball).speed > SLIP_EPSILON) return true;
  // Leftover english on a ball that has stopped sliding does not move it.
  // The shot is over once every ball has stopped travelling.
  return false;
}

export function anyBallMoving(balls: readonly Ball[]): boolean {
  return balls.some(isBallMoving);
}

/** Snap a nearly stopped ball to rest so the turn can end. */
export function settleBall(ball: Ball): void {
  if (ball.pocketed) return;
  if (!isBallMoving(ball)) {
    ball.vx = 0;
    ball.vy = 0;
    ball.wx = 0;
    ball.wy = 0;
    ball.wz = 0;
  }
}

function decaySideSpin(ball: Ball, dt: number): void {
  if (ball.wz === 0 || dt <= 0) return;
  // Torque from drilling friction: |αz| = (5/2) μ_spin g / R.
  const alpha = (2.5 * MU_SPIN * GRAVITY) / BALL_RADIUS;
  const delta = alpha * dt;
  if (Math.abs(ball.wz) <= delta) ball.wz = 0;
  else ball.wz -= Math.sign(ball.wz) * delta;
}

/**
 * Apply sliding friction for `dt` seconds.
 * Friction is opposite the slip, so both the linear speed and the slip shrink.
 * The slip itself shrinks at (7/2) μ g, which is why a sliding ball turns
 * into a rolling one after t = (2/7) |u| / (μ g).
 */
function applySlide(ball: Ball, dt: number): void {
  const slip = slipVelocity(ball);
  if (slip.speed < 1e-12 || dt <= 0) return;

  const ax = -MU_SLIDE * GRAVITY * (slip.x / slip.speed);
  const ay = -MU_SLIDE * GRAVITY * (slip.y / slip.speed);

  ball.x += ball.vx * dt + 0.5 * ax * dt * dt;
  ball.y += ball.vy * dt + 0.5 * ay * dt * dt;
  ball.vx += ax * dt;
  ball.vy += ay * dt;

  // αx = (5/2) ay / R, αy = -(5/2) ax / R, from τ = r × F with r = (0, 0, -R).
  ball.wx += ((2.5 * ay) / BALL_RADIUS) * dt;
  ball.wy += ((-2.5 * ax) / BALL_RADIUS) * dt;
}

/**
 * Lock spin to the rolling constraint and bleed speed through rolling resistance.
 * Call this only when the slip is already negligible, so rewriting wx and wy
 * cannot invent energy.
 */
function applyRoll(ball: Ball, dt: number): void {
  if (dt <= 0) return;
  const speed = speedOf(ball);
  ball.wx = -ball.vy / BALL_RADIUS;
  ball.wy = ball.vx / BALL_RADIUS;
  if (speed < 1e-9) {
    ball.vx = 0;
    ball.vy = 0;
    ball.wx = 0;
    ball.wy = 0;
    return;
  }

  const decel = MU_ROLL * GRAVITY;
  const newSpeed = Math.max(0, speed - decel * dt);
  const travel = ((speed + newSpeed) * 0.5) * dt;
  const scale = newSpeed / speed;
  ball.x += (ball.vx / speed) * travel;
  ball.y += (ball.vy / speed) * travel;
  ball.vx *= scale;
  ball.vy *= scale;
  ball.wx = -ball.vy / BALL_RADIUS;
  ball.wy = ball.vx / BALL_RADIUS;
}

/**
 * Advance one ball across `dt`, switching from slide to roll if the slip
 * dies inside the interval. Position uses constant acceleration while sliding
 * and constant deceleration while rolling, so the path stays smooth.
 */
export function integrateBall(ball: Ball, dt: number): void {
  if (ball.pocketed || dt <= 0) return;

  decaySideSpin(ball, dt);

  const slip = slipVelocity(ball);
  if (slip.speed > SLIP_EPSILON) {
    const slideTime = slip.speed / (3.5 * MU_SLIDE * GRAVITY);
    if (slideTime >= dt) {
      applySlide(ball, dt);
    } else {
      applySlide(ball, slideTime);
      applyRoll(ball, dt - slideTime);
    }
  } else {
    applyRoll(ball, dt);
  }

  settleBall(ball);
}

/** Seconds of sliding left before this ball starts to roll, or 0 if it already rolls. */
export function slideTimeRemaining(ball: Ball): number {
  const slip = slipVelocity(ball).speed;
  if (slip <= SLIP_EPSILON) return 0;
  return slip / (3.5 * MU_SLIDE * GRAVITY);
}
