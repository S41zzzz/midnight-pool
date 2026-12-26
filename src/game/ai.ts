import { BALL_RADIUS, MAX_CUE_SPEED, MAX_TIP_OFFSET } from "../physics/constants";
import { applyStrike, normalizeShot } from "../physics/strike";
import { cloneState, cueBall } from "../physics/rack";
import {
  CENTER_MAX_X,
  CENTER_MAX_Y,
  HEAD_STRING_X,
  pockets,
} from "../physics/table";
import type { Ball, Shot, TableState } from "../physics/types";
import { absorbEvents, emptyTrace, simulateUntilRest } from "../physics/world";
import { canPlaceCue, legalTargets, type AiLevel, type MatchState } from "./rules";
import { rngRange, rngSpread } from "./rng";

export interface PlannedShot {
  shot: Shot;
  kind: "break" | "pot" | "safety" | "escape";
  targetId: number | null;
  pocketId: string | null;
}

interface Candidate {
  shot: Shot;
  score: number;
  targetId: number;
  pocketId: string;
  cut: number;
  distance: number;
}

const LEVEL = {
  easy: { aim: 0.052, speed: 0.18, spin: 0.13, search: 2 },
  medium: { aim: 0.006, speed: 0.03, spin: 0.02, search: 7 },
  hard: { aim: 0.0007, speed: 0.01, spin: 0.002, search: 8 },
} as const;

function living(table: TableState): Ball[] {
  return table.balls.filter((ball) => !ball.pocketed);
}

function ballById(table: TableState, id: number): Ball | undefined {
  return table.balls.find((ball) => ball.id === id);
}

function segmentClear(
  table: TableState,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  ignore: ReadonlySet<number>,
): boolean {
  const dx = bx - ax;
  const dy = by - ay;
  const lengthSq = dx * dx + dy * dy;
  if (lengthSq < 1e-8) return true;
  for (const ball of living(table)) {
    if (ignore.has(ball.id)) continue;
    let t = ((ball.x - ax) * dx + (ball.y - ay) * dy) / lengthSq;
    t = Math.max(0, Math.min(1, t));
    const x = ax + dx * t;
    const y = ay + dy * t;
    if (Math.hypot(ball.x - x, ball.y - y) < BALL_RADIUS * 2 + 0.001) return false;
  }
  return true;
}

function cutAngle(
  cue: Ball,
  ghostX: number,
  ghostY: number,
  object: Ball,
  pocketX: number,
  pocketY: number,
): number {
  const ax = ghostX - cue.x;
  const ay = ghostY - cue.y;
  const bx = pocketX - object.x;
  const by = pocketY - object.y;
  const al = Math.hypot(ax, ay);
  const bl = Math.hypot(bx, by);
  if (al < 1e-6 || bl < 1e-6) return Math.PI;
  const dot = (ax * bx + ay * by) / (al * bl);
  return Math.acos(Math.max(-1, Math.min(1, dot)));
}

function pocketMouthScore(object: Ball, pocketX: number, pocketY: number): number {
  const dx = Math.abs(pocketX) - Math.abs(object.x);
  const dy = Math.abs(pocketY) - Math.abs(object.y);
  // Side pockets want a squarer approach. Corners are kinder to a shallow angle.
  const side = Math.abs(pocketX) < 0.2;
  const alongRail = side ? Math.abs(object.x) : Math.min(Math.abs(object.x), Math.abs(object.y));
  const approach = Math.hypot(pocketX - object.x, pocketY - object.y);
  let score = 1;
  if (side && alongRail > 0.42) score -= 0.25;
  if (approach < 0.12) score += 0.08;
  if (dx < 0 && dy < 0) score -= 0.05;
  return score;
}

function enumeratePots(table: TableState, match: MatchState): Candidate[] {
  const cue = cueBall(table);
  const targets = legalTargets(match, table.balls);
  const found: Candidate[] = [];
  for (const id of targets) {
    const object = ballById(table, id);
    if (!object || object.pocketed) continue;
    for (const pocket of pockets()) {
      const toPocketX = pocket.x - object.x;
      const toPocketY = pocket.y - object.y;
      const toPocketLen = Math.hypot(toPocketX, toPocketY);
      if (toPocketLen < BALL_RADIUS) continue;
      const dirX = toPocketX / toPocketLen;
      const dirY = toPocketY / toPocketLen;
      const ghostX = object.x - dirX * BALL_RADIUS * 2;
      const ghostY = object.y - dirY * BALL_RADIUS * 2;
      if (Math.abs(ghostX) > CENTER_MAX_X + 0.01 || Math.abs(ghostY) > CENTER_MAX_Y + 0.01) continue;
      const cut = cutAngle(cue, ghostX, ghostY, object, pocket.x, pocket.y);
      if (cut > 1.15) continue;
      const cueClear = segmentClear(table, cue.x, cue.y, ghostX, ghostY, new Set([0, object.id]));
      const objectClear = segmentClear(
        table,
        object.x,
        object.y,
        pocket.x,
        pocket.y,
        new Set([object.id]),
      );
      if (!cueClear || !objectClear) continue;
      const cueDist = Math.hypot(ghostX - cue.x, ghostY - cue.y);
      const objectDist = toPocketLen;
      const mouth = pocketMouthScore(object, pocket.x, pocket.y);
      const score =
        120 * mouth -
        cut * 48 -
        cueDist * 10 -
        objectDist * 8 -
        (cut > 0.7 ? 12 : 0);
      const speed = Math.min(
        MAX_CUE_SPEED * 0.92,
        1.7 + cueDist * 1.15 + objectDist * 1.35 + cut * 0.8,
      );
      const angle = Math.atan2(ghostY - cue.y, ghostX - cue.x);
      // Follow on a straight shot that still has to travel; a touch of draw
      // when the cue ball would otherwise follow the object into trouble.
      const tipY = cut < 0.25 && cueDist > 0.45 ? 0.18 : cut > 0.55 ? -0.08 : 0.06;
      found.push({
        shot: { angle, speed, tipX: 0, tipY },
        score,
        targetId: object.id,
        pocketId: pocket.id,
        cut,
        distance: cueDist + objectDist,
      });
    }
  }
  found.sort((a, b) => b.score - a.score);
  return found;
}

function simulateShot(table: TableState, shot: Shot): {
  pocketed: number[];
  firstContactId: number | null;
  cueScratched: boolean;
  railAfterContact: boolean;
  cueX: number;
  cueY: number;
  contactTravel: number;
} {
  const copy = cloneState(table);
  applyStrike(cueBall(copy), shot);
  const trace = emptyTrace();
  simulateUntilRest(copy, 8, (_state, events) => {
    absorbEvents(trace, events);
  });
  const cue = cueBall(copy);
  const contacted = trace.firstContactId === null ? undefined : ballById(table, trace.firstContactId);
  const landed = trace.firstContactId === null ? undefined : ballById(copy, trace.firstContactId);
  const contactTravel =
    !contacted || !landed
      ? 0
      : landed.pocketed
        ? Number.POSITIVE_INFINITY
        : Math.hypot(landed.x - contacted.x, landed.y - contacted.y);
  return {
    pocketed: trace.pocketed,
    firstContactId: trace.firstContactId,
    cueScratched: trace.cueScratched,
    railAfterContact: trace.railAfterContact,
    cueX: cue.x,
    cueY: cue.y,
    contactTravel,
  };
}

/** A ball frozen on a rail can take a straight hit and stay put. */
const SAFETY_TRAVEL = 0.02;
const SAFETY_CUTS = [0, 0.014, -0.014, 0.028, -0.028];

function positionScore(table: TableState, match: MatchState, cueX: number, cueY: number): number {
  const next = cloneState(table);
  const cue = cueBall(next);
  cue.x = cueX;
  cue.y = cueY;
  cue.pocketed = false;
  const pots = enumeratePots(next, match);
  const best = pots[0];
  if (!best) return 0;
  return Math.max(0, best.score) * 0.15;
}

function eightIsSafe(table: TableState, match: MatchState, pocketed: number[]): boolean {
  if (!pocketed.includes(8) || match.breakShot) return true;
  const group = match.players[match.current].group;
  if (group === "open") return false;
  return table.balls.every(
    (ball) => ball.pocketed || ball.id === 0 || ball.id === 8 || groupOfSafe(ball.id) !== group,
  );
}

function scoreResult(
  table: TableState,
  match: MatchState,
  candidate: Candidate,
  result: ReturnType<typeof simulateShot>,
): number {
  const pottedTarget = result.pocketed.includes(candidate.targetId);
  const legalHit = result.firstContactId === candidate.targetId;
  let score = candidate.score;
  if (pottedTarget && !result.cueScratched && legalHit && eightIsSafe(table, match, result.pocketed)) {
    score += 140;
  } else if (legalHit && !result.cueScratched) {
    score -= 10;
  } else {
    score -= 50;
  }
  if (result.cueScratched) score -= 120;
  if (!eightIsSafe(table, match, result.pocketed)) score -= 160;
  if (!result.cueScratched) score += positionScore(table, match, result.cueX, result.cueY);
  return score;
}

function* refineWithPhysics(
  table: TableState,
  match: MatchState,
  candidates: Candidate[],
  limit: number,
): Generator<Candidate | null, Candidate | null> {
  let best: Candidate | null = null;
  let bestScore = -Infinity;
  const shortlist = candidates.slice(0, Math.min(limit, 3));
  for (const candidate of shortlist) {
    const base = simulateShot(table, candidate.shot);
    const baseScore = scoreResult(table, match, candidate, base);
    if (baseScore > bestScore) {
      bestScore = baseScore;
      best = { ...candidate, shot: candidate.shot, score: baseScore };
    }
    yield best;
    const trials: Shot[] = [candidate.shot];
    const potted = (result: ReturnType<typeof simulateShot>) =>
      result.pocketed.includes(candidate.targetId) &&
      !result.cueScratched &&
      result.firstContactId === candidate.targetId &&
      eightIsSafe(table, match, result.pocketed);
    // The ghost-ball line is only a start. Search a small window of aim and
    // pace with the same physics the player uses, and stop at the first pot.
    if (!potted(base)) {
      // Pocket windows are only a few thousandths of a radian wide, so the
      // search walks outward in small steps and tries a softer and a firmer pace.
      for (let step = 1; step <= 12; step++) {
        for (const sign of [-1, 1]) {
          const angle = candidate.shot.angle + sign * step * 0.0035;
          trials.push({ ...candidate.shot, angle });
          trials.push({
            ...candidate.shot,
            angle,
            speed: Math.max(1.4, candidate.shot.speed - 0.7),
          });
        }
      }
    }
    for (const shot of trials) {
      const result = shot === candidate.shot ? base : simulateShot(table, shot);
      const score = scoreResult(table, match, candidate, result);
      if (score > bestScore) {
        bestScore = score;
        best = { ...candidate, shot, score };
      }
      if (shot !== candidate.shot) yield best;
      if (potted(result)) break;
    }
    if (best && best.score > 150) break;
  }
  return best;
}

function groupOfSafe(id: number): string {
  if (id >= 1 && id <= 7) return "solids";
  if (id >= 9) return "stripes";
  return "eight";
}

function plannedFromCandidate(candidate: Candidate): PlannedShot {
  return {
    shot: candidate.shot,
    kind: "pot",
    targetId: candidate.targetId,
    pocketId: candidate.pocketId,
  };
}

function* safetyShot(
  table: TableState,
  match: MatchState,
  level: AiLevel,
): Generator<PlannedShot, PlannedShot> {
  const cue = cueBall(table);
  const targets = legalTargets(match, table.balls)
    .map((id) => ballById(table, id))
    .filter((ball): ball is Ball => Boolean(ball));
  targets.sort(
    (a, b) => Math.hypot(a.x - cue.x, a.y - cue.y) - Math.hypot(b.x - cue.x, b.y - cue.y),
  );
  targets.splice(4);
  const legal = new Set(legalTargets(match, table.balls));
  // Easy already misses by a wide margin. A planned cut plus that error
  // often hits nothing, so only the steadier levels cut a frozen ball free.
  const cuts = level === "easy" ? [0] : SAFETY_CUTS;
  let best: PlannedShot | null = null;
  for (const object of targets) {
    const angle = Math.atan2(object.y - cue.y, object.x - cue.x);
    for (const speed of [1.8, 2.4, 3.1]) {
      for (const cut of cuts) {
        const shot: Shot = { angle: angle + cut, speed, tipX: 0, tipY: -0.05 };
        const result = simulateShot(table, shot);
        const attempt: PlannedShot = { shot, kind: "escape", targetId: object.id, pocketId: null };
        const moved = level === "easy" || result.contactTravel >= SAFETY_TRAVEL;
        if (
          result.firstContactId !== null &&
          legal.has(result.firstContactId) &&
          !result.cueScratched &&
          moved &&
          (result.railAfterContact || result.pocketed.some((id) => id !== 0))
        ) {
          const chosen: PlannedShot = { shot, kind: "safety", targetId: object.id, pocketId: null };
          yield chosen;
          return chosen;
        }
        if (
          !best &&
          result.firstContactId !== null &&
          legal.has(result.firstContactId) &&
          !result.cueScratched &&
          moved
        ) {
          best = attempt;
        }
        yield best ?? attempt;
      }
    }
  }
  for (const object of targets) {
    const angle = Math.atan2(object.y - cue.y, object.x - cue.x);
    for (const cut of cuts) {
      const shot: Shot = {
        angle: angle + cut,
        speed: 2.8,
        tipX: 0,
        tipY: 0,
      };
      const result = simulateShot(table, shot);
      const attempt: PlannedShot = { shot, kind: "escape", targetId: object.id, pocketId: null };
      if (
        result.firstContactId !== null &&
        legal.has(result.firstContactId) &&
        !result.cueScratched &&
        (level === "easy" || result.contactTravel >= SAFETY_TRAVEL)
      ) {
        yield attempt;
        return attempt;
      }
      yield best ?? attempt;
    }
  }
  const fallback = targets[0] ?? living(table).find((ball) => ball.id !== 0);
  return {
    shot: {
      angle: fallback ? Math.atan2(fallback.y - cue.y, fallback.x - cue.x) : 0,
      speed: 2.2,
      tipX: 0,
      tipY: 0,
    },
    kind: "escape",
    targetId: fallback?.id ?? null,
    pocketId: null,
  };
}

function breakShot(table: TableState, rng: () => number): PlannedShot {
  const cue = cueBall(table);
  const apex = ballById(table, 1);
  const targetX = apex?.x ?? 0.6;
  const targetY = apex?.y ?? 0;
  const angle = Math.atan2(targetY - cue.y, targetX - cue.x) + rngSpread(rng, 0.004, 0.012);
  return {
    shot: {
      angle,
      speed: 7.4 + rng() * 0.7,
      tipX: rngSpread(rng, 0.04, 0.08),
      tipY: 0.12,
    },
    kind: "break",
    targetId: 1,
    pocketId: null,
  };
}

function applyError(shot: Shot, level: AiLevel, difficulty: number, rng: () => number): Shot {
  const skill = LEVEL[level];
  const scale = 0.55 + difficulty * 0.7;
  const angle = shot.angle + rngSpread(rng, skill.aim * scale, skill.aim * scale * 2.4);
  const speed = Math.max(
    0.8,
    Math.min(MAX_CUE_SPEED, shot.speed * (1 + rngSpread(rng, skill.speed * scale, skill.speed * 2))),
  );
  return normalizeShot({
    angle,
    speed,
    tipX: shot.tipX + rngSpread(rng, skill.spin, skill.spin * 2),
    tipY: shot.tipY + rngSpread(rng, skill.spin, skill.spin * 2),
  });
}

/**
 * Choose a shot, yielding the best shot found so far after each physics trial
 * so the table can keep drawing. Reads the table and never writes ball state.
 */
export function* planShotSteps(
  table: TableState,
  match: MatchState,
  level: AiLevel,
  rng: () => number,
): Generator<PlannedShot | null, PlannedShot> {
  if (match.breakShot) return breakShot(table, rng);

  const candidates = enumeratePots(table, match);
  let bestSoFar: PlannedShot | null = candidates[0] ? plannedFromCandidate(candidates[0]) : null;
  if (bestSoFar) yield bestSoFar;

  const search = refineWithPhysics(table, match, candidates, LEVEL[level].search);
  let refinedStep = search.next();
  while (!refinedStep.done) {
    if (refinedStep.value) bestSoFar = plannedFromCandidate(refinedStep.value);
    yield bestSoFar;
    refinedStep = search.next();
  }
  const refined = refinedStep.value;
  if (refined) {
    bestSoFar = plannedFromCandidate(refined);
    const check = simulateShot(table, refined.shot);
    yield bestSoFar;
    const pots =
      check.pocketed.includes(refined.targetId) &&
      !check.cueScratched &&
      check.firstContactId === refined.targetId &&
      eightIsSafe(table, match, check.pocketed);
    if (pots) {
      const difficulty = Math.min(1.6, refined.cut / 0.9 + refined.distance / 2.4);
      return {
        shot: applyError(refined.shot, level, difficulty, rng),
        kind: "pot",
        targetId: refined.targetId,
        pocketId: refined.pocketId,
      };
    }
  }
  const safety = safetyShot(table, match, level);
  let safetyStep = safety.next();
  while (!safetyStep.done) {
    bestSoFar = safetyStep.value;
    yield bestSoFar;
    safetyStep = safety.next();
  }
  const chosen = safetyStep.value;
  const difficulty = chosen.kind === "safety" ? 0.7 : 1.1;
  return {
    ...chosen,
    shot: applyError(chosen.shot, level, difficulty, rng),
  };
}

/** Shot to take when planning is cut off: the best one found, otherwise a fallback. */
export function shotWhenTimeRunsOut(
  finished: PlannedShot | null | undefined,
  bestSoFar: PlannedShot | null,
  fallback: PlannedShot,
): PlannedShot {
  return finished ?? bestSoFar ?? fallback;
}

/** A legal contact shot used when planning runs out of time. */
export function fallbackShot(table: TableState, match: MatchState, level: AiLevel = "hard"): PlannedShot {
  const cue = cueBall(table);
  const targets = legalTargets(match, table.balls)
    .map((id) => ballById(table, id))
    .filter((ball): ball is Ball => Boolean(ball && !ball.pocketed));
  targets.sort((a, b) => Math.hypot(a.x - cue.x, a.y - cue.y) - Math.hypot(b.x - cue.x, b.y - cue.y));
  const object = targets[0] ?? living(table).find((ball) => ball.id !== 0);
  const angle = object ? Math.atan2(object.y - cue.y, object.x - cue.x) : 0;
  let shot: Shot = { angle, speed: 2.4, tipX: 0, tipY: 0 };
  if (object) {
    const cuts = level === "easy" ? [0] : SAFETY_CUTS;
    for (const cut of cuts) {
      const candidate: Shot = { angle: angle + cut, speed: 2.4, tipX: 0, tipY: 0 };
      const result = simulateShot(table, candidate);
      if (
        result.firstContactId !== null &&
        legalTargets(match, table.balls).includes(result.firstContactId) &&
        !result.cueScratched &&
        (level === "easy" || result.contactTravel >= SAFETY_TRAVEL)
      ) {
        shot = candidate;
        break;
      }
    }
  }
  return {
    shot,
    kind: "escape",
    targetId: object?.id ?? null,
    pocketId: null,
  };
}

/** Choose a shot. Reads the table and never writes ball state. */
export function planShot(
  table: TableState,
  match: MatchState,
  level: AiLevel,
  rng: () => number,
): PlannedShot {
  const steps = planShotSteps(table, match, level, rng);
  let next = steps.next();
  while (!next.done) next = steps.next();
  return next.value;
}

export function chooseShot(
  table: TableState,
  match: MatchState,
  level: AiLevel,
  rng: () => number,
): Shot {
  return planShot(table, match, level, rng).shot;
}

/** Pick a cue-ball spot. Does not move any ball. */
export function choosePlacement(
  table: TableState,
  match: MatchState,
  level: AiLevel,
  rng: () => number,
): { x: number; y: number } {
  const kitchen = match.ballInHand === "kitchen";
  const samples: { x: number; y: number; score: number }[] = [];
  const x0 = kitchen ? -CENTER_MAX_X + 0.04 : -CENTER_MAX_X + 0.05;
  const x1 = kitchen ? HEAD_STRING_X - 0.02 : CENTER_MAX_X - 0.05;
  const stepsX = kitchen ? 4 : 7;
  const stepsY = 5;
  for (let ix = 0; ix < stepsX; ix++) {
    for (let iy = 0; iy < stepsY; iy++) {
      const x = x0 + ((x1 - x0) * ix) / Math.max(1, stepsX - 1);
      const y = -CENTER_MAX_Y + 0.06 + ((CENTER_MAX_Y * 2 - 0.12) * iy) / Math.max(1, stepsY - 1);
      if (!canPlaceCue(table, x, y, kitchen, HEAD_STRING_X, CENTER_MAX_X, CENTER_MAX_Y)) continue;
      const copy = cloneState(table);
      const cue = cueBall(copy);
      cue.pocketed = false;
      cue.x = x;
      cue.y = y;
      const best = enumeratePots(copy, match)[0];
      const score = (best?.score ?? 0) + rng() * (level === "easy" ? 8 : 2);
      samples.push({ x, y, score });
    }
  }
  samples.sort((a, b) => b.score - a.score);
  const pick = samples[0];
  if (pick) return { x: pick.x, y: pick.y };

  // Last resort: walk the allowed area until a legal point appears.
  for (let i = 0; i < 80; i++) {
    const x = rngRange(rng, x0, x1);
    const y = rngRange(rng, -CENTER_MAX_Y + 0.04, CENTER_MAX_Y - 0.04);
    if (canPlaceCue(table, x, y, kitchen, HEAD_STRING_X, CENTER_MAX_X, CENTER_MAX_Y)) {
      return { x, y };
    }
  }
  return { x: kitchen ? HEAD_STRING_X - 0.12 : 0, y: 0 };
}

/** Advance a cloned table with one shot. The input table is left unchanged. */
export function playShotCopy(table: TableState, shot: Shot): TableState {
  const copy = cloneState(table);
  applyStrike(cueBall(copy), shot);
  simulateUntilRest(copy, 12);
  return copy;
}

export function shotIsLegalToTake(shot: Shot): boolean {
  return (
    Number.isFinite(shot.angle) &&
    Number.isFinite(shot.speed) &&
    shot.speed > 0 &&
    shot.speed <= MAX_CUE_SPEED + 1e-6 &&
    Math.hypot(shot.tipX, shot.tipY) <= MAX_TIP_OFFSET + 1e-6
  );
}
