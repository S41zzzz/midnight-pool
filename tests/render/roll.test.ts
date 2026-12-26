import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { BALL_RADIUS } from "../../src/physics/constants";
import { threeSpin, topSpinVelocity } from "../../src/render/roll";

function rolling(vx: number, vy: number) {
  return {
    wx: -vy / BALL_RADIUS,
    wy: vx / BALL_RADIUS,
    wz: 0,
  };
}

/** Same world-axis step `spinMesh` applies, using the mapped Three.js spin. */
function spunPoint(
  ball: { wx: number; wy: number; wz: number },
  point: THREE.Vector3,
  dt: number,
): THREE.Vector3 {
  const spin = threeSpin(ball);
  const axis = new THREE.Vector3(spin.x, spin.y, spin.z);
  const speed = axis.length();
  if (speed < 1e-8 || dt <= 0) return point.clone();
  axis.multiplyScalar(1 / speed);
  return point.clone().applyAxisAngle(axis, speed * dt);
}

describe("ball roll on the cloth", () => {
  const cases: Array<[string, number, number]> = [
    ["+X", 1.4, 0],
    ["-X", -1.4, 0],
    ["+Z", 0, 1.4],
    ["-Z", 0, -1.4],
    ["diagonal", 0.9, -0.7],
  ];

  for (const [name, vx, vy] of cases) {
    it(`rolls the top forward for pure rolling toward ${name}`, () => {
      const ball = rolling(vx, vy);
      const top = topSpinVelocity(ball, BALL_RADIUS);
      expect(top.x).toBeCloseTo(vx, 6);
      expect(top.y).toBeCloseTo(0, 6);
      expect(top.z).toBeCloseTo(vy, 6);

      // The cloth contact sits opposite the top, so its spin velocity cancels travel.
      const contact = { x: -top.x, y: 0, z: -top.z };
      expect(contact.x + vx).toBeCloseTo(0, 6);
      expect(contact.z + vy).toBeCloseTo(0, 6);

      const dt = 1 / 480;
      const movedTop = spunPoint(ball, new THREE.Vector3(0, BALL_RADIUS, 0), dt);
      const topVelocity = movedTop
        .clone()
        .sub(new THREE.Vector3(0, BALL_RADIUS, 0))
        .multiplyScalar(1 / dt);
      expect(topVelocity.x).toBeCloseTo(vx, 2);
      expect(topVelocity.z).toBeCloseTo(vy, 2);

      const movedContact = spunPoint(ball, new THREE.Vector3(0, -BALL_RADIUS, 0), dt);
      const contactVelocity = movedContact
        .clone()
        .sub(new THREE.Vector3(0, -BALL_RADIUS, 0))
        .multiplyScalar(1 / dt);
      expect(contactVelocity.x + vx).toBeCloseTo(0, 2);
      expect(contactVelocity.z + vy).toBeCloseTo(0, 2);
    });
  }

  it("turns sidespin the same way the physics does after the axis swap", () => {
    const spin = threeSpin({ wx: 0, wy: 0, wz: 12 });
    expect(spin.y).toBeCloseTo(-12, 6);
  });
});
