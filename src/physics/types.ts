/** One ball on the cloth. Angles are radians; spin is radians per second. */
export interface Ball {
  /** 0 is the cue ball. 1–7 solids, 8 the eight, 9–15 stripes. */
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /**
   * Angular velocity.
   * wx and wy are the horizontal-axis spin that sliding friction creates.
   * wz is sidespin (english), positive counter-clockwise when viewed from above.
   */
  wx: number;
  wy: number;
  wz: number;
  pocketed: boolean;
}

export interface TableState {
  balls: Ball[];
  /** Seconds of simulated time since the rack was set. */
  time: number;
}

/** Where and how hard the cue strikes the cue ball. */
export interface Shot {
  /** Aim direction in radians. 0 points along +x, toward the foot of the table. */
  angle: number;
  /** Cue-ball speed immediately after the strike, m/s. */
  speed: number;
  /**
   * Horizontal tip offset as a fraction of the radius.
   * Positive hits the right side of the cue ball from the shooter's view.
   */
  tipX: number;
  /**
   * Vertical tip offset as a fraction of the radius.
   * Positive is above centre (follow); negative is below centre (draw).
   */
  tipY: number;
}

export type CollisionKind = "ball" | "cushion" | "jaw";

export interface CollisionEvent {
  kind: CollisionKind;
  /** Closing speed along the contact normal, m/s. Always >= 0. */
  impactSpeed: number;
  ballIds: number[];
}

export interface PocketEvent {
  ballId: number;
  pocketId: string;
}

export interface StepEvents {
  collisions: CollisionEvent[];
  pockets: PocketEvent[];
}

export interface ShotTrace {
  /** First object ball the cue ball touched, or null if it hit nothing. */
  firstContactId: number | null;
  /** True once any ball has touched a cushion or jaw after that first contact. */
  railAfterContact: boolean;
  pocketed: number[];
  cueScratched: boolean;
}
