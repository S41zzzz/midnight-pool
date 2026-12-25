import {
  BALL_FRICTION,
  BALL_RADIUS,
  BALL_RESTITUTION,
  CUSHION_FRICTION,
  CUSHION_RESTITUTION,
  JAW_FRICTION,
  JAW_RESTITUTION,
} from "./constants";
import type { Ball } from "./types";
import { CENTER_MAX_X, CENTER_MAX_Y, type Jaw } from "./table";
import { hypot2 } from "./vec";

const EPS = 1e-10;

export interface Impact {
  /** Closing speed before the impulse, m/s. */
  impactSpeed: number;
}

/**
 * Equal-mass ball collision.
 *
 * The normal impulse uses restitution e <= 1, so the collision cannot add
 * energy. A friction impulse, capped by μ times the normal impulse, acts
 * opposite the tangential slip and is what makes a cut shot throw.
 * Linear momentum stays with the pair: the two impulses are equal and opposite.
 */
export function resolveBallBall(a: Ball, b: Ball): Impact | null {
  let nx = b.x - a.x;
  let ny = b.y - a.y;
  let dist = hypot2(nx, ny);
  if (dist < EPS) {
    nx = 1;
    ny = 0;
    dist = 1;
  } else {
    nx /= dist;
    ny /= dist;
  }

  // Separate any overlap without adding speed.
  const overlap = BALL_RADIUS * 2 - dist;
  if (overlap > 0) {
    const push = overlap * 0.5 + 1e-6;
    a.x -= nx * push;
    a.y -= ny * push;
    b.x += nx * push;
    b.y += ny * push;
  }

  const rvx = b.vx - a.vx;
  const rvy = b.vy - a.vy;
  const velNormal = rvx * nx + rvy * ny;
  // Positive velNormal means the balls are already separating.
  if (velNormal >= 0) return overlap > 0 ? { impactSpeed: 0 } : null;

  const impactSpeed = -velNormal;
  // Equal mass: each ball's normal speed changes by (1+e)/2 of the closing speed.
  const normalImpulse = ((1 + BALL_RESTITUTION) * impactSpeed) / 2;
  a.vx -= normalImpulse * nx;
  a.vy -= normalImpulse * ny;
  b.vx += normalImpulse * nx;
  b.vy += normalImpulse * ny;

  // Tangent, rotated a quarter turn from the normal.
  const tx = -ny;
  const ty = nx;

  // Surface velocity at the contact. Sidespin is the part that survives a
  // cloth-level contact; topspin mostly waits for the cloth after the hit.
  const aSpinX = -BALL_RADIUS * a.wz * ny;
  const aSpinY = BALL_RADIUS * a.wz * nx;
  const bSpinX = BALL_RADIUS * b.wz * ny;
  const bSpinY = -BALL_RADIUS * b.wz * nx;
  const slipX = a.vx + aSpinX - (b.vx + bSpinX);
  const slipY = a.vy + aSpinY - (b.vy + bSpinY);
  const slipT = slipX * tx + slipY * ty;

  // Tangential impulse on A, expressed as the velocity change J/m.
  // Relative slip of two equal spheres changes by 7 * (J/m): each ball's
  // centre speed changes by J/m, and each ball's sidespin changes the
  // contact speed by another (5/2) J/m. So the impulse that kills the slip
  // is J/m = -slip / 7. Friction caps that impulse at μ times the normal one.
  let tangentImpulse = -slipT / 7;
  const maxFriction = BALL_FRICTION * normalImpulse;
  if (tangentImpulse > maxFriction) tangentImpulse = maxFriction;
  if (tangentImpulse < -maxFriction) tangentImpulse = -maxFriction;

  a.vx += tangentImpulse * tx;
  a.vy += tangentImpulse * ty;
  b.vx -= tangentImpulse * tx;
  b.vy -= tangentImpulse * ty;

  // r × J gives the same sign of Δωz on both balls for this tangent impulse:
  // Δωz = (5/2) * (J/m) / R.
  const spinDelta = (2.5 * tangentImpulse) / BALL_RADIUS;
  a.wz += spinDelta;
  b.wz += spinDelta;

  return { impactSpeed };
}

/**
 * Reflect a ball off a rail.
 *
 * `nx, ny` is the inward normal, pointing from the cushion into the table.
 * Restitution scales the outgoing normal speed. Friction then acts along the
 * rail, and because the contact patch also carries sidespin, the rebound
 * angle depends on english.
 */
export function resolveCushion(
  ball: Ball,
  nx: number,
  ny: number,
  restitution = CUSHION_RESTITUTION,
  friction = CUSHION_FRICTION,
): Impact | null {
  const vn = ball.vx * nx + ball.vy * ny;
  if (vn >= 0) return null;

  const impactSpeed = -vn;
  const vnAfter = -restitution * vn;
  ball.vx += (vnAfter - vn) * nx;
  ball.vy += (vnAfter - vn) * ny;

  const tx = -ny;
  const ty = nx;
  // Contact is on the cushion side of the ball, r = -R n.
  // Sidespin adds -R * wz to the tangential speed (see README).
  const vt = ball.vx * tx + ball.vy * ty;
  const slip = vt - BALL_RADIUS * ball.wz;

  const normalImpulse = (1 + restitution) * impactSpeed;
  let tangentImpulse = (-slip) / 3.5;
  const maxFriction = friction * normalImpulse;
  if (tangentImpulse > maxFriction) tangentImpulse = maxFriction;
  if (tangentImpulse < -maxFriction) tangentImpulse = -maxFriction;

  ball.vx += tangentImpulse * tx;
  ball.vy += tangentImpulse * ty;
  // τz = -R * Jt for an impulse Jt along the tangent, so
  // Δwz = -(5/2) Jt / R.
  ball.wz -= (2.5 * tangentImpulse) / BALL_RADIUS;

  return { impactSpeed };
}

/** Bounce a ball off a pocket jaw, treated as a fixed circle. */
export function resolveJaw(ball: Ball, jaw: Jaw): Impact | null {
  let nx = ball.x - jaw.x;
  let ny = ball.y - jaw.y;
  let dist = hypot2(nx, ny);
  const minDist = BALL_RADIUS + jaw.radius;
  if (dist < EPS) {
    nx = 1;
    ny = 0;
    dist = 1;
  } else {
    nx /= dist;
    ny /= dist;
  }

  if (dist < minDist) {
    const push = minDist - dist + 1e-6;
    ball.x += nx * push;
    ball.y += ny * push;
  }

  // Inward normal for the ball is away from the jaw centre, which is (nx, ny).
  return resolveCushion(ball, nx, ny, JAW_RESTITUTION, JAW_FRICTION);
}

/** Earliest time a moving ball meets another ball, or null if they miss in `limit`. */
export function timeOfBallBall(a: Ball, b: Ball, limit: number): number | null {
  const rx = b.x - a.x;
  const ry = b.y - a.y;
  const vx = b.vx - a.vx;
  const vy = b.vy - a.vy;
  const radius = BALL_RADIUS * 2;
  const c = rx * rx + ry * ry - radius * radius;
  const bTerm = 2 * (rx * vx + ry * vy);
  const aTerm = vx * vx + vy * vy;

  if (c <= 0) {
    // Already touching or overlapping. Collide now if they are closing.
    if (bTerm < 0) return 0;
    return null;
  }
  if (aTerm < EPS) return null;

  const disc = bTerm * bTerm - 4 * aTerm * c;
  if (disc < 0) return null;
  const sqrt = Math.sqrt(disc);
  const t = (-bTerm - sqrt) / (2 * aTerm);
  if (t < -1e-8 || t > limit) return null;
  return Math.max(0, t);
}

/** Time for a ball centre to reach an axis-aligned cushion line. */
export function timeOfCushion(
  ball: Ball,
  axis: "x" | "y",
  sign: 1 | -1,
  limit: number,
): number | null {
  const pos = axis === "x" ? ball.x : ball.y;
  const vel = axis === "x" ? ball.vx : ball.vy;
  const boundary = sign * (axis === "x" ? CENTER_MAX_X : CENTER_MAX_Y);
  if (sign > 0) {
    if (pos >= boundary - 1e-8 && vel > 0) return 0;
    if (vel <= 0) return null;
    const t = (boundary - pos) / vel;
    if (t < 0 || t > limit) return null;
    return t;
  }
  if (pos <= boundary + 1e-8 && vel < 0) return 0;
  if (vel >= 0) return null;
  const t = (boundary - pos) / vel;
  if (t < 0 || t > limit) return null;
  return t;
}

/** Time for a ball to meet a jaw circle. */
export function timeOfJaw(ball: Ball, jaw: Jaw, limit: number): number | null {
  const rx = ball.x - jaw.x;
  const ry = ball.y - jaw.y;
  const radius = BALL_RADIUS + jaw.radius;
  const c = rx * rx + ry * ry - radius * radius;
  const bTerm = 2 * (rx * ball.vx + ry * ball.vy);
  const aTerm = ball.vx * ball.vx + ball.vy * ball.vy;

  if (c <= 0) {
    if (bTerm < 0) return 0;
    return null;
  }
  if (aTerm < EPS) return null;
  const disc = bTerm * bTerm - 4 * aTerm * c;
  if (disc < 0) return null;
  const t = (-bTerm - Math.sqrt(disc)) / (2 * aTerm);
  if (t < -1e-8 || t > limit) return null;
  return Math.max(0, t);
}
