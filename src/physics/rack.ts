import { BALL_RADIUS } from "./constants";
import { FOOT_SPOT_X, HEAD_STRING_X } from "./table";
import type { Ball, TableState } from "./types";

/**
 * Fixed 8-ball rack. The order is legal and never shuffled, so the same
 * break always starts from the same picture.
 *
 * Row 0 is the apex, facing the head of the table. The 8 sits in the middle
 * of the third row. The two back corners are one solid and one stripe.
 */
const RACK_IDS: readonly (readonly number[])[] = [
  [1],
  [9, 2],
  [10, 8, 3],
  [4, 11, 12, 5],
  [13, 6, 14, 7, 15],
];

function stillBall(id: number, x: number, y: number): Ball {
  return { id, x, y, vx: 0, vy: 0, wx: 0, wy: 0, wz: 0, pocketed: false };
}

export function createRack(): TableState {
  const balls: Ball[] = [];
  // A hair of clearance so the rack is tight without starting overlapped.
  const gap = BALL_RADIUS * 2 + 0.00015;
  const rowStep = gap * Math.sqrt(3) * 0.5;

  for (let row = 0; row < RACK_IDS.length; row++) {
    const ids = RACK_IDS[row];
    if (!ids) continue;
    const x = FOOT_SPOT_X + row * rowStep;
    const y0 = -((ids.length - 1) * gap) / 2;
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      if (id === undefined) continue;
      balls.push(stillBall(id, x, y0 + i * gap));
    }
  }

  balls.push(stillBall(0, HEAD_STRING_X, 0));
  balls.sort((a, b) => a.id - b.id);
  return { balls, time: 0 };
}

export function cloneState(state: TableState): TableState {
  return {
    time: state.time,
    balls: state.balls.map((ball) => ({ ...ball })),
  };
}

export function cueBall(state: TableState): Ball {
  const cue = state.balls.find((ball) => ball.id === 0);
  if (!cue) throw new Error("Cue ball is missing from the table.");
  return cue;
}
