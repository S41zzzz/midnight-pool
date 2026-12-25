import * as THREE from "three";
import { HALF_LENGTH, HALF_WIDTH } from "../physics/table";

/** Outer rail thickness, metres. Shared with the table mesh so framing matches the model. */
export const RAIL_THICKNESS = 0.1;

/** How far pocket leather sticks past the rail, metres. */
export const POCKET_OVERHANG = 0.035;

export const TABLE_OUTER_HALF_LENGTH = HALF_LENGTH + RAIL_THICKNESS + POCKET_OVERHANG;
export const TABLE_OUTER_HALF_WIDTH = HALF_WIDTH + RAIL_THICKNESS + POCKET_OVERHANG;

const RAIL_TOP = 0.062;
const FIT_MARGIN_PX = 10;

export interface PlayfieldInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface ViewportSize {
  width: number;
  height: number;
}

export interface ScreenRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface LampVolume {
  x: number;
  y: number;
  z: number;
  radius: number;
  cordTop: number;
  cordRadius: number;
}

export interface FrameResult {
  portrait: boolean;
  free: ScreenRect;
  table: ScreenRect;
  tableInside: boolean;
  lampClear: boolean;
}

/** Corners of the rails and pocket leather, including rail height. */
export function tableOutlinePoints(): THREE.Vector3[] {
  const xs = [-TABLE_OUTER_HALF_LENGTH, TABLE_OUTER_HALF_LENGTH];
  const zs = [-TABLE_OUTER_HALF_WIDTH, TABLE_OUTER_HALF_WIDTH];
  const points: THREE.Vector3[] = [];
  for (const x of xs) {
    for (const z of zs) {
      points.push(new THREE.Vector3(x, 0, z));
      points.push(new THREE.Vector3(x, RAIL_TOP, z));
    }
  }
  // Mid-rail sights, so a bowed projection cannot hide a pocket between corners.
  points.push(new THREE.Vector3(0, RAIL_TOP, TABLE_OUTER_HALF_WIDTH));
  points.push(new THREE.Vector3(0, RAIL_TOP, -TABLE_OUTER_HALF_WIDTH));
  points.push(new THREE.Vector3(TABLE_OUTER_HALF_LENGTH, RAIL_TOP, 0));
  points.push(new THREE.Vector3(-TABLE_OUTER_HALF_LENGTH, RAIL_TOP, 0));
  // Leave room for the cue behind the head rail.
  points.push(new THREE.Vector3(-TABLE_OUTER_HALF_LENGTH - 0.78, 0.03, 0));
  return points;
}

/** Rails and pockets only. The cue-clearance point sits behind a low camera and must not drive framing. */
export function tableBodyPoints(): THREE.Vector3[] {
  return tableOutlinePoints().slice(0, -1);
}

export function freeRect(viewport: ViewportSize, insets: PlayfieldInsets): ScreenRect {
  return {
    left: insets.left + FIT_MARGIN_PX,
    top: insets.top + FIT_MARGIN_PX,
    right: viewport.width - insets.right - FIT_MARGIN_PX,
    bottom: viewport.height - insets.bottom - FIT_MARGIN_PX,
  };
}

function projectPoint(
  camera: THREE.PerspectiveCamera,
  point: THREE.Vector3,
  viewport: ViewportSize,
): { x: number; y: number } {
  const projected = point.clone().project(camera);
  return {
    x: (projected.x * 0.5 + 0.5) * viewport.width,
    y: (-projected.y * 0.5 + 0.5) * viewport.height,
  };
}

export function projectTable(
  camera: THREE.PerspectiveCamera,
  viewport: ViewportSize,
  points: THREE.Vector3[] = tableOutlinePoints(),
): ScreenRect {
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const point of points) {
    const screen = projectPoint(camera, point, viewport);
    left = Math.min(left, screen.x);
    top = Math.min(top, screen.y);
    right = Math.max(right, screen.x);
    bottom = Math.max(bottom, screen.y);
  }
  return { left, top, right, bottom };
}

export function rectInside(inner: ScreenRect, outer: ScreenRect): boolean {
  return (
    inner.left >= outer.left - 0.5 &&
    inner.top >= outer.top - 0.5 &&
    inner.right <= outer.right + 0.5 &&
    inner.bottom <= outer.bottom + 0.5
  );
}

function placeCamera(
  camera: THREE.PerspectiveCamera,
  target: THREE.Vector3,
  portrait: boolean,
  elevation: number,
  distance: number,
): void {
  const horizontal = Math.cos(elevation) * distance;
  const height = Math.sin(elevation) * distance;
  if (portrait) {
    camera.up.set(1, 0, 0);
    camera.position.set(target.x - horizontal, target.y + height, target.z);
  } else {
    camera.up.set(0, 1, 0);
    camera.position.set(target.x, target.y + height, target.z + horizontal);
  }
  camera.lookAt(target);
  camera.updateMatrixWorld(true);
  camera.updateProjectionMatrix();
}

function tableFits(
  camera: THREE.PerspectiveCamera,
  viewport: ViewportSize,
  free: ScreenRect,
): boolean {
  const box = projectTable(camera, viewport);
  const width = free.right - free.left;
  const height = free.bottom - free.top;
  return (
    box.right - box.left <= width &&
    box.bottom - box.top <= height &&
    Number.isFinite(box.left)
  );
}

/**
 * Pull the camera back until the whole table fits in the free rectangle,
 * then slide the view so the table sits in the middle of that rectangle
 * rather than the middle of the canvas.
 */
export function fitTableCamera(
  camera: THREE.PerspectiveCamera,
  viewport: ViewportSize,
  insets: PlayfieldInsets,
  _finalBall: boolean,
): FrameResult {
  const portrait = viewport.height > viewport.width;
  const free = freeRect(viewport, insets);
  camera.aspect = viewport.width / Math.max(1, viewport.height);
  camera.fov = portrait ? 46 : 40;
  camera.near = 0.05;
  camera.far = 30;

  // Keep the same camera on the last ball. Raising it mid-shot hid the lamp,
  // jumped the table, and turned the near rail into a white specular band.
  const elevation = portrait ? 0.9 : 0.78;
  const target = new THREE.Vector3(0, 0.02, 0);

  let low = 1.2;
  let high = 16;
  for (let i = 0; i < 22; i++) {
    const mid = (low + high) / 2;
    placeCamera(camera, target, portrait, elevation, mid);
    if (tableFits(camera, viewport, free)) high = mid;
    else low = mid;
  }
  placeCamera(camera, target, portrait, elevation, high);

  const freeCenterX = (free.left + free.right) / 2;
  const freeCenterY = (free.top + free.bottom) / 2;
  for (let i = 0; i < 10; i++) {
    const box = projectTable(camera, viewport);
    const dx = freeCenterX - (box.left + box.right) / 2;
    const dy = freeCenterY - (box.top + box.bottom) / 2;
    if (Math.abs(dx) < 0.4 && Math.abs(dy) < 0.4) break;

    const distance = camera.position.distanceTo(target);
    const worldPerPixel =
      (2 * distance * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) /
      Math.max(1, viewport.height);
    const right = new THREE.Vector3();
    const up = new THREE.Vector3();
    const forward = new THREE.Vector3();
    camera.matrixWorld.extractBasis(right, up, forward);
    // Moving the camera right shifts the table left on screen.
    const shift = right
      .multiplyScalar(-dx * worldPerPixel)
      .add(up.multiplyScalar(dy * worldPerPixel));
    camera.position.add(shift);
    target.add(shift);
    camera.lookAt(target);
    camera.updateMatrixWorld(true);
  }

  // A pan can push a corner out. Ease back until the outline is clear again.
  if (!rectInside(projectTable(camera, viewport), free)) {
    let distance = camera.position.distanceTo(target);
    for (let i = 0; i < 12; i++) {
      distance *= 1.03;
      const offset = camera.position.clone().sub(target).normalize().multiplyScalar(distance);
      camera.position.copy(target).add(offset);
      camera.lookAt(target);
      camera.updateMatrixWorld(true);
      if (rectInside(projectTable(camera, viewport), free)) break;
    }
  }

  const table = projectTable(camera, viewport);
  return {
    portrait,
    free,
    table,
    tableInside: rectInside(table, free),
    lampClear: true,
  };
}

function segmentHitsSphere(
  start: THREE.Vector3,
  end: THREE.Vector3,
  center: THREE.Vector3,
  radius: number,
): boolean {
  const direction = end.clone().sub(start);
  const offset = start.clone().sub(center);
  const a = direction.dot(direction);
  const b = 2 * offset.dot(direction);
  const c = offset.dot(offset) - radius * radius;
  const discriminant = b * b - 4 * a * c;
  if (discriminant < 0 || a < 1e-8) return false;
  const root = Math.sqrt(discriminant);
  const t1 = (-b - root) / (2 * a);
  const t2 = (-b + root) / (2 * a);
  const hits = (t: number) => t > 0.01 && t < 0.985;
  return hits(t1) || hits(t2) || (t1 < 0.01 && t2 > 0.985);
}

/** True when the shade or cord lies on a sight line from the camera to the cloth. */
export function lampBlocksTable(camera: THREE.PerspectiveCamera, lamp: LampVolume): boolean {
  const shade = new THREE.Vector3(lamp.x, lamp.y, lamp.z);
  const samples: THREE.Vector3[] = [];
  for (let ix = -2; ix <= 2; ix++) {
    for (let iz = -2; iz <= 2; iz++) {
      samples.push(
        new THREE.Vector3((ix / 2) * HALF_LENGTH, 0.01, (iz / 2) * HALF_WIDTH),
      );
    }
  }
  for (const sample of samples) {
    if (segmentHitsSphere(camera.position, sample, shade, lamp.radius)) return true;
    const cordSteps = 6;
    for (let step = 0; step <= cordSteps; step++) {
      const y = lamp.y + ((lamp.cordTop - lamp.y) * step) / cordSteps;
      const cord = new THREE.Vector3(lamp.x, y, lamp.z);
      if (segmentHitsSphere(camera.position, sample, cord, lamp.cordRadius)) return true;
    }
  }
  return false;
}

export interface LampPose {
  x: number;
  y: number;
  z: number;
}

function shadeScreenBox(
  camera: THREE.PerspectiveCamera,
  pose: LampPose,
  radius: number,
  viewport: ViewportSize,
): ScreenRect {
  const corners = [
    new THREE.Vector3(pose.x - radius, pose.y, pose.z),
    new THREE.Vector3(pose.x + radius, pose.y, pose.z),
    new THREE.Vector3(pose.x, pose.y + radius, pose.z),
    new THREE.Vector3(pose.x, pose.y - radius, pose.z),
    new THREE.Vector3(pose.x, pose.y, pose.z - radius),
    new THREE.Vector3(pose.x, pose.y, pose.z + radius),
  ];
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const corner of corners) {
    const screen = projectPoint(camera, corner, viewport);
    left = Math.min(left, screen.x);
    top = Math.min(top, screen.y);
    right = Math.max(right, screen.x);
    bottom = Math.max(bottom, screen.y);
  }
  return { left, top, right, bottom };
}

function overlaps(a: ScreenRect, b: ScreenRect): boolean {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

/**
 * Hang the lamp where it can be seen in the dark margin and never crosses
 * a sight line to the cloth or the table's screen area.
 */
export function placeLamp(
  camera: THREE.PerspectiveCamera,
  viewport: ViewportSize,
  table: ScreenRect,
  portrait: boolean,
  radius: number,
  cordRadius: number,
  chromeBottom: number,
): LampPose | null {
  const offsets = portrait
    ? [0, 0.3, 0.6, 0.9, 1.2, 1.5]
    : [0, -0.3, -0.6, -0.9, -1.2, -1.5];

  for (const offset of offsets) {
    for (let y = 0.45; y <= 2.4; y += 0.05) {
      const pose: LampPose = portrait ? { x: offset, y, z: 0 } : { x: 0, y, z: offset };
      const volume: LampVolume = {
        ...pose,
        radius,
        cordTop: y + 0.7,
        cordRadius,
      };
      if (lampBlocksTable(camera, volume)) continue;
      const shade = shadeScreenBox(camera, pose, radius, viewport);
      const fitsGap =
        shade.top >= chromeBottom + 2 &&
        shade.bottom <= table.top - 2 &&
        shade.left >= 4 &&
        shade.right <= viewport.width - 4 &&
        !overlaps(shade, table);
      if (fitsGap) return pose;
    }
  }
  return null;
}
