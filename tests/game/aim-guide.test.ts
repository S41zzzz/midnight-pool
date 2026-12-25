import { describe, expect, it } from "vitest";
import { predictAim } from "../../src/game/aimGuide";
import { BALL_RADIUS } from "../../src/physics/constants";
import { applyStrike } from "../../src/physics/strike";
import { cloneState } from "../../src/physics/rack";
import { absorbEvents, emptyTrace, stepFixed } from "../../src/physics/world";
import { anyBallMoving } from "../../src/physics/motion";
import type { Ball, TableState } from "../../src/physics/types";
import { ball, stateOf } from "../physics/helpers";

function still(id: number, x: number, y: number): Ball {
  return ball({ id, x, y });
}

function firstContact(table: TableState, angle: number): number | null {
  const copy = cloneState(table);
  const cue = copy.balls.find((item) => item.id === 0);
  if (!cue) throw new Error("missing cue");
  applyStrike(cue, { angle, speed: 2.4, tipX: 0, tipY: 0 });
  const trace = emptyTrace();
  for (let i = 0; i < 2400; i++) {
    absorbEvents(trace, stepFixed(copy));
    if (trace.firstContactId !== null) return trace.firstContactId;
    if (!anyBallMoving(copy.balls)) return null;
  }
  return trace.firstContactId;
}

function overlaps(balls: Ball[], x: number, y: number): boolean {
  return balls.some((item) => Math.hypot(item.x - x, item.y - y) < BALL_RADIUS * 2 + 0.004);
}

describe("aim guide", () => {
  it("matches the simulator's first ball over random centre-ball layouts", () => {
    let checked = 0;
    for (let seed = 1; seed <= 36; seed++) {
      const balls: Ball[] = [still(0, -0.7, 0.05)];
      let n = seed * 17;
      const next = () => {
        n = (n * 1103515245 + 12345) >>> 0;
        return n / 0xffffffff;
      };
      for (let id = 1; id <= 6; id++) {
        for (let tries = 0; tries < 30; tries++) {
          const x = -0.2 + next() * 1.1;
          const y = -0.4 + next() * 0.8;
          if (overlaps(balls, x, y)) continue;
          balls.push(still(id, x, y));
          break;
        }
      }
      const table = stateOf(balls);
      const target = balls[1 + (seed % (balls.length - 1))];
      if (!target) continue;
      const angle = Math.atan2(target.y - balls[0]!.y, target.x - balls[0]!.x);
      const guide = predictAim(table, angle, balls.map((item) => item.id));
      const simulated = firstContact(table, angle);
      expect(guide?.kind).toBe("ball");
      expect(guide?.targetId).toBe(simulated);
      checked += 1;
    }
    expect(checked).toBeGreaterThan(30);
  });

  it("runs to the cushion when the aim misses every ball", () => {
    const table = stateOf([still(0, -0.6, 0), still(1, 0.2, 0.28)]);
    const angle = 0;
    const guide = predictAim(table, angle, [1]);
    expect(guide?.kind).toBe("cushion");
    expect(guide?.targetId).toBeNull();
    expect(firstContact(table, angle)).toBeNull();
    expect(guide!.endX).toBeGreaterThan(1.1);
  });

  it("treats a near miss outside two radii as no ball contact", () => {
    const gap = BALL_RADIUS * 2 + 0.006;
    const table = stateOf([still(0, -0.5, 0), still(3, 0.1, gap)]);
    const guide = predictAim(table, 0, [3]);
    expect(guide?.kind).toBe("cushion");
    expect(firstContact(table, 0)).toBeNull();
  });

  it("hits when the centres pass just inside two radii", () => {
    const gap = BALL_RADIUS * 2 - 0.004;
    const table = stateOf([still(0, -0.5, 0), still(3, 0.1, gap)]);
    const guide = predictAim(table, 0, [3]);
    expect(guide?.kind).toBe("ball");
    expect(guide?.targetId).toBe(3);
    expect(firstContact(table, 0)).toBe(3);
  });

  it("marks a target that is not legal", () => {
    const table = stateOf([still(0, -0.4, 0), still(8, 0.2, 0)]);
    const guide = predictAim(table, 0, [1, 2]);
    expect(guide?.targetId).toBe(8);
    expect(guide?.legal).toBe(false);
  });
});
