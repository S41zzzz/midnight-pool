import * as THREE from "three";
import type { Ball, TableState } from "../physics/types";
import { HALF_LENGTH, HALF_WIDTH } from "../physics/table";
import { RAIL_THICKNESS, TABLE_OUTER_HALF_LENGTH, TABLE_OUTER_HALF_WIDTH } from "./framing";

/** Stay inside the glasses and patrons that stand just outside the rails. */
const SIDE_CLEAR = HALF_WIDTH + RAIL_THICKNESS + 0.22;
const FOOT_CLEAR = HALF_LENGTH + RAIL_THICKNESS + 0.18;
const HEAD_CLEAR = -(HALF_LENGTH + RAIL_THICKNESS + 0.78);
/** High enough to see the cue over a side or foot rail, and above the cue stick. */
const RAIL_SEAT_HEIGHT = 1.85;
/** The head side has room to sit further back, so the far end of the table stays in view. */
const HEAD_SEAT_HEIGHT = 1.42;

export interface CameraPose {
  position: THREE.Vector3;
  target: THREE.Vector3;
}

export interface BehindInput {
  table: TableState;
  aimAngle: number;
  shotActive: boolean;
  cramped: boolean;
}

function cueOf(table: TableState): Ball | undefined {
  return table.balls.find((ball) => ball.id === 0 && !ball.pocketed);
}

function movingFocus(table: TableState): THREE.Vector3 {
  let x = 0;
  let z = 0;
  let weight = 0;
  for (const ball of table.balls) {
    if (ball.pocketed) continue;
    const speed = Math.hypot(ball.vx, ball.vy);
    if (speed < 0.04) continue;
    const w = 0.4 + speed;
    x += ball.x * w;
    z += ball.y * w;
    weight += w;
  }
  if (weight < 1e-4) return new THREE.Vector3(0, 0.02, 0);
  return new THREE.Vector3(x / weight, 0.02, z / weight);
}

/** Low seat behind the cue ball, looking along the aim line. */
export function behindPose(table: TableState, aimAngle: number, back = 1.18, height = 0.86, lookAhead = 0.62): CameraPose {
  const cue = cueOf(table) ?? { x: -0.6, y: 0 };
  const dirX = Math.cos(aimAngle);
  const dirZ = Math.sin(aimAngle);
  let distance = back;
  for (let i = 0; i < 16; i++) {
    const x = cue.x - dirX * distance;
    const z = cue.y - dirZ * distance;
    const inside =
      Math.abs(x) < TABLE_OUTER_HALF_LENGTH + 0.16 && Math.abs(z) < TABLE_OUTER_HALF_WIDTH + 0.16;
    if (!inside) break;
    distance += 0.08;
  }
  const position = new THREE.Vector3(cue.x - dirX * distance, height, cue.y - dirZ * distance);
  keepSeatClear(position, cue);
  return {
    position,
    target: new THREE.Vector3(cue.x + dirX * lookAhead, 0.03, cue.y + dirZ * lookAhead),
  };
}

/**
 * A seat behind a cue frozen on a rail lands in the glasses and shelves, and the
 * rail hides the ball. Keep the camera in the open gap and raise it so the cue
 * stays visible. The usual seat, away from the rails, is left alone.
 */
export function keepSeatClear(position: THREE.Vector3, cue: { x: number; y: number }): void {
  const nearRail =
    cue.x > HALF_LENGTH - 0.22 ||
    cue.x < -(HALF_LENGTH - 0.22) ||
    cue.y > HALF_WIDTH - 0.22 ||
    cue.y < -(HALF_WIDTH - 0.22);
  if (!nearRail) return;
  let moved = false;
  if (position.z > SIDE_CLEAR) {
    position.z = SIDE_CLEAR;
    moved = true;
  } else if (position.z < -SIDE_CLEAR) {
    position.z = -SIDE_CLEAR;
    moved = true;
  }
  if (position.x > FOOT_CLEAR) {
    position.x = FOOT_CLEAR;
    moved = true;
  } else if (position.x < HEAD_CLEAR) {
    position.x = HEAD_CLEAR;
    moved = true;
  }
  const outsideRail =
    (position.z > HALF_WIDTH && cue.y > HALF_WIDTH - 0.2) ||
    (position.z < -HALF_WIDTH && cue.y < -(HALF_WIDTH - 0.2)) ||
    (position.x > HALF_LENGTH && cue.x > HALF_LENGTH - 0.2) ||
    (position.x < -HALF_LENGTH && cue.x < -(HALF_LENGTH - 0.2));
  if (moved || outsideRail) {
    const headOnly = cue.x < -(HALF_LENGTH - 0.22) && Math.abs(cue.y) < HALF_WIDTH - 0.22;
    position.y = Math.max(position.y, headOnly ? HEAD_SEAT_HEIGHT : RAIL_SEAT_HEIGHT);
  }
}

/** After the hit, ease back a little and follow the balls that are still moving. */
export function followPose(table: TableState, aimAngle: number, cramped = false): CameraPose {
  const seat = cramped
    ? behindPose(table, aimAngle, 1.85, 1.45, 0.7)
    : behindPose(table, aimAngle, 1.7, 1.35, 0.9);
  const focus = movingFocus(table);
  seat.target.lerp(focus, 0.35);
  return seat;
}

export function desiredBehindPose(input: BehindInput): CameraPose {
  if (input.shotActive) return followPose(input.table, input.aimAngle, input.cramped);
  // A short landscape screen needs the cue ball above the controls.
  if (input.cramped) return behindPose(input.table, input.aimAngle, 1.38, 1.08, 0.48);
  return behindPose(input.table, input.aimAngle);
}

export function easePose(current: CameraPose, desired: CameraPose, dt: number, reducedMotion: boolean): CameraPose {
  const rate = reducedMotion ? 18 : 4.8;
  const t = 1 - Math.exp(-rate * Math.max(0, dt));
  return {
    position: current.position.clone().lerp(desired.position, t),
    target: current.target.clone().lerp(desired.target, t),
  };
}
