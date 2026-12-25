import { BALL_RADIUS, MAX_CUE_SPEED, MAX_TIP_OFFSET } from "./constants";
import type { Ball, Shot } from "./types";
import { clamp } from "./vec";

/** Keep a requested strike inside the miscue limit and the speed cap. */
export function normalizeShot(shot: Shot): Shot {
  let tipX = shot.tipX;
  let tipY = shot.tipY;
  const mag = Math.hypot(tipX, tipY);
  if (mag > MAX_TIP_OFFSET) {
    tipX = (tipX / mag) * MAX_TIP_OFFSET;
    tipY = (tipY / mag) * MAX_TIP_OFFSET;
  }
  return {
    angle: shot.angle,
    speed: clamp(shot.speed, 0, MAX_CUE_SPEED),
    tipX,
    tipY,
  };
}

/**
 * Apply a cue strike.
 *
 * A level cue delivers speed along the aim line. Hitting above or below centre
 * sets topspin or backspin:
 *   |ω| = (5/2) * (offset / R) * speed / R
 * Hitting at 2/5 of the radius above centre is the natural-roll height,
 * because then ω = speed / R as soon as the ball leaves the tip.
 * A sideways offset sets english, ωz, with the same (5/2) factor.
 */
export function applyStrike(cue: Ball, shot: Shot): void {
  const clean = normalizeShot(shot);
  const dx = Math.cos(clean.angle);
  const dy = Math.sin(clean.angle);

  cue.vx = dx * clean.speed;
  cue.vy = dy * clean.speed;
  cue.pocketed = false;

  // Rolling spin for a +x shot is +wy. Above-centre hits add that spin.
  const vertical = (2.5 * clean.tipY * clean.speed) / BALL_RADIUS;
  cue.wx = -dy * vertical;
  cue.wy = dx * vertical;

  // Positive tipX is the shooter's right. For an aim along +x that is -y,
  // and a forward push on the -y side is positive ωz.
  cue.wz = (2.5 * clean.tipX * clean.speed) / BALL_RADIUS;
}
