import { applyStrike } from "../physics/strike";
import { cloneState, createRack, cueBall } from "../physics/rack";
import type { TableState } from "../physics/types";
import { absorbEvents, emptyTrace, simulateUntilRest } from "../physics/world";
import { choosePlacement, chooseShot } from "./ai";
import { createRng } from "./rng";
import {
  createMatch,
  respotBall,
  ruleShot,
  type AiLevel,
  type MatchState,
} from "./rules";

export interface RackStats {
  shots: number;
  pots: number;
  attempts: number;
  finished: boolean;
  winner: number | null;
}

function placeIfNeeded(table: TableState, match: MatchState, level: AiLevel, rng: () => number): void {
  if (match.ballInHand === "none") return;
  const spot = choosePlacement(table, match, level, rng);
  const cue = cueBall(table);
  cue.x = spot.x;
  cue.y = spot.y;
  cue.pocketed = false;
  cue.vx = 0;
  cue.vy = 0;
  cue.wx = 0;
  cue.wy = 0;
  cue.wz = 0;
}

/**
 * Play one computer-versus-computer rack with the same physics and rules
 * the live game uses. Stops if a rack exceeds the shot cap.
 */
export function playComputerRack(level: AiLevel, seed: number, shotCap = 80): RackStats {
  const rng = createRng(seed);
  const table = createRack();
  let match = createMatch({ mode: "computer", breaker: seed % 2 === 0 ? 0 : 1 });
  let pots = 0;
  let attempts = 0;

  for (let shot = 0; shot < shotCap; shot++) {
    if (match.status !== "playing") {
      return { shots: match.shots, pots, attempts, finished: true, winner: match.winner };
    }
    placeIfNeeded(table, match, level, rng);
    match = { ...match, ballInHand: "none" };
    const before = cloneState(table);
    const choice = chooseShot(table, match, level, rng);
    applyStrike(cueBall(table), choice);
    const trace = emptyTrace();
    simulateUntilRest(table, 12, (_state, events) => {
      absorbEvents(trace, events);
    });
    attempts += 1;
    pots += trace.pocketed.filter((id) => id !== 0).length;
    const ruling = ruleShot(match, before.balls, trace);
    match = ruling.match;
    for (const id of ruling.respot) respotBall(table, id);
    if (trace.cueScratched || cueBall(table).pocketed) {
      const cue = cueBall(table);
      cue.pocketed = false;
      cue.vx = 0;
      cue.vy = 0;
      cue.wx = 0;
      cue.wy = 0;
      cue.wz = 0;
    }
  }

  return {
    shots: match.shots,
    pots,
    attempts,
    finished: match.status !== "playing",
    winner: match.winner,
  };
}
