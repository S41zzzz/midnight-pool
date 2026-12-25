import * as THREE from "three";
import type { Ball, TableState } from "../physics/types";
import { HALF_LENGTH, HALF_WIDTH } from "../physics/table";
import { TABLE_OUTER_HALF_LENGTH, TABLE_OUTER_HALF_WIDTH } from "./framing";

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
  // A cue frozen against the rail sits behind that rail from this seat. The rail
  // top is above the ball centre, so a low seat hides the cue. Lift the seat
  // only in that case; the usual behind view stays where it was.
  const againstRail =
    (position.z > HALF_WIDTH && cue.y > HALF_WIDTH - 0.18) ||
    (position.z < -HALF_WIDTH && cue.y < -HALF_WIDTH + 0.18) ||
    (position.x > HALF_LENGTH && cue.x > HALF_LENGTH - 0.18) ||
    (position.x < -HALF_LENGTH && cue.x < -HALF_LENGTH + 0.18);
  if (againstRail) position.y = Math.max(position.y, 1.32);
  return {
    position,
    target: new THREE.Vector3(cue.x + dirX * lookAhead, 0.03, cue.y + dirZ * lookAhead),
  };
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
