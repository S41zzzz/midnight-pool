import { BALL_RADIUS } from "../physics/constants";
import { FOOT_SPOT_X } from "../physics/table";
import type { Ball, ShotTrace, TableState } from "../physics/types";

export type Group = "open" | "solids" | "stripes";

export type BallInHand = "none" | "kitchen" | "table";

export interface MatchState {
  group: Group;
  /** True until the opening break has been taken. */
  breakShot: boolean;
  ballInHand: BallInHand;
  shots: number;
  fouls: number;
  status: "playing" | "won" | "lost";
  message: string;
}

export interface ShotRuling {
  match: MatchState;
  /** Ball ids the rules put back on the cloth, such as the 8 after a break. */
  respot: number[];
}

export function createMatch(): MatchState {
  return {
    group: "open",
    breakShot: true,
    ballInHand: "none",
    shots: 0,
    fouls: 0,
    status: "playing",
    message: "Break from the head string. Drag to aim, then shoot.",
  };
}

export function groupOf(ballId: number): Group | "eight" | "cue" {
  if (ballId === 0) return "cue";
  if (ballId === 8) return "eight";
  if (ballId >= 1 && ballId <= 7) return "solids";
  return "stripes";
}

export function ballsLeft(balls: readonly Ball[], group: Group): number {
  if (group === "open") {
    return balls.filter((ball) => ball.id !== 0 && ball.id !== 8 && !ball.pocketed).length;
  }
  return balls.filter((ball) => groupOf(ball.id) === group && !ball.pocketed).length;
}

function objectPocketed(trace: ShotTrace): number[] {
  return trace.pocketed.filter((id) => id !== 0);
}

function firstPocketedGroup(trace: ShotTrace): Group | null {
  for (const id of trace.pocketed) {
    const group = groupOf(id);
    if (group === "solids" || group === "stripes") return group;
  }
  return null;
}

function legalFirstContact(match: MatchState, balls: readonly Ball[], firstId: number | null): boolean {
  if (firstId === null) return false;
  const group = groupOf(firstId);
  if (match.breakShot) return true;
  if (match.group === "open") return group !== "eight";
  if (ballsLeft(balls, match.group) === 0) return group === "eight";
  return group === match.group;
}

function foul(match: MatchState, message: string, kitchen: boolean): MatchState {
  return {
    ...match,
    fouls: match.fouls + 1,
    ballInHand: kitchen ? "kitchen" : "table",
    breakShot: false,
    message,
  };
}

/**
 * Apply the result of one completed shot.
 *
 * Solo 8-ball, as this table plays it:
 * - The break leaves the table open, even if balls drop.
 * - The 8 pocketed on the break is spotted, not a loss.
 * - The first solid or stripe legally pocketed after the break claims that group.
 *   If both groups drop on that shot, the first one into a pocket claims it.
 * - A legal pot of your own ball lets you shoot again. Otherwise the turn ends,
 *   but you stay at the table: there is no opponent.
 * - Fouls: scratch, miss, hitting the wrong ball first, or sending nothing to a
 *   rail and pocketing nothing after contact. A foul gives ball in hand.
 * - You win by pocketing the 8 after your group is gone, without a foul.
 * - You lose by pocketing the 8 early, or pocketing it on a foul.
 */
export function ruleShot(match: MatchState, balls: readonly Ball[], trace: ShotTrace): ShotRuling {
  if (match.status !== "playing") return { match, respot: [] };

  const nextBase: MatchState = {
    ...match,
    shots: match.shots + 1,
    ballInHand: "none",
  };

  const eightDown = trace.pocketed.includes(8);
  const contacted = legalFirstContact(match, balls, trace.firstContactId);
  const railOrPot = trace.railAfterContact || objectPocketed(trace).length > 0 || eightDown;
  const scratched = trace.cueScratched;

  if (match.breakShot) {
    const respot = eightDown ? [8] : [];
    if (scratched || trace.firstContactId === null) {
      return {
        match: foul(
          nextBase,
          scratched
            ? "Scratch on the break. Place the cue ball behind the head string."
            : "The break missed the rack. Place the cue ball behind the head string.",
          true,
        ),
        respot,
      };
    }
    const potted = objectPocketed(trace).filter((id) => id !== 8);
    return {
      match: {
        ...nextBase,
        breakShot: false,
        group: "open",
        message:
          potted.length > 0
            ? "Ball down on the break. The table is still open — shoot again."
            : "Table is open. Pocket a solid or a stripe to choose your group.",
      },
      respot,
    };
  }

  if (eightDown) {
    const groupCleared = match.group !== "open" && ballsLeft(balls, match.group) === 0;
    const legalEight = groupCleared && contacted && !scratched && railOrPot;
    if (legalEight) {
      return {
        match: {
          ...nextBase,
          status: "won",
          message: "The 8 is down. You cleared the table.",
        },
        respot: [],
      };
    }
    return {
      match: {
        ...nextBase,
        status: "lost",
        message: scratched
          ? "The 8 dropped and the cue ball scratched. That loses the rack."
          : "The 8 went down before the rack was yours to finish. That loses the rack.",
      },
      respot: [],
    };
  }

  if (scratched) {
    return {
      match: foul(nextBase, "Scratch. Ball in hand: place the cue ball anywhere on the cloth.", false),
      respot: [],
    };
  }
  if (!contacted) {
    const why =
      trace.firstContactId === null
        ? "No ball hit. Ball in hand."
        : "Wrong ball first. Ball in hand.";
    return { match: foul(nextBase, why, false), respot: [] };
  }
  if (!railOrPot) {
    return {
      match: foul(nextBase, "No rail and no pocket after contact. Ball in hand.", false),
      respot: [],
    };
  }

  let group = match.group;
  let claimed = false;
  if (group === "open") {
    const claimedGroup = firstPocketedGroup(trace);
    if (claimedGroup) {
      group = claimedGroup;
      claimed = true;
    }
  }

  const ownPotted = objectPocketed(trace).some((id) => {
    const kind = groupOf(id);
    if (group === "open") return kind === "solids" || kind === "stripes";
    return kind === group;
  });

  const remaining = ballsLeft(
    balls.map((ball) => ball),
    group,
  );

  let message: string;
  if (claimed && ownPotted) {
    message = `${group === "solids" ? "Solids" : "Stripes"} are yours. Shoot again.`;
  } else if (ownPotted && remaining === 0) {
    message = "Your group is clear. The 8 is next.";
  } else if (ownPotted) {
    message = "Good pot. Shoot again.";
  } else if (group === "open") {
    message = "Table is open. Pocket a solid or a stripe to choose your group.";
  } else {
    message = "No ball of yours dropped. Shoot again.";
  }

  return {
    match: {
      ...nextBase,
      group,
      message,
    },
    respot: [],
  };
}

/** Put a ball back on the foot spot, or the nearest free point toward the foot rail. */
export function respotBall(state: TableState, ballId: number): void {
  const ball = state.balls.find((item) => item.id === ballId);
  if (!ball) return;
  ball.pocketed = false;
  ball.vx = 0;
  ball.vy = 0;
  ball.wx = 0;
  ball.wy = 0;
  ball.wz = 0;

  const spots: { x: number; y: number }[] = [];
  for (let step = 0; step < 40; step++) {
    spots.push({ x: FOOT_SPOT_X + step * BALL_RADIUS * 0.55, y: 0 });
  }
  for (const spot of spots) {
    const blocked = state.balls.some((other) => {
      if (other.id === ballId || other.pocketed) return false;
      return Math.hypot(other.x - spot.x, other.y - spot.y) < BALL_RADIUS * 2 + 0.0005;
    });
    if (!blocked) {
      ball.x = spot.x;
      ball.y = spot.y;
      return;
    }
  }
  ball.x = FOOT_SPOT_X;
  ball.y = BALL_RADIUS * 3;
}

export function canPlaceCue(
  state: TableState,
  x: number,
  y: number,
  kitchenOnly: boolean,
  kitchenLimitX: number,
  maxX: number,
  maxY: number,
): boolean {
  if (Math.abs(x) > maxX || Math.abs(y) > maxY) return false;
  if (kitchenOnly && x > kitchenLimitX) return false;
  return state.balls.every((ball) => {
    if (ball.id === 0 || ball.pocketed) return true;
    return Math.hypot(ball.x - x, ball.y - y) >= BALL_RADIUS * 2 + 0.0008;
  });
}
