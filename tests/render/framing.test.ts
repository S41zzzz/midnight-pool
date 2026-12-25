import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { behindPose } from "../../src/render/broadcast";
import {
  fitTopCamera,
  lampBlocksTable,
  RAIL_THICKNESS,
  type PlayfieldInsets,
  type ViewportSize,
} from "../../src/render/framing";
import { createRack } from "../../src/physics/rack";
import { CENTER_MAX_X, CENTER_MAX_Y, HALF_LENGTH, HALF_WIDTH } from "../../src/physics/table";

const cases: { name: string; viewport: ViewportSize; insets: PlayfieldInsets }[] = [
  {
    name: "desktop",
    viewport: { width: 1280, height: 800 },
    insets: { top: 118, right: 12, bottom: 128, left: 12 },
  },
  {
    name: "portrait phone",
    viewport: { width: 390, height: 844 },
    insets: { top: 168, right: 8, bottom: 176, left: 8 },
  },
  {
    name: "landscape phone",
    viewport: { width: 844, height: 390 },
    insets: { top: 64, right: 8, bottom: 118, left: 8 },
  },
];

describe("table framing", () => {
  for (const item of cases) {
    it(`keeps the whole table in the free area on ${item.name}`, () => {
      const camera = new THREE.PerspectiveCamera(40, 1, 0.05, 30);
      const frame = fitTopCamera(camera, item.viewport, item.insets);
      expect(frame.tableInside).toBe(true);
      expect(frame.table.left).toBeGreaterThanOrEqual(frame.free.left - 0.5);
      expect(frame.table.top).toBeGreaterThanOrEqual(frame.free.top - 0.5);
      expect(frame.table.right).toBeLessThanOrEqual(frame.free.right + 0.5);
      expect(frame.table.bottom).toBeLessThanOrEqual(frame.free.bottom + 0.5);
      expect(camera.position.y).toBeGreaterThan(1.2);
      const tableWidth = frame.table.right - frame.table.left;
      const tableHeight = frame.table.bottom - frame.table.top;
      const freeWidth = frame.free.right - frame.free.left;
      const freeHeight = frame.free.bottom - frame.free.top;
      expect(Math.max(tableWidth / freeWidth, tableHeight / freeHeight)).toBeGreaterThan(0.96);
    });
  }

  it("keeps the same camera when only the last ball is left", () => {
    const viewport = { width: 390, height: 844 };
    const insets = { top: 168, right: 8, bottom: 176, left: 8 };
    const open = new THREE.PerspectiveCamera(40, 1, 0.05, 30);
    const last = new THREE.PerspectiveCamera(40, 1, 0.05, 30);
    fitTopCamera(open, viewport, insets);
    fitTopCamera(last, viewport, insets);
    expect(open.position.distanceTo(last.position)).toBeLessThan(1e-6);
    expect(open.quaternion.angleTo(last.quaternion)).toBeLessThan(1e-6);
  });

  it("leaves the opening behind seat alone", () => {
    const pose = behindPose(createRack(), 0);
    expect(pose.position.y).toBeCloseTo(0.86, 5);
    expect(pose.position.x).toBeLessThan(-1.7);
  });

  it("keeps the behind seat clear of the rail furniture when the cue is frozen", () => {
    const table = createRack();
    const cue = table.balls.find((ball) => ball.id === 0);
    if (!cue) throw new Error("cue");
    const seats = [
      { x: 0.1, y: CENTER_MAX_Y, aim: -Math.PI / 2 },
      { x: -0.2, y: -CENTER_MAX_Y, aim: Math.PI / 2 },
      { x: CENTER_MAX_X, y: 0, aim: Math.PI },
      { x: -CENTER_MAX_X, y: 0, aim: 0 },
    ];
    for (const seat of seats) {
      cue.x = seat.x;
      cue.y = seat.y;
      const pose = behindPose(table, seat.aim);
      expect(Math.abs(pose.position.z)).toBeLessThanOrEqual(HALF_WIDTH + RAIL_THICKNESS + 0.22 + 1e-6);
      expect(pose.position.x).toBeLessThanOrEqual(HALF_LENGTH + RAIL_THICKNESS + 0.18 + 1e-6);
      expect(pose.position.x).toBeGreaterThanOrEqual(-(HALF_LENGTH + RAIL_THICKNESS + 0.78) - 1e-6);
      expect(pose.position.y).toBeGreaterThanOrEqual(seat.x < 0 && Math.abs(seat.y) < 0.2 ? 1.42 : 1.85);
    }
  });

  it("reports a lamp that hangs between the camera and the cloth", () => {
    const camera = new THREE.PerspectiveCamera(40, 1, 0.05, 30);
    fitTopCamera(camera, { width: 390, height: 844 }, { top: 168, right: 8, bottom: 176, left: 8 });
    // A shade dropped onto the cloth line is the portrait bug.
    const blocked = lampBlocksTable(camera, {
      x: 0,
      y: 0.4,
      z: 0,
      radius: 0.2,
      cordTop: 1.2,
      cordRadius: 0.03,
    });
    expect(blocked).toBe(true);
  });
});
