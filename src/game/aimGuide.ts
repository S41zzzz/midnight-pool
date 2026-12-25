import { BALL_RADIUS } from "../physics/constants";
import { timeOfBallBall, timeOfCushion, timeOfJaw } from "../physics/collide";
import { cushionSegments, jaws } from "../physics/table";
import type { Ball, TableState } from "../physics/types";

const SEGMENTS = cushionSegments();
const JAWS = jaws();
const LIMIT = 8;

export interface AimGuide {
  /** Cue-ball centre at the moment of first contact, or the cushion contact. */
  endX: number;
  endY: number;
  kind: "ball" | "cushion";
  targetId: number | null;
  /** Direction the object ball leaves along, unit length. */
  objectX: number;
  objectY: number;
  legal: boolean;
}

function movingCue(cue: Ball, angle: number): Ball {
  return {
    ...cue,
    vx: Math.cos(angle),
    vy: Math.sin(angle),
  };
}

/**
 * First thing a centre-ball aim meets. A ball counts when the cue centre
 * passes within two radii, the same contact the simulator uses.
 */
export function predictAim(
  table: TableState,
  angle: number,
  legalIds: readonly number[],
): AimGuide | null {
  const cue = table.balls.find((ball) => ball.id === 0 && !ball.pocketed);
  if (!cue) return null;
  const moving = movingCue(cue, angle);

  let bestTime = LIMIT;
  let target: Ball | null = null;
  for (const ball of table.balls) {
    if (ball.id === 0 || ball.pocketed) continue;
    const still = { ...ball, vx: 0, vy: 0 };
    const time = timeOfBallBall(moving, still, LIMIT);
    if (time === null || time >= bestTime) continue;
    bestTime = time;
    target = ball;
  }

  let cushionTime = LIMIT;
  for (const segment of SEGMENTS) {
    const time = timeOfCushion(moving, segment.axis, segment.sign, LIMIT);
    if (time === null || time >= cushionTime) continue;
    const along = segment.axis === "y" ? moving.x + moving.vx * time : moving.y + moving.vy * time;
    if (along < segment.min - 1e-6 || along > segment.max + 1e-6) continue;
    cushionTime = time;
  }
  for (const jaw of JAWS) {
    const time = timeOfJaw(moving, jaw, LIMIT);
    if (time === null || time >= cushionTime) continue;
    cushionTime = time;
  }

  if (target && bestTime <= cushionTime + 1e-6) {
    const endX = cue.x + moving.vx * bestTime;
    const endY = cue.y + moving.vy * bestTime;
    let objectX = target.x - endX;
    let objectY = target.y - endY;
    const length = Math.hypot(objectX, objectY) || 1;
    objectX /= length;
    objectY /= length;
    return {
      endX,
      endY,
      kind: "ball",
      targetId: target.id,
      objectX,
      objectY,
      legal: legalIds.includes(target.id),
    };
  }

  const travel = cushionTime < LIMIT ? cushionTime : 0.4;
  return {
    endX: cue.x + moving.vx * travel,
    endY: cue.y + moving.vy * travel,
    kind: "cushion",
    targetId: null,
    objectX: 0,
    objectY: 0,
    legal: true,
  };
}

export function ghostRadius(): number {
  return BALL_RADIUS;
}
