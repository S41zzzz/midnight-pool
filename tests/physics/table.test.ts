import { describe, expect, it } from "vitest";
import { BALL_RADIUS, MAX_CUE_SPEED } from "../../src/physics/constants";
import { applyStrike } from "../../src/physics/strike";
import { cloneState, createRack, cueBall } from "../../src/physics/rack";
import {
  CENTER_MAX_X,
  CENTER_MAX_Y,
  HALF_LENGTH,
  HALF_WIDTH,
} from "../../src/physics/table";
import { simulateUntilRest, stepFixed } from "../../src/physics/world";
import { totalEnergy } from "../../src/physics/energy";
import { ball, stateOf } from "./helpers";

function minSeparation(state: ReturnType<typeof createRack>): number {
  let min = Infinity;
  const balls = state.balls.filter((item) => !item.pocketed);
  for (let i = 0; i < balls.length; i++) {
    const a = balls[i];
    if (!a) continue;
    for (let j = i + 1; j < balls.length; j++) {
      const b = balls[j];
      if (!b) continue;
      min = Math.min(min, Math.hypot(a.x - b.x, a.y - b.y));
    }
  }
  return min;
}

describe("table", () => {
  it("does not tunnel on the hardest break", () => {
    const state = createRack();
    applyStrike(cueBall(state), { angle: 0, speed: MAX_CUE_SPEED, tipX: 0, tipY: 0 });

    let worstOverlap = 0;
    let escaped = false;
    for (let i = 0; i < 480 * 6; i++) {
      stepFixed(state);
      const separation = minSeparation(state);
      worstOverlap = Math.max(worstOverlap, BALL_RADIUS * 2 - separation);
      for (const item of state.balls) {
        if (item.pocketed) continue;
        // A ball may enter a pocket mouth, but it must not jump the rails
        // and reappear outside the backstop.
        if (Math.abs(item.x) > HALF_LENGTH + 0.08 || Math.abs(item.y) > HALF_WIDTH + 0.08) {
          escaped = true;
        }
      }
    }

    expect(escaped).toBe(false);
    // A millimetre of overlap can remain for a single step after a pile-up;
    // anything larger would mean a ball passed through another.
    expect(worstOverlap).toBeLessThan(0.002);
  });

  it("pockets a ball rolled into a corner", () => {
    const object = ball({
      id: 1,
      x: HALF_LENGTH - 0.22,
      y: HALF_WIDTH - 0.22,
      vx: 1.1,
      vy: 1.1,
    });
    const state = stateOf([object]);
    simulateUntilRest(state, 4);
    expect(object.pocketed).toBe(true);
  });

  it("can rattle a ball off a jaw and leave it on the table", () => {
    // Aim at the point of the corner jaw rather than the middle of the pocket.
    const object = ball({
      id: 3,
      x: HALF_LENGTH - 0.28,
      y: HALF_WIDTH - 0.16,
      vx: 1.6,
      vy: 0.55,
    });
    const state = stateOf([object]);
    let jawHits = 0;
    for (let i = 0; i < 480 * 3; i++) {
      const events = stepFixed(state);
      jawHits += events.collisions.filter((collision) => collision.kind === "jaw").length;
      if (object.pocketed) break;
    }
    expect(jawHits).toBeGreaterThan(0);
    expect(object.pocketed).toBe(false);
    expect(Math.abs(object.x)).toBeLessThan(CENTER_MAX_X + 0.03);
    expect(Math.abs(object.y)).toBeLessThan(CENTER_MAX_Y + 0.03);
  });

  it("replays the same break to the same resting places", () => {
    const play = () => {
      const state = createRack();
      applyStrike(cueBall(state), { angle: 0.01, speed: 7.4, tipX: 0.1, tipY: -0.05 });
      simulateUntilRest(state, 12);
      return state.balls.map((item) => ({
        id: item.id,
        x: item.x,
        y: item.y,
        pocketed: item.pocketed,
      }));
    };

    const first = play();
    const second = play();
    expect(second).toEqual(first);
  });

  it("does not gain energy while a full break runs", () => {
    const state = createRack();
    applyStrike(cueBall(state), { angle: 0, speed: MAX_CUE_SPEED, tipX: 0.05, tipY: 0.1 });
    let previous = totalEnergy(state.balls);
    for (let i = 0; i < 480 * 4; i++) {
      stepFixed(state);
      const energy = totalEnergy(state.balls);
      // Pocketed balls drop out of the sum, which can only lower it.
      // Cloth friction and inelastic hits must not raise it.
      expect(energy).toBeLessThanOrEqual(previous + 1e-6);
      previous = energy;
    }
  });

  it("keeps a cloned state independent", () => {
    const state = createRack();
    const copy = cloneState(state);
    const cue = cueBall(copy);
    cue.x = 0;
    expect(cueBall(state).x).not.toBe(0);
  });
});
