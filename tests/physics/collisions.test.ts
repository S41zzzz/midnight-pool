import { describe, expect, it } from "vitest";
import { resolveBallBall, resolveCushion } from "../../src/physics/collide";
import { BALL_RADIUS } from "../../src/physics/constants";
import { linearMomentum, totalEnergy } from "../../src/physics/energy";
import { ball } from "./helpers";

describe("ball-ball collisions", () => {
  it("never increases kinetic energy", () => {
    const cases = [
      {
        a: ball({ id: 0, x: 0, y: 0, vx: 3, vy: 0.2, wz: 20, wy: 10 }),
        b: ball({ id: 1, x: BALL_RADIUS * 2, y: 0.01, vx: -0.4, vy: 0.1, wz: -8 }),
      },
      {
        a: ball({ id: 0, x: 0, y: 0, vx: 1.5, vy: 1.1, wx: -12, wy: 30 }),
        b: ball({ id: 2, x: BALL_RADIUS * 1.9, y: BALL_RADIUS * 0.6, vx: 0, vy: 0 }),
      },
      {
        a: ball({ id: 0, x: 0, y: 0, vx: 6, vy: 0, wy: 40 }),
        b: ball({ id: 8, x: BALL_RADIUS * 2, y: 0, vx: 0, vy: 0 }),
      },
    ];

    for (const sample of cases) {
      const before = totalEnergy([sample.a, sample.b]);
      const impact = resolveBallBall(sample.a, sample.b);
      const after = totalEnergy([sample.a, sample.b]);
      expect(impact).not.toBeNull();
      expect(after).toBeLessThanOrEqual(before + 1e-9);
    }
  });

  it("conserves linear momentum", () => {
    const a = ball({ id: 0, x: 0, y: 0, vx: 2.4, vy: 0.7, wz: 25, wy: 15 });
    const b = ball({ id: 1, x: BALL_RADIUS * 2, y: 0.012, vx: -0.3, vy: 0.2, wz: -10 });
    const before = linearMomentum([a, b]);
    resolveBallBall(a, b);
    const after = linearMomentum([a, b]);
    expect(after.x).toBeCloseTo(before.x, 8);
    expect(after.y).toBeCloseTo(before.y, 8);
  });

  it("sends a head-on stun shot mostly into the object ball", () => {
    const a = ball({ id: 0, x: 0, y: 0, vx: 2, vy: 0 });
    const b = ball({ id: 1, x: BALL_RADIUS * 2, y: 0 });
    resolveBallBall(a, b);
    expect(b.vx).toBeGreaterThan(1.6);
    expect(Math.abs(a.vx)).toBeLessThan(0.25);
    expect(Math.abs(a.vy)).toBeLessThan(1e-6);
  });
});

describe("cushion collisions", () => {
  it("never increases kinetic energy", () => {
    const samples = [
      ball({ id: 1, x: 0, y: 0.5, vx: 0.4, vy: 2.2, wz: 30, wy: -10 }),
      ball({ id: 2, x: 0.2, y: 0.5, vx: -1.5, vy: 1.8, wz: -40, wx: 8 }),
      ball({ id: 3, x: 0, y: 0.5, vx: 0, vy: 3.5, wz: 0 }),
    ];
    for (const sample of samples) {
      const before = totalEnergy([sample]);
      const impact = resolveCushion(sample, 0, -1);
      const after = totalEnergy([sample]);
      expect(impact).not.toBeNull();
      expect(after).toBeLessThanOrEqual(before + 1e-9);
    }
  });

  it("changes the rebound angle when the ball carries sidespin", () => {
    const plain = ball({ id: 1, x: 0, y: 0.4, vx: 1.2, vy: 2 });
    const english = ball({ id: 1, x: 0, y: 0.4, vx: 1.2, vy: 2, wz: 45 });
    resolveCushion(plain, 0, -1);
    resolveCushion(english, 0, -1);
    const plainAngle = Math.atan2(plain.vy, plain.vx);
    const englishAngle = Math.atan2(english.vy, english.vx);
    expect(Math.abs(englishAngle - plainAngle)).toBeGreaterThan(0.02);
  });
});
