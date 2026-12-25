import * as THREE from "three";
import { BALL_RADIUS } from "../physics/constants";
import { HALF_LENGTH, HALF_WIDTH, pockets } from "../physics/table";
import type { Ball, TableState } from "../physics/types";
import { TABLE_OUTER_HALF_LENGTH, TABLE_OUTER_HALF_WIDTH } from "./framing";

export interface CameraPose {
  position: THREE.Vector3;
  target: THREE.Vector3;
}

export interface BroadcastInput {
  table: TableState;
  aimAngle: number;
  shotActive: boolean;
  finalBall: boolean;
  computerTurn: boolean;
  rackOver: boolean;
  portrait: boolean;
  cramped: boolean;
  reducedMotion: boolean;
}

const LAMP = new THREE.Vector3(0, 2.25, 0);
const LAMP_RADIUS = 0.28;

function ballSpeed(ball: Ball): number {
  return Math.hypot(ball.vx, ball.vy);
}

function cueOf(table: TableState): Ball | undefined {
  return table.balls.find((ball) => ball.id === 0 && !ball.pocketed);
}

/**
 * Landscape screens are short and wide. Looking down the long rails turns the
 * table into a narrow strip, so the camera sits off the near side and shifts
 * behind the cue as the aim turns. The fit then fills the free band.
 */
function landscapeSeat(
  cue: { x: number; y: number },
  aimAngle: number,
  height: number,
  back: number,
  side: number,
): CameraPose {
  const aimX = Math.cos(aimAngle);
  const aimZ = Math.sin(aimAngle);
  // Look at the middle of the cloth. Tracking the cue on a short screen
  // pulls the camera back until the far rail fits, and the table shrinks.
  return {
    position: new THREE.Vector3(
      cue.x * 0.12 - aimX * back,
      height,
      side - aimZ * back * 0.25,
    ),
    target: new THREE.Vector3(cue.x * 0.05, 0.02, 0),
  };
}

/** Push a behind-cue seat out past the rails so a low camera is never inside the table. */
function seatBehindCue(
  cue: { x: number; y: number },
  aimAngle: number,
  back: number,
  height: number,
  lookAhead: number,
): CameraPose {
  const dirX = Math.cos(aimAngle);
  const dirZ = Math.sin(aimAngle);
  let distance = back;
  for (let i = 0; i < 18; i++) {
    const x = cue.x - dirX * distance;
    const z = cue.y - dirZ * distance;
    const inside =
      Math.abs(x) < TABLE_OUTER_HALF_LENGTH + 0.18 && Math.abs(z) < TABLE_OUTER_HALF_WIDTH + 0.18;
    if (!inside) break;
    distance += 0.08;
  }
  return {
    position: new THREE.Vector3(cue.x - dirX * distance, height, cue.y - dirZ * distance),
    target: new THREE.Vector3(cue.x + dirX * lookAhead, 0.02, cue.y + dirZ * lookAhead),
  };
}

/** Seat on the long axis, outside the rail nearer the cue, looking at the cloth. */
function portraitSeat(cue: { x: number; y: number }, height: number, back: number): CameraPose {
  const end = cue.x >= 0 ? 1 : -1;
  return {
    position: new THREE.Vector3(end * (TABLE_OUTER_HALF_LENGTH + back), height, 0),
    target: new THREE.Vector3(0, 0.03, 0),
  };
}

/** Low camera behind the cue ball, looking along the aim line. */
export function aimPose(table: TableState, aimAngle: number, portrait: boolean, cramped = false): CameraPose {
  const cue = cueOf(table) ?? { x: -0.6, y: 0 };
  if (cramped) return landscapeSeat(cue, aimAngle, 1.72, 0.12, 2.15);
  // A tall phone keeps the long rails upright. Leaving the long axis, or
  // sitting just behind a cue that has run to the foot, crops a rail and
  // turns the table. The fit then pulls this seat back until the cloth fills
  // the free playfield.
  if (portrait) return portraitSeat(cue, 3.05, 1.7);
  const pose = seatBehindCue(cue, aimAngle, 1.2, 1.02, 0.7);
  pose.target.x *= 0.7;
  pose.target.z *= 0.7;
  return pose;
}

/** Higher seat for the computer's visit, still looking at the cue ball. */
export function computerPose(table: TableState, aimAngle: number, cramped = false, portrait = false): CameraPose {
  const cue = cueOf(table) ?? { x: 0, y: 0 };
  // Stay on the same side of the table as the player's view. Crossing to the
  // far rail swings the camera through a diagonal and shrinks the cloth.
  if (cramped) {
    // A slightly higher seat on the same side, so the visit reads as the
    // computer's turn without turning the table into a narrow strip.
    return landscapeSeat(cue, aimAngle, 1.95, 0.16, 2.35);
  }
  if (portrait) {
    // Higher than the player's seat, still on the long axis, so the visit
    // reads as the computer's turn and the table stays upright.
    return portraitSeat(cue, 3.45, 1.95);
  }
  // A higher side seat, opposite the usual follow camera, so the visit reads
  // as the computer's turn and the cloth stays large enough to watch.
  const side = Math.sin(aimAngle) >= 0 ? -1 : 1;
  return {
    position: new THREE.Vector3(cue.x * 0.18, 2.45, side * 2.55),
    target: new THREE.Vector3(cue.x * 0.1, 0.03, cue.y * 0.08),
  };
}

function movingFocus(table: TableState): THREE.Vector3 {
  let x = 0;
  let z = 0;
  let weight = 0;
  for (const ball of table.balls) {
    if (ball.pocketed) continue;
    const speed = ballSpeed(ball);
    if (speed < 0.04) continue;
    const w = 0.4 + speed;
    x += ball.x * w;
    z += ball.y * w;
    weight += w;
  }
  if (weight < 1e-4) return new THREE.Vector3(0, 0.02, 0);
  return new THREE.Vector3(x / weight, 0.02, z / weight);
}

/** Pull back and follow the balls that are still moving, keeping the table readable. */
export function followPose(table: TableState, portrait: boolean, cramped = false): CameraPose {
  const focus = movingFocus(table);
  // Bias toward the action without losing the rails on a phone.
  const look = new THREE.Vector3(focus.x * 0.4, 0.02, focus.z * 0.35);
  if (portrait) {
    // Stay on the long axis. A side follow on a tall phone spins the table
    // and pushes a rail under the controls.
    return {
      position: new THREE.Vector3(-2.55, 3.25, 0),
      target: new THREE.Vector3(look.x * 0.08, 0.02, 0),
    };
  }
  if (cramped) {
    // A short landscape screen needs the whole table, kept between the side scores.
    return {
      position: new THREE.Vector3(look.x * 0.12, 2.05, 2.15),
      target: new THREE.Vector3(look.x * 0.12, 0.02, 0),
    };
  }
  return {
    position: new THREE.Vector3(look.x * 0.25, 2.35, 2.55),
    target: new THREE.Vector3(look.x * 0.2, 0.02, look.z * 0.15),
  };
}

/** Closer look when a ball is about to drop. */
export function pocketPose(table: TableState, portrait = false, cramped = false): CameraPose | null {
  let best: { ball: Ball; pocketX: number; pocketY: number; dist: number } | null = null;
  for (const ball of table.balls) {
    if (ball.pocketed) continue;
    const speed = ballSpeed(ball);
    if (speed < 0.05 || speed > 1.6) continue;
    for (const pocket of pockets()) {
      const dist = Math.hypot(ball.x - pocket.x, ball.y - pocket.y);
      if (dist > 0.22) continue;
      if (!best || dist < best.dist) best = { ball, pocketX: pocket.x, pocketY: pocket.y, dist };
    }
  }
  if (!best) return null;
  const awayX = best.ball.x - best.pocketX;
  const awayY = best.ball.y - best.pocketY;
  const len = Math.hypot(awayX, awayY) || 1;
  const reach = portrait || cramped ? 1.45 : 1.2;
  const height = portrait || cramped ? 1.25 : 0.95;
  return {
    position: new THREE.Vector3(
      best.pocketX + (awayX / len) * reach,
      height,
      best.pocketY + (awayY / len) * reach,
    ),
    target: new THREE.Vector3(best.pocketX, 0.0, best.pocketY),
  };
}

export function finalPose(table: TableState, portrait: boolean, cramped = false): CameraPose {
  const focus = movingFocus(table);
  const pose = followPose(table, portrait, cramped);
  pose.position.y = Math.max(1.35, pose.position.y - 0.2);
  if (portrait) pose.target.set(focus.x * 0.12, 0.02, 0);
  else pose.target.copy(focus);
  return pose;
}

export function desiredPose(input: BroadcastInput): CameraPose & { closeLook: boolean } {
  if (input.rackOver) {
    return { ...followPose(input.table, input.portrait, input.cramped), closeLook: false };
  }
  if (input.shotActive) {
    if (!input.reducedMotion) {
      const close = pocketPose(input.table, input.portrait, input.cramped);
      if (close) return { ...close, closeLook: true };
    }
    if (input.finalBall && !input.reducedMotion) {
      return { ...finalPose(input.table, input.portrait, input.cramped), closeLook: false };
    }
    return { ...followPose(input.table, input.portrait, input.cramped), closeLook: false };
  }
  if (input.computerTurn) {
    return { ...computerPose(input.table, input.aimAngle, input.cramped, input.portrait), closeLook: false };
  }
  return { ...aimPose(input.table, input.aimAngle, input.portrait, input.cramped), closeLook: false };
}

/** Keep the camera out of the lamp, above the rails, and clear of the balls. */
export function constrainPose(pose: CameraPose, table: TableState): CameraPose {
  const position = pose.position.clone();
  position.y = Math.max(position.y, 0.34);

  const insideTable =
    Math.abs(position.x) < TABLE_OUTER_HALF_LENGTH + 0.02 &&
    Math.abs(position.z) < TABLE_OUTER_HALF_WIDTH + 0.02;
  if (insideTable) position.y = Math.max(position.y, 0.42);
  // Keep a low camera from sitting inside a rail.
  const nearRail =
    Math.abs(position.x) < TABLE_OUTER_HALF_LENGTH + 0.12 &&
    Math.abs(position.z) < TABLE_OUTER_HALF_WIDTH + 0.12;
  if (nearRail) position.y = Math.max(position.y, 0.36);

  const fromLamp = position.clone().sub(LAMP);
  if (fromLamp.length() < LAMP_RADIUS) {
    fromLamp.normalize().multiplyScalar(LAMP_RADIUS);
    position.copy(LAMP).add(fromLamp);
  }

  for (const ball of table.balls) {
    if (ball.pocketed) continue;
    const center = new THREE.Vector3(ball.x, BALL_RADIUS, ball.y);
    const offset = position.clone().sub(center);
    if (offset.length() < 0.16) {
      offset.normalize().multiplyScalar(0.16);
      position.copy(center).add(offset);
      position.y = Math.max(position.y, 0.34);
    }
  }

  // Stay on the near side of the cloth rather than dropping under the bed.
  if (position.y < 0.3) position.y = 0.3;
  if (Math.abs(position.x) > HALF_LENGTH + 5.2) position.x = Math.sign(position.x) * (HALF_LENGTH + 5.2);
  if (Math.abs(position.z) > HALF_WIDTH + 5.2) position.z = Math.sign(position.z) * (HALF_WIDTH + 5.2);

  return { position, target: pose.target.clone() };
}

export function easePose(current: CameraPose, desired: CameraPose, dt: number, reducedMotion: boolean): CameraPose {
  const rate = reducedMotion ? 18 : 5.2;
  const t = 1 - Math.exp(-rate * Math.max(0, dt));
  return {
    position: current.position.clone().lerp(desired.position, t),
    target: current.target.clone().lerp(desired.target, t),
  };
}
