import { describe, expect, it } from "vitest";
import { BALL_RADIUS, GRAVITY, MU_ROLL, MU_SLIDE } from "../../src/physics/constants";
import { integrateBall, slipVelocity, slideTimeRemaining } from "../../src/physics/motion";
import { stepFixed, tableAtRest } from "../../src/physics/world";
import { stateOf } from "./helpers";
import { applyStrike } from "../../src/physics/strike";
import { ball } from "./helpers";

describe("slide to roll", () => {
  it("turns a centre-ball stun into natural roll at about 5/7 of the launch speed", () => {
    const cue = ball({ id: 0, x: 0, y: 0 });
    applyStrike(cue, { angle: 0, speed: 2, tipX: 0, tipY: 0 });

    const slip0 = slipVelocity(cue).speed;
    expect(slip0).toBeCloseTo(2, 6);

    const expectedSlide = (2 / 7) * slip0 / (MU_SLIDE * GRAVITY);
    expect(slideTimeRemaining(cue)).toBeCloseTo(expectedSlide, 5);

    // Step just past the predicted slide time.
    const dt = 1 / 1000;
    let elapsed = 0;
    while (elapsed < expectedSlide + 0.01) {
      integrateBall(cue, dt);
      elapsed += dt;
    }

    expect(slipVelocity(cue).speed).toBeLessThan(0.03);
    // Rolling resistance has only had a few milliseconds to act, so the
    // speed should still sit close to the classic 5/7 result.
    expect(cue.vx).toBeGreaterThan((5 / 7) * 2 - 0.05);
    expect(cue.vx).toBeLessThan((5 / 7) * 2 + 0.02);
    expect(cue.wy).toBeCloseTo(cue.vx / BALL_RADIUS, 1);
  });

  it("makes a free draw shot finish slower than a stun shot of the same pace", () => {
    // On open cloth a draw hit does not reverse by itself: friction spends
    // the extra slip, and the ball rolls forward more slowly. The reverse
    // shows up after the cue ball hits an object ball and loses its speed
    // while the backspin is still there. That case is covered in spin.test.ts.
    const stun = ball({ id: 0, x: 0, y: 0 });
    const draw = ball({ id: 0, x: 0, y: 0 });
    applyStrike(stun, { angle: 0, speed: 1.6, tipX: 0, tipY: 0 });
    applyStrike(draw, { angle: 0, speed: 1.6, tipX: 0, tipY: -0.5 });
    expect(draw.wy).toBeLessThan(0);

    for (let i = 0; i < 480; i++) {
      integrateBall(stun, 1 / 480);
      integrateBall(draw, 1 / 480);
    }

    expect(slipVelocity(draw).speed).toBeLessThan(0.03);
    expect(draw.vx).toBeGreaterThan(0);
    expect(draw.vx).toBeLessThan(stun.vx - 0.15);
  });

  it("brings a rolling ball to rest in a few seconds instead of drifting like ice", () => {
    const cue = ball({ id: 0, x: -1, y: 0 });
    applyStrike(cue, { angle: 0, speed: 0.7, tipX: 0, tipY: 0.4 });
    const startX = cue.x;
    const state = stateOf([cue]);
    let steps = 0;
    while (!tableAtRest(state) && steps < 480 * 8) {
      stepFixed(state);
      steps += 1;
    }
    expect(tableAtRest(state)).toBe(true);
    expect(steps / 480).toBeLessThan(3.6);
    expect(cue.x - startX).toBeGreaterThan(0.7);
    expect(cue.x - startX).toBeLessThan(1.3);
    expect(MU_ROLL).toBeGreaterThanOrEqual(0.022);
    expect(MU_ROLL).toBeLessThanOrEqual(0.028);
  });
});
