import { describe, expect, it } from "vitest";
import {
  fallbackShot,
  planShotSteps,
  shotIsLegalToTake,
  shotWhenTimeRunsOut,
  type PlannedShot,
} from "../../src/game/ai";
import {
  COMPUTER_LINE_MS,
  COMPUTER_PRACTICE_MS,
  COMPUTER_SHOT_DEADLINE_MS,
  advanceComputerTurn,
  rememberPlanLate,
  startComputerTurn,
  storePlan,
} from "../../src/game/computerTurn";
import { createRng } from "../../src/game/rng";
import { createMatch } from "../../src/game/rules";
import { createRack, cueBall } from "../../src/physics/rack";

const plan: PlannedShot = {
  shot: { angle: 0.2, speed: 2.4, tipX: 0, tipY: 0 },
  kind: "pot",
  targetId: 1,
  pocketId: "corner",
};

const earlier: PlannedShot = {
  shot: { angle: 0.8, speed: 1.8, tipX: 0, tipY: 0 },
  kind: "escape",
  targetId: 2,
  pocketId: null,
};

function openTable() {
  const table = createRack();
  for (const ball of table.balls) {
    if (ball.id !== 0 && ball.id !== 1 && ball.id !== 8) ball.pocketed = true;
  }
  const cue = cueBall(table);
  cue.x = -0.55;
  cue.y = 0;
  const one = table.balls.find((ball) => ball.id === 1);
  const eight = table.balls.find((ball) => ball.id === 8);
  if (one) {
    one.x = 0.15;
    one.y = 0;
  }
  if (eight) {
    eight.x = 0.7;
    eight.y = 0.28;
  }
  const match = {
    ...createMatch({ mode: "computer" }),
    breakShot: false,
    current: 1 as const,
  };
  return { table, match };
}

describe("computer turn", () => {
  it("keeps a plan that finishes before the think pause ends", () => {
    let turn = startComputerTurn(0, false);
    // Planning often finishes well before the 420 ms pause.
    turn = storePlan(turn, plan);
    turn = advanceComputerTurn(turn, 80);
    expect(turn.plan).toEqual(plan);
    expect(turn.phase).toBe("think");

    turn = advanceComputerTurn(turn, 420);
    expect(turn.plan).toEqual(plan);
    expect(turn.phase).toBe("line");

    turn = advanceComputerTurn(turn, 420 + COMPUTER_LINE_MS);
    expect(turn.phase).toBe("practice");
    turn = advanceComputerTurn(turn, 420 + COMPUTER_LINE_MS + COMPUTER_PRACTICE_MS);
    expect(turn.phase).toBe("strike");
    expect(turn.plan?.shot.speed).toBe(2.4);
  });

  it("shows the old timing dropping an early plan and never lining up", () => {
    let turn = startComputerTurn(0, false);
    turn = rememberPlanLate(turn, plan, 80);
    expect(turn.plan).toBeNull();
    expect(turn.phase).toBe("think");
    // The finished planner is gone, so a later tick has nothing to store.
    // 948e80d then sets "Computer is lining up the shot." and the line step
    // requires a plan, so the cue never moves.
    turn = rememberPlanLate(turn, undefined, 500);
    expect(turn.phase).toBe("line");
    expect(turn.plan).toBeNull();
    turn = advanceComputerTurn(turn, 1200);
    expect(turn.phase).toBe("line");
  });

  it("leaves the lining-up state when planning is slow or fails", () => {
    const { table, match } = openTable();
    const fallback = fallbackShot(table, match);

    // The message is already on screen. Planning then stalls, so the turn
    // keeps the best shot found before the stall.
    let slow = startComputerTurn(0, false);
    slow = storePlan(slow, earlier);
    slow = advanceComputerTurn(slow, 420);
    expect(slow.phase).toBe("line");
    expect(slow.plan).toEqual(earlier);
    slow = advanceComputerTurn(slow, 420 + COMPUTER_LINE_MS);
    expect(slow.phase).toBe("practice");

    // Planning fails after the same message. The safety shot replaces the
    // missing plan, and the cue is not left frozen on the lining-up line.
    let failed = startComputerTurn(0, false);
    failed = {
      ...failed,
      phase: "line",
      lineUntil: 420 + COMPUTER_LINE_MS,
    };
    expect(failed.plan).toBeNull();
    const recovered = shotWhenTimeRunsOut(null, null, fallback);
    failed = storePlan(failed, recovered);
    failed = advanceComputerTurn(failed, 420 + COMPUTER_LINE_MS);
    expect(failed.phase).toBe("practice");
    expect(failed.plan).toEqual(fallback);
    expect(shotIsLegalToTake(failed.plan!.shot)).toBe(true);

    failed = advanceComputerTurn(failed, COMPUTER_SHOT_DEADLINE_MS);
    expect(failed.phase).toBe("strike");
  });

  it("moves on from the lining-up state once a plan is present", () => {
    let turn = startComputerTurn(0, false);
    turn = storePlan(turn, plan);
    turn = advanceComputerTurn(turn, 420);
    expect(turn.phase).toBe("line");
    expect(turn.plan).toEqual(plan);

    turn = advanceComputerTurn(turn, 420 + COMPUTER_LINE_MS);
    expect(turn.phase).toBe("practice");
    turn = advanceComputerTurn(turn, 420 + COMPUTER_LINE_MS + 500);
    expect(turn.phase).toBe("strike");
  });

  it("shoots by the deadline even if the practice strokes are unfinished", () => {
    let turn = startComputerTurn(0, false);
    turn = storePlan(turn, plan);
    turn = advanceComputerTurn(turn, 420);
    turn = advanceComputerTurn(turn, 420 + COMPUTER_LINE_MS);
    expect(turn.phase).toBe("practice");
    turn = advanceComputerTurn(turn, COMPUTER_SHOT_DEADLINE_MS);
    expect(turn.phase).toBe("strike");
    expect(turn.plan).toEqual(plan);
  });

  it("takes the best shot found so far when planning is slow or fails", () => {
    const { table, match } = openTable();
    const fallback = fallbackShot(table, match);

    expect(shotWhenTimeRunsOut(null, earlier, fallback)).toEqual(earlier);
    expect(shotWhenTimeRunsOut(undefined, null, fallback)).toEqual(fallback);
    expect(shotWhenTimeRunsOut(plan, earlier, fallback)).toEqual(plan);

    let turn = startComputerTurn(0, false);
    // Planning has not finished, and the lining-up state has not started.
    turn = advanceComputerTurn(turn, 1000);
    expect(turn.phase).toBe("think");
    expect(turn.plan).toBeNull();

    const chosen = shotWhenTimeRunsOut(null, earlier, fallback);
    turn = storePlan(turn, chosen);
    turn = advanceComputerTurn(turn, COMPUTER_SHOT_DEADLINE_MS);
    expect(turn.phase).toBe("strike");
    expect(turn.plan).toEqual(earlier);
  });

  it("yields a usable shot before a slow plan finishes", () => {
    const { table, match } = openTable();
    const steps = planShotSteps(table, match, "hard", createRng(3));
    const first = steps.next();
    expect(first.done).toBe(false);
    expect(first.value).not.toBeNull();
    expect(shotIsLegalToTake(first.value!.shot)).toBe(true);

    const fallback = fallbackShot(table, match);
    const cutOff = shotWhenTimeRunsOut(null, first.value, fallback);
    expect(cutOff).toEqual(first.value);
    expect(shotIsLegalToTake(cutOff.shot)).toBe(true);
    expect(fallback.shot.speed).toBeGreaterThan(0);
  });
});
