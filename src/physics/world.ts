import {
  BALL_RADIUS,
  PHYSICS_DT,
} from "./constants";
import {
  resolveBallBall,
  resolveCushion,
  resolveJaw,
  timeOfBallBall,
  timeOfCushion,
  timeOfJaw,
} from "./collide";
import { anyBallMoving, integrateBall } from "./motion";
import { cloneState } from "./rack";
import {
  CENTER_MAX_X,
  CENTER_MAX_Y,
  HALF_LENGTH,
  HALF_WIDTH,
  cushionSegments,
  findPocket,
  jaws,
  type CushionSegment,
} from "./table";
import type {
  Ball,
  CollisionEvent,
  PocketEvent,
  ShotTrace,
  StepEvents,
  TableState,
} from "./types";

const SEGMENTS = cushionSegments();
const JAWS = jaws();

/** How far past the rails a ball may travel before the pocket backstop catches it. */
const BACKSTOP_X = HALF_LENGTH + 0.055;
const BACKSTOP_Y = HALF_WIDTH + 0.055;

interface Candidate {
  time: number;
  kind: "ball" | "cushion" | "jaw" | "backstop";
  a: number;
  b: number;
  segment?: CushionSegment;
  jawIndex?: number;
  axis?: "x" | "y";
  sign?: 1 | -1;
}

function emptyEvents(): StepEvents {
  return { collisions: [], pockets: [] };
}

function activeBalls(state: TableState): Ball[] {
  return state.balls.filter((ball) => !ball.pocketed);
}

function segmentContains(segment: CushionSegment, ball: Ball, time: number): boolean {
  const along = segment.axis === "y" ? ball.x + ball.vx * time : ball.y + ball.vy * time;
  return along >= segment.min - 1e-6 && along <= segment.max + 1e-6;
}

function findEarliest(state: TableState, limit: number): Candidate | null {
  let best: Candidate | null = null;
  const balls = activeBalls(state);

  const consider = (candidate: Candidate) => {
    if (candidate.time < -1e-9 || candidate.time > limit + 1e-9) return;
    if (
      !best ||
      candidate.time < best.time - 1e-10 ||
      (Math.abs(candidate.time - best.time) <= 1e-10 && candidate.a < best.a)
    ) {
      best = candidate;
    }
  };

  for (let i = 0; i < balls.length; i++) {
    const a = balls[i];
    if (!a) continue;
    for (let j = i + 1; j < balls.length; j++) {
      const b = balls[j];
      if (!b) continue;
      const time = timeOfBallBall(a, b, limit);
      if (time !== null) consider({ time, kind: "ball", a: a.id, b: b.id });
    }

    for (const segment of SEGMENTS) {
      const time = timeOfCushion(a, segment.axis, segment.sign, limit);
      if (time === null) continue;
      if (!segmentContains(segment, a, time)) continue;
      consider({
        time,
        kind: "cushion",
        a: a.id,
        b: -1,
        segment,
      });
    }

    for (let j = 0; j < JAWS.length; j++) {
      const jaw = JAWS[j];
      if (!jaw) continue;
      const time = timeOfJaw(a, jaw, limit);
      if (time !== null) consider({ time, kind: "jaw", a: a.id, b: -1, jawIndex: j });
    }

    // Backstop: keep a missed ball from leaving the world.
    if (a.vx > 0) {
      const t = (BACKSTOP_X - a.x) / a.vx;
      if (t >= 0 && t <= limit) consider({ time: t, kind: "backstop", a: a.id, b: -1, axis: "x", sign: 1 });
    } else if (a.vx < 0) {
      const t = (-BACKSTOP_X - a.x) / a.vx;
      if (t >= 0 && t <= limit) consider({ time: t, kind: "backstop", a: a.id, b: -1, axis: "x", sign: -1 });
    }
    if (a.vy > 0) {
      const t = (BACKSTOP_Y - a.y) / a.vy;
      if (t >= 0 && t <= limit) consider({ time: t, kind: "backstop", a: a.id, b: -1, axis: "y", sign: 1 });
    } else if (a.vy < 0) {
      const t = (-BACKSTOP_Y - a.y) / a.vy;
      if (t >= 0 && t <= limit) consider({ time: t, kind: "backstop", a: a.id, b: -1, axis: "y", sign: -1 });
    }
  }

  return best;
}

function ballById(state: TableState, id: number): Ball {
  const ball = state.balls.find((item) => item.id === id);
  if (!ball) throw new Error(`Ball ${id} is missing.`);
  return ball;
}

function capturePockets(state: TableState, events: StepEvents): void {
  for (const ball of state.balls) {
    if (ball.pocketed) continue;
    const pocket = findPocket(ball.x, ball.y);
    if (!pocket) continue;
    ball.pocketed = true;
    ball.vx = 0;
    ball.vy = 0;
    ball.wx = 0;
    ball.wy = 0;
    ball.wz = 0;
    const pocketEvent: PocketEvent = { ballId: ball.id, pocketId: pocket.id };
    events.pockets.push(pocketEvent);
  }
}

function resolveCandidate(state: TableState, candidate: Candidate, events: StepEvents): void {
  if (candidate.kind === "ball") {
    const a = ballById(state, candidate.a);
    const b = ballById(state, candidate.b);
    const impact = resolveBallBall(a, b);
    if (impact && impact.impactSpeed > 0) {
      const event: CollisionEvent = {
        kind: "ball",
        impactSpeed: impact.impactSpeed,
        ballIds: [a.id, b.id],
      };
      events.collisions.push(event);
    }
    return;
  }

  const ball = ballById(state, candidate.a);

  if (candidate.kind === "cushion" && candidate.segment) {
    const nx = candidate.segment.axis === "x" ? -candidate.segment.sign : 0;
    const ny = candidate.segment.axis === "y" ? -candidate.segment.sign : 0;
    const impact = resolveCushion(ball, nx, ny);
    // Seat the ball on the rail so the next check does not see it already past the line.
    if (candidate.segment.axis === "x") {
      ball.x = candidate.segment.sign * CENTER_MAX_X;
    } else {
      ball.y = candidate.segment.sign * CENTER_MAX_Y;
    }
    if (impact) {
      events.collisions.push({
        kind: "cushion",
        impactSpeed: impact.impactSpeed,
        ballIds: [ball.id],
      });
    }
    return;
  }

  if (candidate.kind === "jaw" && candidate.jawIndex !== undefined) {
    const jaw = JAWS[candidate.jawIndex];
    if (!jaw) return;
    const impact = resolveJaw(ball, jaw);
    if (impact) {
      events.collisions.push({
        kind: "jaw",
        impactSpeed: impact.impactSpeed,
        ballIds: [ball.id],
      });
    }
    return;
  }

  if (candidate.kind === "backstop" && candidate.axis && candidate.sign) {
    const nx = candidate.axis === "x" ? -candidate.sign : 0;
    const ny = candidate.axis === "y" ? -candidate.sign : 0;
    const impact = resolveCushion(ball, nx, ny, 0.4, 0.1);
    if (candidate.axis === "x") ball.x = candidate.sign * BACKSTOP_X;
    else ball.y = candidate.sign * BACKSTOP_Y;
    if (impact) {
      events.collisions.push({
        kind: "cushion",
        impactSpeed: impact.impactSpeed,
        ballIds: [ball.id],
      });
    }
  }
}

/**
 * Advance the table by `dt` seconds.
 *
 * Motion is integrated in one go only up to the next collision. Continuous
 * collision checks use the velocities at the start of that slice. The slice
 * is never longer than PHYSICS_DT, so the straight-line approximation stays
 * close to the curved sliding path, and a fast break cannot skip through a
 * ball or a rail.
 */
export function stepWorld(state: TableState, dt: number, events: StepEvents = emptyEvents()): StepEvents {
  let remaining = dt;
  let guard = 0;

  while (remaining > 1e-8 && guard < 48) {
    guard += 1;
    const hit = findEarliest(state, remaining);
    const slice = hit ? Math.min(remaining, Math.max(0, hit.time)) : remaining;

    if (slice > 0) {
      for (const ball of state.balls) integrateBall(ball, slice);
      state.time += slice;
      remaining -= slice;
    } else if (!hit) {
      break;
    }

    capturePockets(state, events);

    if (hit && hit.time <= slice + 1e-7) {
      // Re-check that both balls are still on the table after pocket capture.
      const stillThere =
        hit.kind !== "ball" ||
        (!ballById(state, hit.a).pocketed && !ballById(state, hit.b).pocketed);
      if (stillThere && (hit.kind === "ball" || !ballById(state, hit.a).pocketed)) {
        resolveCandidate(state, hit, events);
      }
      // If the hit was at time 0, consume a tiny amount of the loop budget
      // by nudging remaining only through the guard. A zero-time hit does
      // not advance the clock, so the guard is what stops a stuck pair.
      if (slice === 0) {
        remaining -= 0;
      }
    }

    if (!hit) break;
    if (slice === 0 && guard > 8) {
      // Last resort: separate anything still overlapping, without adding speed.
      separateOverlaps(state);
      break;
    }
  }

  capturePockets(state, events);
  return events;
}

function separateOverlaps(state: TableState): void {
  const balls = activeBalls(state);
  for (let i = 0; i < balls.length; i++) {
    const a = balls[i];
    if (!a) continue;
    for (let j = i + 1; j < balls.length; j++) {
      const b = balls[j];
      if (!b) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      const min = BALL_RADIUS * 2;
      if (dist > 0 && dist < min) {
        const push = (min - dist) * 0.5 + 1e-6;
        const nx = dx / dist;
        const ny = dy / dist;
        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;
      }
    }
  }
}

export function stepFixed(state: TableState): StepEvents {
  return stepWorld(state, PHYSICS_DT);
}

export function simulateUntilRest(
  state: TableState,
  maxSeconds = 20,
  onStep?: (state: TableState, events: StepEvents) => void,
): StepEvents {
  const all = emptyEvents();
  const steps = Math.ceil(maxSeconds / PHYSICS_DT);
  for (let i = 0; i < steps; i++) {
    if (!anyBallMoving(state.balls)) break;
    const events = stepFixed(state);
    all.collisions.push(...events.collisions);
    all.pockets.push(...events.pockets);
    onStep?.(state, events);
  }
  return all;
}

export function tableAtRest(state: TableState): boolean {
  return !anyBallMoving(state.balls);
}

/** Run a copy of the table forward and record where each ball went. */
export function predictPaths(
  state: TableState,
  maxSeconds = 8,
): { id: number; points: { x: number; y: number }[] }[] {
  const copy = cloneState(state);
  const paths = copy.balls
    .filter((ball) => !ball.pocketed)
    .map((ball) => ({ id: ball.id, points: [{ x: ball.x, y: ball.y }] }));

  const steps = Math.ceil(maxSeconds / PHYSICS_DT);
  const sampleEvery = 4;
  for (let i = 0; i < steps; i++) {
    if (!anyBallMoving(copy.balls)) break;
    stepFixed(copy);
    if (i % sampleEvery !== 0) continue;
    for (const path of paths) {
      const ball = copy.balls.find((item) => item.id === path.id);
      if (!ball || ball.pocketed) continue;
      const last = path.points[path.points.length - 1];
      if (!last || Math.hypot(ball.x - last.x, ball.y - last.y) > 0.004) {
        path.points.push({ x: ball.x, y: ball.y });
      }
    }
  }
  return paths;
}

export function emptyTrace(): ShotTrace {
  return {
    firstContactId: null,
    railAfterContact: false,
    pocketed: [],
    cueScratched: false,
  };
}

/** Fold one physics step into the rule trace for the shot in progress. */
export function absorbEvents(trace: ShotTrace, events: StepEvents): void {
  for (const collision of events.collisions) {
    if (collision.kind === "ball" && collision.ballIds.includes(0)) {
      const other = collision.ballIds.find((id) => id !== 0);
      if (other !== undefined && trace.firstContactId === null) {
        trace.firstContactId = other;
      }
    }
    if (
      (collision.kind === "cushion" || collision.kind === "jaw") &&
      trace.firstContactId !== null
    ) {
      trace.railAfterContact = true;
    }
  }
  for (const pocket of events.pockets) {
    if (!trace.pocketed.includes(pocket.ballId)) trace.pocketed.push(pocket.ballId);
    if (pocket.ballId === 0) trace.cueScratched = true;
    // A ball falling in counts as the shot having done something, same as a rail.
    if (trace.firstContactId !== null) trace.railAfterContact = true;
  }
}
