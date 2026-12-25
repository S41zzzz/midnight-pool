import { describe, expect, it } from "vitest";
import { createRack } from "../../src/physics/rack";
import type { ShotTrace } from "../../src/physics/types";
import {
  ballsLeft,
  canPlaceCue,
  createMatch,
  respotBall,
  ruleShot,
} from "../../src/game/rules";
import { CENTER_MAX_X, CENTER_MAX_Y, HEAD_STRING_X } from "../../src/physics/table";

function trace(partial: Partial<ShotTrace>): ShotTrace {
  return {
    firstContactId: 1,
    railAfterContact: true,
    pocketed: [],
    cueScratched: false,
    ...partial,
  };
}

describe("solo 8-ball rules", () => {
  it("keeps the table open after a legal break that pots a ball", () => {
    const rack = createRack();
    rack.balls.find((ball) => ball.id === 1)!.pocketed = true;
    const ruling = ruleShot(createMatch(), rack.balls, trace({ pocketed: [1] }));
    expect(ruling.match.group).toBe("open");
    expect(ruling.match.breakShot).toBe(false);
    expect(ruling.match.ballInHand).toBe("none");
    expect(ruling.match.message).toMatch(/still open/i);
  });

  it("spots the 8 when it drops on the break instead of ending the rack", () => {
    const rack = createRack();
    const ruling = ruleShot(
      createMatch(),
      rack.balls,
      trace({ firstContactId: 1, pocketed: [8] }),
    );
    expect(ruling.match.status).toBe("playing");
    expect(ruling.respot).toEqual([8]);
  });

  it("gives kitchen ball in hand after a scratch on the break", () => {
    const rack = createRack();
    const ruling = ruleShot(
      createMatch(),
      rack.balls,
      trace({ pocketed: [0], cueScratched: true }),
    );
    expect(ruling.match.ballInHand).toBe("kitchen");
    expect(ruling.match.fouls).toBe(1);
  });

  it("assigns solids when the first ball pocketed after the break is a solid", () => {
    const rack = createRack();
    const afterBreak = ruleShot(createMatch(), rack.balls, trace({ firstContactId: 1 })).match;
    rack.balls.find((ball) => ball.id === 3)!.pocketed = true;
    const ruling = ruleShot(afterBreak, rack.balls, trace({ firstContactId: 3, pocketed: [3] }));
    expect(ruling.match.group).toBe("solids");
    expect(ruling.match.message).toMatch(/Solids/);
  });

  it("calls a foul when the cue ball hits the 8 first on an open table", () => {
    const rack = createRack();
    const afterBreak = ruleShot(createMatch(), rack.balls, trace({ firstContactId: 1 })).match;
    const ruling = ruleShot(afterBreak, rack.balls, trace({ firstContactId: 8 }));
    expect(ruling.match.fouls).toBe(1);
    expect(ruling.match.ballInHand).toBe("table");
    expect(ruling.match.group).toBe("open");
  });

  it("calls a foul when nothing reaches a rail and nothing drops", () => {
    const rack = createRack();
    const afterBreak = ruleShot(createMatch(), rack.balls, trace({ firstContactId: 1 })).match;
    const ruling = ruleShot(
      afterBreak,
      rack.balls,
      trace({ firstContactId: 2, railAfterContact: false, pocketed: [] }),
    );
    expect(ruling.match.ballInHand).toBe("table");
    expect(ruling.match.message).toMatch(/rail/i);
  });

  it("loses the rack if the 8 drops before the group is clear", () => {
    const rack = createRack();
    let match = ruleShot(createMatch(), rack.balls, trace({ firstContactId: 1 })).match;
    rack.balls.find((ball) => ball.id === 2)!.pocketed = true;
    match = ruleShot(match, rack.balls, trace({ firstContactId: 2, pocketed: [2] })).match;
    expect(match.group).toBe("solids");
    const ruling = ruleShot(match, rack.balls, trace({ firstContactId: 8, pocketed: [8] }));
    expect(ruling.match.status).toBe("lost");
  });

  it("wins when the 8 drops after the group is clear and the shot is legal", () => {
    const rack = createRack();
    let match = ruleShot(createMatch(), rack.balls, trace({ firstContactId: 1 })).match;
    for (const ball of rack.balls) {
      if (ball.id >= 1 && ball.id <= 7) ball.pocketed = true;
    }
    match = { ...match, group: "solids", breakShot: false };
    expect(ballsLeft(rack.balls, "solids")).toBe(0);
    const ruling = ruleShot(match, rack.balls, trace({ firstContactId: 8, pocketed: [8] }));
    expect(ruling.match.status).toBe("won");
  });

  it("loses if the 8 drops and the cue ball scratches on the same shot", () => {
    const rack = createRack();
    for (const ball of rack.balls) {
      if (ball.id >= 1 && ball.id <= 7) ball.pocketed = true;
    }
    const match = { ...createMatch(), group: "solids" as const, breakShot: false };
    const ruling = ruleShot(
      match,
      rack.balls,
      trace({ firstContactId: 8, pocketed: [8, 0], cueScratched: true }),
    );
    expect(ruling.match.status).toBe("lost");
  });

  it("rejects a cue-ball placement that overlaps another ball or leaves the kitchen", () => {
    const rack = createRack();
    const cue = rack.balls.find((ball) => ball.id === 0)!;
    cue.pocketed = true;
    expect(
      canPlaceCue(rack, HEAD_STRING_X, 0, true, HEAD_STRING_X, CENTER_MAX_X, CENTER_MAX_Y),
    ).toBe(true);
    expect(
      canPlaceCue(rack, 0.2, 0, true, HEAD_STRING_X, CENTER_MAX_X, CENTER_MAX_Y),
    ).toBe(false);
    const blocker = rack.balls.find((ball) => ball.id === 1)!;
    expect(
      canPlaceCue(rack, blocker.x, blocker.y, false, HEAD_STRING_X, CENTER_MAX_X, CENTER_MAX_Y),
    ).toBe(false);
  });

  it("respots the 8 on a free point", () => {
    const rack = createRack();
    const eight = rack.balls.find((ball) => ball.id === 8)!;
    eight.pocketed = true;
    respotBall(rack, 8);
    expect(eight.pocketed).toBe(false);
    const overlap = rack.balls.some(
      (ball) => ball.id !== 8 && !ball.pocketed && Math.hypot(ball.x - eight.x, ball.y - eight.y) < 0.05,
    );
    expect(overlap).toBe(false);
  });
});
