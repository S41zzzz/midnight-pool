import {
  BALL_RADIUS,
  CORNER_MOUTH,
  JAW_RADIUS,
  SIDE_MOUTH,
  TABLE_LENGTH,
  TABLE_WIDTH,
} from "./constants";

export const HALF_LENGTH = TABLE_LENGTH / 2;
export const HALF_WIDTH = TABLE_WIDTH / 2;

/** Ball-centre limits against a cushion nose. */
export const CENTER_MAX_X = HALF_LENGTH - BALL_RADIUS;
export const CENTER_MAX_Y = HALF_WIDTH - BALL_RADIUS;

export interface CushionSegment {
  id: string;
  /** Axis the cushion blocks. */
  axis: "x" | "y";
  /** +1 for the positive side of the table, -1 for the negative side. */
  sign: 1 | -1;
  /** Inclusive span along the free axis, in ball-centre coordinates. */
  min: number;
  max: number;
}

export interface Jaw {
  id: string;
  x: number;
  y: number;
  radius: number;
}

export interface Pocket {
  id: string;
  x: number;
  y: number;
  /** Capture radius measured from the pocket centre to the ball centre. */
  radius: number;
}

/**
 * Cushion segments in ball-centre space.
 * Gaps at the six pockets are left open so a ball can fall in.
 * Jaw circles sit on the ends of those segments and can spit a ball back out.
 */
export function cushionSegments(): CushionSegment[] {
  const xInner = HALF_LENGTH - CORNER_MOUTH;
  const yInner = HALF_WIDTH - CORNER_MOUTH;
  const sideGap = SIDE_MOUTH;

  return [
    // Long rails, split by the side pockets.
    { id: "north-west", axis: "y", sign: 1, min: -xInner, max: -sideGap },
    { id: "north-east", axis: "y", sign: 1, min: sideGap, max: xInner },
    { id: "south-west", axis: "y", sign: -1, min: -xInner, max: -sideGap },
    { id: "south-east", axis: "y", sign: -1, min: sideGap, max: xInner },
    // Short rails.
    { id: "west", axis: "x", sign: -1, min: -yInner, max: yInner },
    { id: "east", axis: "x", sign: 1, min: -yInner, max: yInner },
  ];
}

function jawAtRailEnd(axis: "x" | "y", sign: 1 | -1, along: number, id: string): Jaw {
  // Sit the knuckle just outside the cushion nose, at the end of the segment,
  // so a ball aimed at the point of the jaw clips it and can rattle out.
  const outward = BALL_RADIUS * 0.15;
  if (axis === "y") {
    return {
      id,
      x: along,
      y: sign * (HALF_WIDTH + outward),
      radius: JAW_RADIUS,
    };
  }
  return {
    id,
    x: sign * (HALF_LENGTH + outward),
    y: along,
    radius: JAW_RADIUS,
  };
}

export function jaws(): Jaw[] {
  const xInner = HALF_LENGTH - CORNER_MOUTH;
  const yInner = HALF_WIDTH - CORNER_MOUTH;
  const sideGap = SIDE_MOUTH;
  return [
    jawAtRailEnd("y", 1, -xInner, "jaw-nw-north"),
    jawAtRailEnd("y", 1, xInner, "jaw-ne-north"),
    jawAtRailEnd("y", -1, -xInner, "jaw-sw-south"),
    jawAtRailEnd("y", -1, xInner, "jaw-se-south"),
    jawAtRailEnd("y", 1, -sideGap, "jaw-n-side-w"),
    jawAtRailEnd("y", 1, sideGap, "jaw-n-side-e"),
    jawAtRailEnd("y", -1, -sideGap, "jaw-s-side-w"),
    jawAtRailEnd("y", -1, sideGap, "jaw-s-side-e"),
    jawAtRailEnd("x", -1, -yInner, "jaw-w-south"),
    jawAtRailEnd("x", -1, yInner, "jaw-w-north"),
    jawAtRailEnd("x", 1, -yInner, "jaw-e-south"),
    jawAtRailEnd("x", 1, yInner, "jaw-e-north"),
  ];
}

export function pockets(): Pocket[] {
  const cornerOut = 0.012;
  return [
    { id: "corner-nw", x: -HALF_LENGTH - cornerOut, y: HALF_WIDTH + cornerOut, radius: 0.062 },
    { id: "corner-ne", x: HALF_LENGTH + cornerOut, y: HALF_WIDTH + cornerOut, radius: 0.062 },
    { id: "corner-sw", x: -HALF_LENGTH - cornerOut, y: -HALF_WIDTH - cornerOut, radius: 0.062 },
    { id: "corner-se", x: HALF_LENGTH + cornerOut, y: -HALF_WIDTH - cornerOut, radius: 0.062 },
    { id: "side-n", x: 0, y: HALF_WIDTH + 0.02, radius: 0.058 },
    { id: "side-s", x: 0, y: -HALF_WIDTH - 0.02, radius: 0.058 },
  ];
}

/** Head string, a quarter of the way from the head rail. Kitchen is behind it. */
export const HEAD_STRING_X = -HALF_LENGTH + TABLE_LENGTH / 4;

/** Foot spot, where the apex ball of the rack sits. */
export const FOOT_SPOT_X = HALF_LENGTH - TABLE_LENGTH / 4;

export function inKitchen(x: number): boolean {
  return x <= HEAD_STRING_X - BALL_RADIUS * 0.25;
}

/**
 * A ball is on the cloth if its centre is inside the cushion rectangle,
 * allowing a small tolerance so a ball resting on a rail still counts.
 */
export function onPlayingSurface(x: number, y: number): boolean {
  return Math.abs(x) <= CENTER_MAX_X + 0.002 && Math.abs(y) <= CENTER_MAX_Y + 0.002;
}

export function findPocket(x: number, y: number): Pocket | null {
  for (const pocket of pockets()) {
    const dx = x - pocket.x;
    const dy = y - pocket.y;
    if (dx * dx + dy * dy <= pocket.radius * pocket.radius) {
      // Only capture once the centre has crossed the cushion nose.
      // Otherwise a ball frozen on the rail beside the pocket would drop.
      const pastNose =
        Math.abs(x) > HALF_LENGTH - BALL_RADIUS * 0.35 ||
        Math.abs(y) > HALF_WIDTH - BALL_RADIUS * 0.35;
      if (pastNose) return pocket;
    }
  }
  return null;
}
