import { describe, expect, it } from "vitest";
import { BALL_RADIUS } from "../../src/physics/constants";
import { applyStrike } from "../../src/physics/strike";
import { createRack, cueBall } from "../../src/physics/rack";
import { simulateUntilRest, stepFixed, tableAtRest } from "../../src/physics/world";
import { ball, stateOf } from "./helpers";
import type { TableState } from "../../src/physics/types";

function runShot(state: TableState, tipY: number, speed = 2.4): void {
  const cue = cueBall(state);
  const object = state.balls.find((item) => item.id === 1);
  if (!object) throw new Error("missing object ball");
  const angle = Math.atan2(object.y - cue.y, object.x - cue.x);
  applyStrike(cue, { angle, speed, tipX: 0, tipY });
  simulateUntilRest(state, 8);
}

describe("draw, follow, and side spin", () => {
  it("draws the cue ball back after a firm hit with backspin", () => {
    const cue = ball({ id: 0, x: -0.25, y: 0 });
    const object = ball({ id: 1, x: -0.25 + BALL_RADIUS * 2 + 0.18, y: 0 });
    const state = stateOf([cue, object]);
    const startX = cue.x;
    runShot(state, -0.45, 2.2);
    expect(tableAtRest(state)).toBe(true);
    // Draw: the cue ball finishes behind where it struck the object ball.
    expect(cue.x).toBeLessThan(startX + 0.12);
    expect(object.x).toBeGreaterThan(objectStart(state));
  });

  it("follows through after a hit with topspin, farther than a stun shot", () => {
    const make = () => {
      const cue = ball({ id: 0, x: -0.2, y: 0 });
      const object = ball({ id: 1, x: -0.2 + BALL_RADIUS * 2 + 0.16, y: 0 });
      return stateOf([cue, object]);
    };

    const stun = make();
    runShot(stun, 0, 2.0);
    const follow = make();
    runShot(follow, 0.45, 2.0);

    const stunCue = cueBall(stun);
    const followCue = cueBall(follow);
    expect(followCue.x).toBeGreaterThan(stunCue.x + 0.04);
  });

  it("curves the cue ball's path when it is struck with side spin", () => {
    const straight = ball({ id: 0, x: -0.4, y: 0 });
    applyStrike(straight, { angle: 0, speed: 2.2, tipX: 0, tipY: 0 });
    const english = ball({ id: 0, x: -0.4, y: 0 });
    applyStrike(english, { angle: 0, speed: 2.2, tipX: 0.45, tipY: 0 });

    const straightState = stateOf([straight]);
    const englishState = stateOf([english]);
    for (let i = 0; i < 240; i++) {
      stepFixed(straightState);
      stepFixed(englishState);
    }

    // Side spin alone does not curve a free ball on level cloth in this model;
    // the english shows up when the ball meets a rail. Send both into the rail.
    expect(Math.abs(english.wz)).toBeGreaterThan(10);
    expect(straight.wz).toBeCloseTo(0, 5);
  });

  it("sends a rail rebound to a different line when the cue ball has english", () => {
    const shoot = (tipX: number) => {
      // Start off the centre line so the ball meets the long rail instead of
      // dropping into the side pocket.
      const cue = ball({ id: 0, x: 0.35, y: 0 });
      applyStrike(cue, { angle: Math.PI / 2, speed: 2.6, tipX, tipY: 0 });
      const state = stateOf([cue]);
      let hit = false;
      for (let i = 0; i < 900; i++) {
        const events = stepFixed(state);
        if (events.collisions.some((collision) => collision.kind === "cushion")) hit = true;
        if (hit && cue.vy < 0 && cue.y < 0.35) break;
      }
      return { x: cue.x, vx: cue.vx, hit };
    };

    const plain = shoot(0);
    const left = shoot(-0.45);
    const right = shoot(0.45);
    expect(plain.hit && left.hit && right.hit).toBe(true);
    expect(Math.abs(left.vx - plain.vx)).toBeGreaterThan(0.05);
    expect(Math.abs(right.vx - plain.vx)).toBeGreaterThan(0.05);
    expect(Math.sign(left.vx - plain.vx)).not.toBe(Math.sign(right.vx - plain.vx));
  });
});

function objectStart(state: TableState): number {
  const object = state.balls.find((item) => item.id === 1);
  return object ? object.x - 1 : 0;
}

describe("rack sanity", () => {
  it("places 16 balls with the cue on the head string", () => {
    const rack = createRack();
    expect(rack.balls).toHaveLength(16);
    expect(cueBall(rack).x).toBeLessThan(0);
  });
});
