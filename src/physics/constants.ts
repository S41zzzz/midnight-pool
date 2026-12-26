/**
 * Physical constants for a 9-foot pool table, in SI units.
 *
 * The numbers follow ordinary cloth-and-phenolic play closely enough for
 * draw, follow, and english to show up, without claiming laboratory accuracy.
 * See the README for the equations these constants feed.
 */

/** Ball radius, metres. A regulation ball is 2.25 inches across. */
export const BALL_RADIUS = 0.028575;

/** Ball mass, kilograms. Used only when reporting energy; collisions assume equal mass. */
export const BALL_MASS = 0.170;

/** Solid-sphere moment of inertia, I = (2/5) m R^2. */
export const BALL_INERTIA = (2 / 5) * BALL_MASS * BALL_RADIUS * BALL_RADIUS;

export const GRAVITY = 9.81;

/**
 * Playing surface, cushion nose to cushion nose.
 * A "9-foot" table is about 100 in by 50 in inside the cushions.
 */
export const TABLE_LENGTH = 2.54;
export const TABLE_WIDTH = 1.27;

/** Sliding friction while the contact patch is still slipping on the cloth. */
export const MU_SLIDE = 0.2;

/**
 * Rolling resistance once the ball is rolling without slip.
 * About 0.025 is ordinary wool baize: a rolling ball slows with some weight
 * and stops, instead of drifting on like a puck on ice.
 */
export const MU_ROLL = 0.025;

/** Spinning (drilling) friction that bleeds off vertical-axis spin. */
export const MU_SPIN = 0.022;

/** Ball-ball coefficient of restitution. Below 1, so a collision cannot add energy. */
export const BALL_RESTITUTION = 0.95;

/** Ball-ball friction. This is what produces cut-induced throw. */
export const BALL_FRICTION = 0.06;

/** Cushion coefficient of restitution. */
export const CUSHION_RESTITUTION = 0.72;

/** Cushion friction. Sidespin changes the rebound through this term. */
export const CUSHION_FRICTION = 0.2;

/** Jaw (pocket knuckle) restitution. A bit deader than a rail. */
export const JAW_RESTITUTION = 0.62;

export const JAW_FRICTION = 0.18;

/**
 * Fixed physics step. 480 Hz keeps a full-power break from moving a ball
 * more than a fraction of a radius between collision checks.
 */
export const PHYSICS_DT = 1 / 480;

/** Hardest cue speed the controls can produce, metres per second. */
export const MAX_CUE_SPEED = 8.6;

/** Tip offset is limited to this fraction of the radius, to avoid a miscue. */
export const MAX_TIP_OFFSET = 0.55;

/**
 * Slip speed below which the ball is treated as rolling.
 * Kept tight on purpose: snapping spin onto the rolling constraint while a
 * noticeable slip remains can add a little rotational energy.
 */
export const SLIP_EPSILON = 1e-4;

/** Linear speed below which a rolling ball is brought to rest. */
export const REST_SPEED = 0.012;

/** Pocket jaw radius, metres. */
export const JAW_RADIUS = 0.016;

/**
 * How far the cushion nose stops short of a corner, measured along the rail.
 * The opening has to be wider than a ball or nothing drops.
 */
export const CORNER_MOUTH = 0.078;

/** Half-width of a side-pocket opening, metres. */
export const SIDE_MOUTH = 0.068;
