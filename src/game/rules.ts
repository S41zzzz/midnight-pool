import { BALL_RADIUS } from "../physics/constants";
import { FOOT_SPOT_X } from "../physics/table";
import type { Ball, ShotTrace, TableState } from "../physics/types";

export type Group = "open" | "solids" | "stripes";

export type BallInHand = "none" | "kitchen" | "table";

export type PlayerId = 0 | 1;

export type MatchMode = "solo" | "computer";

export type AiLevel = "easy" | "medium" | "hard";

export interface PlayerState {
  name: string;
  group: Group;
}

export interface MatchState {
  mode: MatchMode;
  players: [PlayerState, PlayerState];
  /** Whose turn it is. Solo practice always stays on player 0. */
  current: PlayerId;
  /** Who breaks this rack. Rematches alternate this. */
  breaker: PlayerId;
  /** True until the opening break has been taken. */
  breakShot: boolean;
  ballInHand: BallInHand;
  shots: number;
  fouls: number;
  status: "playing" | "won" | "lost";
  /** Set when the rack is over. */
  winner: PlayerId | null;
  racksWon: [number, number];
  message: string;
  /** Plain sentence for the live region: turns, groups, fouls, results. */
  announcement: string;
}

export interface ShotRuling {
  match: MatchState;
  /** Ball ids the rules put back on the cloth, such as the 8 after a break. */
  respot: number[];
}

export interface MatchOptions {
  mode?: MatchMode;
  breaker?: PlayerId;
  racksWon?: [number, number];
}

export function createMatch(options: MatchOptions = {}): MatchState {
  const mode = options.mode ?? "computer";
  const breaker = options.breaker ?? 0;
  const racksWon = options.racksWon ?? [0, 0];
  const players: [PlayerState, PlayerState] =
    mode === "solo"
      ? [
          { name: "You", group: "open" },
          { name: "Practice", group: "open" },
        ]
      : [
          { name: "You", group: "open" },
          { name: "Computer", group: "open" },
        ];
  const breakerName = players[breaker].name;
  const message =
    breaker === 0
      ? "Break from the head string. Drag to aim, then shoot."
      : `${breakerName} breaks from the head string.`;
  return {
    mode,
    players,
    current: breaker,
    breaker,
    breakShot: true,
    ballInHand: "none",
    shots: 0,
    fouls: 0,
    status: "playing",
    winner: null,
    racksWon: [racksWon[0], racksWon[1]],
    message,
    announcement: message,
  };
}

export function groupOf(ballId: number): Group | "eight" | "cue" {
  if (ballId === 0) return "cue";
  if (ballId === 8) return "eight";
  if (ballId >= 1 && ballId <= 7) return "solids";
  return "stripes";
}

export function otherPlayer(id: PlayerId): PlayerId {
  return id === 0 ? 1 : 0;
}

export function opponentGroup(group: Group): Group {
  if (group === "solids") return "stripes";
  if (group === "stripes") return "solids";
  return "open";
}

/**
 * Balls still up before this shot.
 * `balls` may already show the shot's pockets; those ids are treated as
 * still on the cloth so legality is judged from the layout the shooter faced.
 */
export function ballsLeft(
  balls: readonly Ball[],
  group: Group,
  pocketedThisShot: readonly number[] = [],
): number {
  const dropped = new Set(pocketedThisShot);
  const stillUp = (ball: Ball) => !ball.pocketed || dropped.has(ball.id);
  if (group === "open") {
    return balls.filter((ball) => ball.id !== 0 && ball.id !== 8 && stillUp(ball)).length;
  }
  return balls.filter((ball) => groupOf(ball.id) === group && stillUp(ball)).length;
}

export function groupClearedBeforeShot(
  balls: readonly Ball[],
  group: Group,
  pocketedThisShot: readonly number[] = [],
): boolean {
  return group !== "open" && ballsLeft(balls, group, pocketedThisShot) === 0;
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

function legalFirstContact(
  group: Group,
  breakShot: boolean,
  balls: readonly Ball[],
  firstId: number | null,
  pocketedThisShot: readonly number[],
): boolean {
  if (firstId === null) return false;
  const hit = groupOf(firstId);
  if (breakShot) return true;
  if (group === "open") return hit !== "eight";
  if (ballsLeft(balls, group, pocketedThisShot) === 0) return hit === "eight";
  return hit === group;
}

function withPlayer(
  match: MatchState,
  id: PlayerId,
  patch: Partial<PlayerState>,
): [PlayerState, PlayerState] {
  const players: [PlayerState, PlayerState] = [
    { ...match.players[0] },
    { ...match.players[1] },
  ];
  players[id] = { ...players[id], ...patch };
  return players;
}

function finishRack(match: MatchState, winner: PlayerId, message: string): MatchState {
  const racksWon: [number, number] = [match.racksWon[0], match.racksWon[1]];
  racksWon[winner] += 1;
  return {
    ...match,
    status: winner === 0 ? "won" : "lost",
    winner,
    racksWon,
    ballInHand: "none",
    message,
    announcement: message,
  };
}

function foul(
  match: MatchState,
  message: string,
  kitchen: boolean,
): MatchState {
  const receiver = match.mode === "solo" ? match.current : otherPlayer(match.current);
  const receiverName = match.players[receiver].name;
  const hand =
    match.mode === "solo"
      ? message
      : `${message} ${receiverName} has ball in hand.`;
  return {
    ...match,
    current: receiver,
    fouls: match.fouls + 1,
    ballInHand: kitchen ? "kitchen" : "table",
    breakShot: false,
    message: hand,
    announcement: hand,
  };
}

function passTurn(match: MatchState, message: string): MatchState {
  if (match.mode === "solo") {
    return { ...match, message, announcement: message };
  }
  const next = otherPlayer(match.current);
  const text = `${message} ${match.players[next].name} to shoot.`;
  return {
    ...match,
    current: next,
    message: text,
    announcement: text,
  };
}

/**
 * Apply the result of one completed shot.
 *
 * `balls` is the table the shooter faced. Pocketed flags from before the
 * shot are honoured; balls that fell on this shot are listed on the trace
 * and still count as up when deciding whether the group was already clear.
 *
 * Two-player 8-ball, as this table plays it:
 * - The break leaves the table open, even if balls drop.
 * - The 8 pocketed on the break is spotted, not a loss.
 * - The first solid or stripe legally pocketed after the break gives that
 *   shooter the group, and the other player gets the other group.
 *   If both groups drop, the first one into a pocket decides.
 * - No group is assigned on a foul.
 * - A legal pot of your own ball keeps you at the table. A legal pot on the
 *   break keeps the breaker at the table. Otherwise the turn passes.
 * - Balls potted by either player count for the group they belong to and stay down.
 * - Fouls: scratch, miss, hitting the wrong ball first, or sending nothing to a
 *   rail and pocketing nothing after contact. A foul gives the other player
 *   ball in hand. On the break that ball in hand is behind the head string.
 * - Pocket the 8 legally after clearing your group to win.
 * - Pocket the 8 early, or on a foul, and the other player wins.
 * - Pockets are not called.
 *
 * Solo practice uses the same fouls and groups, but a miss leaves you at the
 * table and a foul gives you ball in hand.
 */
export function ruleShot(match: MatchState, balls: readonly Ball[], trace: ShotTrace): ShotRuling {
  if (match.status !== "playing") return { match, respot: [] };

  const shooter = match.current;
  const shooterGroup = match.players[shooter].group;
  const nextBase: MatchState = {
    ...match,
    shots: match.shots + 1,
    ballInHand: "none",
    players: [{ ...match.players[0] }, { ...match.players[1] }],
  };

  const eightDown = trace.pocketed.includes(8);
  const contacted = legalFirstContact(
    shooterGroup,
    match.breakShot,
    balls,
    trace.firstContactId,
    trace.pocketed,
  );
  const railOrPot = trace.railAfterContact || objectPocketed(trace).length > 0 || eightDown;
  const scratched = trace.cueScratched;
  const clearedBefore = groupClearedBeforeShot(balls, shooterGroup, trace.pocketed);

  if (match.breakShot) {
    const respot = eightDown ? [8] : [];
    if (scratched || trace.firstContactId === null) {
      return {
        match: foul(
          nextBase,
          scratched
            ? "Scratch on the break."
            : "The break missed the rack.",
          true,
        ),
        respot,
      };
    }
    const potted = objectPocketed(trace).filter((id) => id !== 8);
    const opened: MatchState = {
      ...nextBase,
      breakShot: false,
      players: [
        { ...nextBase.players[0], group: "open" },
        { ...nextBase.players[1], group: "open" },
      ],
    };
    if (potted.length > 0) {
      const message = "Ball down on the break. The table is still open. Shoot again.";
      return {
        match: { ...opened, message, announcement: message },
        respot,
      };
    }
    return {
      match: passTurn(opened, "Table is open. No ball dropped on the break."),
      respot,
    };
  }

  if (eightDown) {
    const legalEight = clearedBefore && contacted && !scratched && railOrPot;
    if (legalEight) {
      const message = `${match.players[shooter].name} potted the 8 and won the rack.`;
      return { match: finishRack(nextBase, shooter, message), respot: [] };
    }
    const winner = otherPlayer(shooter);
    const message = scratched
      ? `${match.players[shooter].name} potted the 8 and scratched. ${match.players[winner].name} wins the rack.`
      : `${match.players[shooter].name} potted the 8 early. ${match.players[winner].name} wins the rack.`;
    // Solo practice has no opponent: an early 8 is a loss for the only player.
    if (match.mode === "solo") {
      const soloMessage = scratched
        ? "The 8 dropped and the cue ball scratched. That loses the rack."
        : "The 8 went down before the rack was yours to finish. That loses the rack.";
      return {
        match: {
          ...nextBase,
          status: "lost",
          winner: null,
          ballInHand: "none",
          message: soloMessage,
          announcement: soloMessage,
        },
        respot: [],
      };
    }
    return { match: finishRack(nextBase, winner, message), respot: [] };
  }

  if (scratched) {
    return {
      match: foul(nextBase, "Scratch.", false),
      respot: [],
    };
  }
  if (!contacted) {
    const why = trace.firstContactId === null ? "No ball hit." : "Wrong ball first.";
    return { match: foul(nextBase, why, false), respot: [] };
  }
  if (!railOrPot) {
    return {
      match: foul(nextBase, "No rail and no pocket after contact.", false),
      respot: [],
    };
  }

  let group = shooterGroup;
  let claimed = false;
  let players = nextBase.players;
  if (group === "open") {
    const claimedGroup = firstPocketedGroup(trace);
    if (claimedGroup) {
      group = claimedGroup;
      claimed = true;
      const other = opponentGroup(claimedGroup);
      players = withPlayer({ ...nextBase, players }, shooter, { group: claimedGroup });
      if (match.mode === "computer") {
        players = withPlayer({ ...nextBase, players }, otherPlayer(shooter), { group: other });
      }
    }
  }

  const ownPotted = objectPocketed(trace).some((id) => {
    const kind = groupOf(id);
    if (group === "open") return kind === "solids" || kind === "stripes";
    return kind === group;
  });

  const remainingAfter = balls.filter((ball) => {
    if (groupOf(ball.id) !== group) return false;
    if (trace.pocketed.includes(ball.id)) return false;
    return !ball.pocketed;
  }).length;

  const shooterName = match.players[shooter].name;
  const otherName = match.players[otherPlayer(shooter)].name;
  let message: string;
  if (claimed) {
    message =
      match.mode === "computer"
        ? `${shooterName === "You" ? "You are" : `${shooterName} is`} ${group}. ${otherName === "You" ? "You are" : `${otherName} is`} ${opponentGroup(group)}.`
        : `${group === "solids" ? "Solids" : "Stripes"} are yours.`;
  } else if (ownPotted && remainingAfter === 0) {
    message = `${shooterName === "You" ? "Your" : `${shooterName}'s`} group is clear. The 8 is next.`;
  } else if (ownPotted) {
    message = "Good pot. Shoot again.";
  } else if (group === "open") {
    message = "Table is open. Pocket a solid or a stripe to choose the groups.";
  } else {
    message = "No ball of that group dropped.";
  }

  const settled: MatchState = {
    ...nextBase,
    players,
    message,
    announcement: message,
  };

  if (ownPotted) {
    return { match: settled, respot: [] };
  }
  return { match: passTurn(settled, message), respot: [] };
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

/** Legal object balls the current shooter may contact first. */
export function legalTargets(match: MatchState, balls: readonly Ball[]): number[] {
  const group = match.players[match.current].group;
  const up = balls.filter((ball) => ball.id !== 0 && !ball.pocketed);
  if (match.breakShot) return up.map((ball) => ball.id);
  if (group === "open") return up.filter((ball) => ball.id !== 8).map((ball) => ball.id);
  const own = up.filter((ball) => groupOf(ball.id) === group);
  if (own.length > 0) return own.map((ball) => ball.id);
  return up.filter((ball) => ball.id === 8).map((ball) => ball.id);
}
