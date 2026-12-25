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

function afterBreak(mode: "solo" | "computer" = "solo") {
  const rack = createRack();
  const match = ruleShot(
    createMatch({ mode }),
    rack.balls,
    trace({ firstContactId: 1, pocketed: mode === "computer" ? [4] : [] }),
  ).match;
  return { rack, match };
}

describe("8-ball rules", () => {
  it("keeps the table open after a legal break that pots a ball", () => {
    const rack = createRack();
    rack.balls.find((ball) => ball.id === 1)!.pocketed = true;
    const ruling = ruleShot(createMatch({ mode: "solo" }), rack.balls, trace({ pocketed: [1] }));
    expect(ruling.match.players[0].group).toBe("open");
    expect(ruling.match.breakShot).toBe(false);
    expect(ruling.match.ballInHand).toBe("none");
    expect(ruling.match.current).toBe(0);
    expect(ruling.match.message).toMatch(/still open/i);
  });

  it("spots the 8 when it drops on the break instead of ending the rack", () => {
    const rack = createRack();
    const ruling = ruleShot(
      createMatch({ mode: "solo" }),
      rack.balls,
      trace({ firstContactId: 1, pocketed: [8] }),
    );
    expect(ruling.match.status).toBe("playing");
    expect(ruling.respot).toEqual([8]);
  });

  it("gives kitchen ball in hand after a scratch on the break", () => {
    const rack = createRack();
    const ruling = ruleShot(
      createMatch({ mode: "solo" }),
      rack.balls,
      trace({ pocketed: [0], cueScratched: true }),
    );
    expect(ruling.match.ballInHand).toBe("kitchen");
    expect(ruling.match.fouls).toBe(1);
  });

  it("assigns solids when the first ball pocketed after the break is a solid", () => {
    const { rack, match } = afterBreak("solo");
    rack.balls.find((ball) => ball.id === 3)!.pocketed = true;
    const ruling = ruleShot(match, rack.balls, trace({ firstContactId: 3, pocketed: [3] }));
    expect(ruling.match.players[0].group).toBe("solids");
    expect(ruling.match.message).toMatch(/Solids/);
  });

  it("calls a foul when the cue ball hits the 8 first on an open table", () => {
    const { rack, match } = afterBreak("solo");
    const ruling = ruleShot(match, rack.balls, trace({ firstContactId: 8 }));
    expect(ruling.match.fouls).toBe(1);
    expect(ruling.match.ballInHand).toBe("table");
    expect(ruling.match.players[0].group).toBe("open");
  });

  it("calls a foul when nothing reaches a rail and nothing drops", () => {
    const { rack, match } = afterBreak("solo");
    const ruling = ruleShot(
      match,
      rack.balls,
      trace({ firstContactId: 2, railAfterContact: false, pocketed: [] }),
    );
    expect(ruling.match.ballInHand).toBe("table");
    expect(ruling.match.message).toMatch(/rail/i);
  });

  it("loses the rack if the 8 drops before the group is clear", () => {
    const { rack, match: opened } = afterBreak("solo");
    rack.balls.find((ball) => ball.id === 2)!.pocketed = true;
    const match = ruleShot(opened, rack.balls, trace({ firstContactId: 2, pocketed: [2] })).match;
    expect(match.players[0].group).toBe("solids");
    const ruling = ruleShot(match, rack.balls, trace({ firstContactId: 8, pocketed: [8] }));
    expect(ruling.match.status).toBe("lost");
  });

  it("wins when the 8 drops after the group is clear and the shot is legal", () => {
    const rack = createRack();
    for (const ball of rack.balls) {
      if (ball.id >= 1 && ball.id <= 7) ball.pocketed = true;
    }
    const match = {
      ...createMatch({ mode: "solo" }),
      breakShot: false,
      players: [
        { name: "You", group: "solids" as const },
        { name: "Practice", group: "open" as const },
      ] as [
        { name: string; group: "solids" },
        { name: string; group: "open" },
      ],
    };
    expect(ballsLeft(rack.balls, "solids")).toBe(0);
    const ruling = ruleShot(match, rack.balls, trace({ firstContactId: 8, pocketed: [8] }));
    expect(ruling.match.status).toBe("won");
  });

  it("loses if the 8 drops and the cue ball scratches on the same shot", () => {
    const rack = createRack();
    for (const ball of rack.balls) {
      if (ball.id >= 1 && ball.id <= 7) ball.pocketed = true;
    }
    const match = {
      ...createMatch({ mode: "solo" }),
      breakShot: false,
      players: [
        { name: "You", group: "solids" as const },
        { name: "Practice", group: "open" as const },
      ] as [
        { name: string; group: "solids" },
        { name: string; group: "open" },
      ],
    };
    const ruling = ruleShot(
      match,
      rack.balls,
      trace({ firstContactId: 8, pocketed: [8, 0], cueScratched: true }),
    );
    expect(ruling.match.status).toBe("lost");
  });

  it("lets a legal pot of the last group ball stand", () => {
    const rack = createRack();
    for (const ball of rack.balls) {
      if (ball.id >= 1 && ball.id <= 6) ball.pocketed = true;
    }
    const match = {
      ...createMatch({ mode: "solo" }),
      breakShot: false,
      players: [
        { name: "You", group: "solids" as const },
        { name: "Practice", group: "open" as const },
      ] as [
        { name: string; group: "solids" },
        { name: string; group: "open" },
      ],
    };
    // The live table marks the ball pocketed before the rules run.
    rack.balls.find((ball) => ball.id === 7)!.pocketed = true;
    const ruling = ruleShot(match, rack.balls, trace({ firstContactId: 7, pocketed: [7] }));
    expect(ruling.match.fouls).toBe(0);
    expect(ruling.match.ballInHand).toBe("none");
    expect(ruling.match.status).toBe("playing");
    expect(ruling.match.message).toMatch(/8 is next/);
  });

  it("loses when the last group ball and the 8 drop on the same stroke", () => {
    const rack = createRack();
    for (const ball of rack.balls) {
      if (ball.id >= 1 && ball.id <= 6) ball.pocketed = true;
    }
    const match = {
      ...createMatch({ mode: "solo" }),
      breakShot: false,
      players: [
        { name: "You", group: "solids" as const },
        { name: "Practice", group: "open" as const },
      ] as [
        { name: string; group: "solids" },
        { name: string; group: "open" },
      ],
    };
    rack.balls.find((ball) => ball.id === 7)!.pocketed = true;
    rack.balls.find((ball) => ball.id === 8)!.pocketed = true;
    const hitLast = ruleShot(match, rack.balls, trace({ firstContactId: 7, pocketed: [7, 8] }));
    expect(hitLast.match.status).toBe("lost");
    const hitEight = ruleShot(match, rack.balls, trace({ firstContactId: 8, pocketed: [8, 7] }));
    expect(hitEight.match.status).toBe("lost");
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

describe("two-player turns and groups", () => {
  it("leaves the table open after the break even when a ball drops", () => {
    const rack = createRack();
    const ruling = ruleShot(
      createMatch({ mode: "computer" }),
      rack.balls,
      trace({ firstContactId: 1, pocketed: [9] }),
    );
    expect(ruling.match.players[0].group).toBe("open");
    expect(ruling.match.players[1].group).toBe("open");
    expect(ruling.match.current).toBe(0);
    expect(ruling.match.breakShot).toBe(false);
  });

  it("passes the turn after a legal break that pots nothing", () => {
    const rack = createRack();
    const ruling = ruleShot(createMatch({ mode: "computer" }), rack.balls, trace({ firstContactId: 1 }));
    expect(ruling.match.current).toBe(1);
    expect(ruling.match.players[0].group).toBe("open");
    expect(ruling.match.message).toMatch(/Computer to shoot/);
  });

  it("gives the shooter solids and the other player stripes", () => {
    const { rack, match } = afterBreak("computer");
    // Break with no pot so the computer is at the table, then hand back.
    const computerTurn = { ...match, current: 0 as const };
    const ruling = ruleShot(computerTurn, rack.balls, trace({ firstContactId: 3, pocketed: [3] }));
    expect(ruling.match.players[0].group).toBe("solids");
    expect(ruling.match.players[1].group).toBe("stripes");
    expect(ruling.match.current).toBe(0);
    expect(ruling.match.message).toMatch(/You are solids/);
    expect(ruling.match.message).toMatch(/Computer is stripes/);
  });

  it("gives the shooter stripes and the other player solids", () => {
    const { rack, match } = afterBreak("computer");
    const ruling = ruleShot(match, rack.balls, trace({ firstContactId: 11, pocketed: [11] }));
    expect(ruling.match.players[0].group).toBe("stripes");
    expect(ruling.match.players[1].group).toBe("solids");
  });

  it("does not assign a group on a foul", () => {
    const { rack, match } = afterBreak("computer");
    const ruling = ruleShot(
      match,
      rack.balls,
      trace({ firstContactId: 3, pocketed: [3, 0], cueScratched: true }),
    );
    expect(ruling.match.players[0].group).toBe("open");
    expect(ruling.match.players[1].group).toBe("open");
    expect(ruling.match.current).toBe(1);
    expect(ruling.match.ballInHand).toBe("table");
    expect(ruling.match.message).toMatch(/Computer has ball in hand/);
  });

  it("uses the first ball down when both groups drop on the open table", () => {
    const { rack, match } = afterBreak("computer");
    const ruling = ruleShot(
      match,
      rack.balls,
      trace({ firstContactId: 2, pocketed: [12, 2] }),
    );
    expect(ruling.match.players[0].group).toBe("stripes");
    expect(ruling.match.players[1].group).toBe("solids");
  });

  it("passes the turn when a legal shot pots nothing of the shooter's group", () => {
    const { rack, match: opened } = afterBreak("computer");
    const assigned = ruleShot(opened, rack.balls, trace({ firstContactId: 1, pocketed: [1] })).match;
    const ruling = ruleShot(assigned, rack.balls, trace({ firstContactId: 2, pocketed: [] }));
    expect(ruling.match.current).toBe(1);
    expect(ruling.match.ballInHand).toBe("none");
  });

  it("keeps a ball down when the other player pots it", () => {
    const { rack, match: opened } = afterBreak("computer");
    const assigned = ruleShot(opened, rack.balls, trace({ firstContactId: 1, pocketed: [1] })).match;
    // You are solids. A later shot pots a stripe after a legal solid contact.
    const ruling = ruleShot(
      assigned,
      rack.balls,
      trace({ firstContactId: 2, pocketed: [9] }),
    );
    expect(ruling.match.current).toBe(1);
    expect(ruling.match.players[1].group).toBe("stripes");
    expect(ruling.match.status).toBe("playing");
  });

  it("gives the other player ball in hand after a scratch, including on the break", () => {
    const rack = createRack();
    const broken = ruleShot(
      createMatch({ mode: "computer" }),
      rack.balls,
      trace({ firstContactId: 1, pocketed: [0], cueScratched: true }),
    );
    expect(broken.match.current).toBe(1);
    expect(broken.match.ballInHand).toBe("kitchen");

    const { match } = afterBreak("computer");
    const scratch = ruleShot(
      match,
      rack.balls,
      trace({ firstContactId: 4, pocketed: [0], cueScratched: true }),
    );
    expect(scratch.match.current).toBe(1);
    expect(scratch.match.ballInHand).toBe("table");
  });

  it("awards the rack to the other player when the 8 is potted early or on a foul", () => {
    const rack = createRack();
    const match = {
      ...createMatch({ mode: "computer" }),
      breakShot: false,
      current: 0 as const,
      players: [
        { name: "You", group: "solids" as const },
        { name: "Computer", group: "stripes" as const },
      ] as [
        { name: string; group: "solids" },
        { name: string; group: "stripes" },
      ],
    };
    const early = ruleShot(match, rack.balls, trace({ firstContactId: 8, pocketed: [8] }));
    expect(early.match.status).toBe("lost");
    expect(early.match.winner).toBe(1);
    expect(early.match.racksWon).toEqual([0, 1]);

    const cleared = createRack();
    for (const ball of cleared.balls) {
      if (ball.id >= 1 && ball.id <= 7) ball.pocketed = true;
    }
    const foulEight = ruleShot(
      match,
      cleared.balls,
      trace({ firstContactId: 8, pocketed: [8, 0], cueScratched: true }),
    );
    expect(foulEight.match.winner).toBe(1);
    expect(foulEight.match.status).toBe("lost");
  });

  it("lets the computer win by legally potting the 8", () => {
    const rack = createRack();
    for (const ball of rack.balls) {
      if (ball.id >= 9 && ball.id <= 15) ball.pocketed = true;
    }
    const match = {
      ...createMatch({ mode: "computer" }),
      breakShot: false,
      current: 1 as const,
      players: [
        { name: "You", group: "solids" as const },
        { name: "Computer", group: "stripes" as const },
      ] as [
        { name: string; group: "solids" },
        { name: string; group: "stripes" },
      ],
    };
    const ruling = ruleShot(match, rack.balls, trace({ firstContactId: 8, pocketed: [8] }));
    expect(ruling.match.winner).toBe(1);
    expect(ruling.match.status).toBe("lost");
    expect(ruling.match.racksWon).toEqual([0, 1]);
  });

  it("lets a legal pot of the last group ball stand when the cloth is already updated", () => {
    const rack = createRack();
    for (const ball of rack.balls) {
      if (ball.id >= 1 && ball.id <= 6) ball.pocketed = true;
    }
    const match = {
      ...createMatch({ mode: "computer" }),
      breakShot: false,
      current: 0 as const,
      players: [
        { name: "You", group: "solids" as const },
        { name: "Computer", group: "stripes" as const },
      ] as [
        { name: string; group: "solids" },
        { name: string; group: "stripes" },
      ],
    };
    rack.balls.find((ball) => ball.id === 7)!.pocketed = true;
    const ruling = ruleShot(match, rack.balls, trace({ firstContactId: 7, pocketed: [7] }));
    expect(ruling.match.fouls).toBe(0);
    expect(ruling.match.current).toBe(0);
    expect(ruling.match.status).toBe("playing");
    expect(ruling.match.message).toMatch(/8 is next/);
  });

  it("loses when the last group ball and the 8 drop on the same stroke", () => {
    const rack = createRack();
    for (const ball of rack.balls) {
      if (ball.id >= 1 && ball.id <= 6) ball.pocketed = true;
    }
    const match = {
      ...createMatch({ mode: "computer" }),
      breakShot: false,
      current: 0 as const,
      players: [
        { name: "You", group: "solids" as const },
        { name: "Computer", group: "stripes" as const },
      ] as [
        { name: string; group: "solids" },
        { name: string; group: "stripes" },
      ],
    };
    rack.balls.find((ball) => ball.id === 7)!.pocketed = true;
    rack.balls.find((ball) => ball.id === 8)!.pocketed = true;
    const hitLast = ruleShot(match, rack.balls, trace({ firstContactId: 7, pocketed: [7, 8] }));
    expect(hitLast.match.status).toBe("lost");
    expect(hitLast.match.winner).toBe(1);
    const hitEight = ruleShot(match, rack.balls, trace({ firstContactId: 8, pocketed: [8, 7] }));
    expect(hitEight.match.status).toBe("lost");
    expect(hitEight.match.winner).toBe(1);
  });

  it("starts the next rack with the other player breaking", () => {
    const next = createMatch({ mode: "computer", breaker: 1, racksWon: [1, 0] });
    expect(next.current).toBe(1);
    expect(next.breaker).toBe(1);
    expect(next.racksWon).toEqual([1, 0]);
    expect(next.message).toMatch(/Computer breaks/);
  });
});
