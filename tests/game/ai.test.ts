import { describe, expect, it } from "vitest";
import { choosePlacement, chooseShot, planShot, shotIsLegalToTake } from "../../src/game/ai";
import { createRng } from "../../src/game/rng";
import { playComputerRack } from "../../src/game/simulate";
import { createMatch, type AiLevel } from "../../src/game/rules";
import { applyStrike } from "../../src/physics/strike";
import { cloneState, createRack, cueBall } from "../../src/physics/rack";
import { absorbEvents, emptyTrace, simulateUntilRest } from "../../src/physics/world";
import type { TableState } from "../../src/physics/types";

function snapshot(table: TableState): string {
  return JSON.stringify(table.balls.map((ball) => ({ ...ball })));
}

function openMatch() {
  return {
    ...createMatch({ mode: "computer" }),
    breakShot: false,
    current: 1 as const,
  };
}

function scatter(seed: number): TableState {
  const rng = createRng(seed);
  const table = createRack();
  for (const ball of table.balls) {
    if (ball.id === 0) {
      ball.x = -0.7 + rng() * 0.3;
      ball.y = (rng() - 0.5) * 0.6;
      continue;
    }
    if (rng() < 0.35) {
      ball.pocketed = true;
      continue;
    }
    ball.x = (rng() - 0.5) * 1.8;
    ball.y = (rng() - 0.5) * 0.8;
  }
  // Keep the 8 and at least one solid and one stripe on the cloth.
  for (const id of [1, 8, 9]) {
    const ball = table.balls.find((item) => item.id === id);
    if (ball) ball.pocketed = false;
  }
  return table;
}

function pottedOnShot(table: TableState, shot: ReturnType<typeof chooseShot>): number {
  const copy = cloneState(table);
  applyStrike(cueBall(copy), shot);
  const trace = emptyTrace();
  simulateUntilRest(copy, 8, (_state, events) => absorbEvents(trace, events));
  return trace.pocketed.filter((id) => id !== 0).length;
}

describe("computer opponent", () => {
  it("returns the same shot for the same seed and never edits the table", () => {
    const table = scatter(11);
    const before = snapshot(table);
    const match = openMatch();
    const a = chooseShot(table, match, "medium", createRng(99));
    const b = chooseShot(table, match, "medium", createRng(99));
    expect(a).toEqual(b);
    expect(snapshot(table)).toBe(before);
    expect(shotIsLegalToTake(a)).toBe(true);
  });

  it("always produces a legal-to-take shot from many seeded layouts", () => {
    for (let seed = 1; seed <= 24; seed++) {
      const table = scatter(seed * 17);
      const before = snapshot(table);
      const match = openMatch();
      if (seed % 5 === 0) match.ballInHand = "table";
      const shot = chooseShot(table, match, seed % 3 === 0 ? "hard" : "easy", createRng(seed));
      expect(shotIsLegalToTake(shot)).toBe(true);
      expect(snapshot(table)).toBe(before);
      if (match.ballInHand !== "none") {
        const spot = choosePlacement(table, match, "medium", createRng(seed + 3));
        expect(Number.isFinite(spot.x) && Number.isFinite(spot.y)).toBe(true);
        expect(snapshot(table)).toBe(before);
      }
    }
  });

  it("cuts a safety when a straight hit would leave a frozen ball on the rail", () => {
    const table = createRack();
    for (const ball of table.balls) ball.pocketed = ball.id !== 0 && ball.id !== 8 && ball.id !== 12;
    const cue = cueBall(table);
    const stripe = table.balls.find((ball) => ball.id === 12)!;
    const eight = table.balls.find((ball) => ball.id === 8)!;
    cue.x = 0.85;
    cue.y = -0.5;
    stripe.x = -1.24;
    stripe.y = -0.5;
    eight.x = 0.1;
    eight.y = 0.35;
    const match = {
      ...openMatch(),
      players: [
        { name: "You", group: "solids" as const },
        { name: "Computer", group: "stripes" as const },
      ] as [
        { name: string; group: "solids" },
        { name: string; group: "stripes" },
      ],
    };
    const plan = planShot(table, match, "hard", createRng(3));
    const copy = cloneState(table);
    applyStrike(cueBall(copy), plan.shot);
    simulateUntilRest(copy, 8);
    const landed = copy.balls.find((ball) => ball.id === 12)!;
    const travel = landed.pocketed ? 1 : Math.hypot(landed.x - stripe.x, landed.y - stripe.y);
    expect(travel).toBeGreaterThan(0.02);
  });

  it("breaks toward the rack when it is the computer's break", () => {
    const table = createRack();
    const match = createMatch({ mode: "computer", breaker: 1 });
    const plan = planShot(table, match, "medium", createRng(4));
    expect(plan.kind).toBe("break");
    expect(plan.shot.speed).toBeGreaterThan(6);
    expect(shotIsLegalToTake(plan.shot)).toBe(true);
  });

  it("pots more often as the level rises", () => {
    const levels: AiLevel[] = ["easy", "medium", "hard"];
    const pots: Record<AiLevel, number> = { easy: 0, medium: 0, hard: 0 };
    const shots = 18;
    for (const level of levels) {
      for (let i = 0; i < shots; i++) {
        const table = createRack();
        // Leave a straight-enough chance: cue, one solid, and the 8 out of the way.
        for (const ball of table.balls) {
          if (ball.id !== 0 && ball.id !== 1 && ball.id !== 8) ball.pocketed = true;
        }
        const one = table.balls.find((ball) => ball.id === 1)!;
        const eight = table.balls.find((ball) => ball.id === 8)!;
        const cue = cueBall(table);
        one.x = 0.35;
        one.y = 0.02;
        eight.x = 0.9;
        eight.y = -0.4;
        cue.x = -0.25;
        cue.y = -0.08;
        const match = {
          ...openMatch(),
          players: [
            { name: "You", group: "stripes" as const },
            { name: "Computer", group: "solids" as const },
          ] as [
            { name: string; group: "stripes" },
            { name: string; group: "solids" },
          ],
        };
        const shot = chooseShot(table, match, level, createRng(1000 + i));
        pots[level] += pottedOnShot(table, shot) > 0 ? 1 : 0;
      }
    }
    expect(pots.hard).toBeGreaterThan(pots.easy);
    expect(pots.medium).toBeGreaterThanOrEqual(pots.easy);
    expect(pots.hard).toBeGreaterThanOrEqual(pots.medium);
  }, 60_000);

  it("finishes computer-versus-computer racks without getting stuck", () => {
    const levels: AiLevel[] = ["easy", "medium", "hard"];
    const report: string[] = [];
    for (const level of levels) {
      let shots = 0;
      let pots = 0;
      let attempts = 0;
      let finished = 0;
      const racks = 4;
      for (let i = 0; i < racks; i++) {
        const result = playComputerRack(level, 40 + i * 9, 160);
        expect(result.finished).toBe(true);
        shots += result.shots;
        pots += result.pots;
        attempts += result.attempts;
        finished += 1;
      }
      const line = `${level}: racks ${finished}, avg shots ${(shots / racks).toFixed(1)}, pot rate ${(pots / Math.max(1, attempts)).toFixed(2)}`;
      report.push(line);
      console.log(line);
    }
    expect(report).toHaveLength(3);
  }, 360_000);
});
