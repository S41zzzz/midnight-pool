import * as THREE from "three";
import { BALL_RADIUS, TABLE_LENGTH, TABLE_WIDTH } from "../physics/constants";
import { HALF_LENGTH, HALF_WIDTH, pockets } from "../physics/table";
import type { Ball, TableState } from "../physics/types";
import {
  RAIL_THICKNESS,
  fitTopCamera,
  freeRect,
  lampBlocksTable,
  placeLamp,
  projectTable,
  rectInside,
  tableBodyPoints,
  type FrameResult,
  type PlayfieldInsets,
} from "./framing";
import { desiredBehindPose, easePose, keepSeatClear, type CameraPose } from "./broadcast";
import { BarRoom } from "./bar";
import type { AimGuide } from "../game/aimGuide";
import { makeBallMaterial, makeBallTexture, makeClothTexture, makeEnvironment, makeWoodTexture } from "./textures";

export interface PathLine {
  id: number;
  points: { x: number; y: number }[];
}

export type CameraMode = "behind" | "top";

export interface ViewState {
  aimAngle: number;
  showCue: boolean;
  showAim: boolean;
  paths: PathLine[];
  ghost: { x: number; y: number } | null;
  finalBall: boolean;
  reducedMotion: boolean;
  cameraMode: CameraMode;
  aimLocked: boolean;
  computerTurn: boolean;
  shotActive: boolean;
  cuePull: number;
  guide: AimGuide | null;
  legalIds: number[];
  markLegal: boolean;
}

interface BallView {
  mesh: THREE.Mesh;
  blob: THREE.Mesh;
  ring: THREE.Mesh;
  drop: number;
  oriented: boolean;
}

function projectLampShade(
  camera: THREE.PerspectiveCamera,
  lamp: { x: number; y: number; z: number },
  radius: number,
  viewport: { width: number; height: number },
): { left: number; top: number; right: number; bottom: number } {
  const corners = [
    new THREE.Vector3(lamp.x - radius, lamp.y, lamp.z),
    new THREE.Vector3(lamp.x + radius, lamp.y, lamp.z),
    new THREE.Vector3(lamp.x, lamp.y + radius, lamp.z),
    new THREE.Vector3(lamp.x, lamp.y - radius, lamp.z),
    new THREE.Vector3(lamp.x, lamp.y, lamp.z - radius),
    new THREE.Vector3(lamp.x, lamp.y, lamp.z + radius),
  ];
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const corner of corners) {
    const projected = corner.project(camera);
    const x = (projected.x * 0.5 + 0.5) * viewport.width;
    const y = (-projected.y * 0.5 + 0.5) * viewport.height;
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x);
    bottom = Math.max(bottom, y);
  }
  return { left, top, right, bottom };
}

const PATH_COLORS = ["#f4efe6", "#f0c431", "#7eb6ff", "#ff8d84", "#d7b4f0", "#ffc089"];

function makeDashTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 32;
  canvas.height = 4;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2D canvas is unavailable.");
  ctx.clearRect(0, 0, 32, 4);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, 18, 4);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}
const RAIL_HEIGHT = 0.058;
const LAMP_RADIUS = 0.2;
const CORD_RADIUS = 0.018;

export class PoolScene {
  readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly balls = new Map<number, BallView>();
  private readonly cue = new THREE.Group();
  private readonly aimLine: THREE.Mesh;
  private readonly aimDash: THREE.CanvasTexture;
  private readonly objectLine: THREE.Mesh;
  private readonly ghostRing: THREE.Mesh;
  private readonly pathGroup = new THREE.Group();
  private readonly overlay = new THREE.Scene();
  private readonly overlayPaths = new THREE.Group();
  private readonly bar: BarRoom;
  private readonly ghost: THREE.Mesh;
  private readonly canvas: HTMLCanvasElement;
  private readonly quality: "high" | "low";
  private facedMode: CameraMode | null = null;
  private wasShot = false;
  private readonly lampFixture = new THREE.Group();
  private readonly lampLight: THREE.SpotLight;
  private insets: PlayfieldInsets = { top: 96, right: 8, bottom: 120, left: 8 };
  private frame: FrameResult | null = null;
  private pose: CameraPose | null = null;
  private topKey = "";
  private lastTable: TableState | null = null;
  private viewOffsetX = 0;
  private viewOffsetY = 0;
  private readonly scratch = new THREE.Vector3();
  private readonly debugFrame = new URLSearchParams(window.location.search).get("e2e") === "1";

  constructor(canvas: HTMLCanvasElement, quality: "high" | "low") {
    this.canvas = canvas;
    this.quality = quality;
    this.bar = new BarRoom(quality);
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: this.quality === "high",
      alpha: false,
      powerPreference: "high-performance",
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.BasicShadowMap;
    // Phones stay a bit softer so a slowed device can keep the table moving.
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.quality === "high" ? 2 : 1.25));

    this.camera = new THREE.PerspectiveCamera(42, 1, 0.05, 30);
    this.scene.background = new THREE.Color("#0c0608");
    this.scene.environment = makeEnvironment(this.renderer);
    // Keep the fitted table in front of the fog. Portrait sits about 6.6 m
    // back, so a nearer fog start muddies the cloth on a phone held upright.
    this.scene.fog = new THREE.Fog("#14080c", 8.4, 14.2);

    this.lampLight = this.buildRoom();
    this.scene.add(this.bar.group);
    this.buildTable();
    this.buildBalls();
    this.buildCue();

    this.aimLine = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 0.028),
      new THREE.MeshBasicMaterial({ color: "#fff6d2", depthTest: false, transparent: true }),
    );
    this.aimDash = makeDashTexture();
    this.aimLine.rotation.x = -Math.PI / 2;
    this.aimLine.visible = false;
    this.overlay.add(this.aimLine);
    this.objectLine = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 0.022),
      new THREE.MeshBasicMaterial({ color: "#ffe7a8", depthTest: false }),
    );
    this.objectLine.rotation.x = -Math.PI / 2;
    this.objectLine.visible = false;
    this.overlay.add(this.objectLine);
    this.ghostRing = new THREE.Mesh(
      new THREE.RingGeometry(BALL_RADIUS * 0.92, BALL_RADIUS * 1.22, 32),
      new THREE.MeshBasicMaterial({
        color: "#fff6d2",
        side: THREE.DoubleSide,
        depthTest: false,
        transparent: true,
        opacity: 0.92,
      }),
    );
    this.ghostRing.rotation.x = -Math.PI / 2;
    this.ghostRing.visible = false;
    this.overlay.add(this.ghostRing);
    this.overlay.add(this.overlayPaths);
    this.scene.add(this.pathGroup);

    this.ghost = new THREE.Mesh(
      new THREE.SphereGeometry(BALL_RADIUS, 24, 16),
      new THREE.MeshStandardMaterial({
        color: "#f4f1ea",
        transparent: true,
        opacity: 0.45,
        roughness: 0.3,
      }),
    );
    this.ghost.visible = false;
    this.scene.add(this.ghost);

    this.resize();
  }

  setPlayfield(insets: PlayfieldInsets): void {
    // Store the free area only. The top view reframes when this area changes.
    this.insets = insets;
  }

  layoutReport(): FrameResult | null {
    return this.frame;
  }

  resetOrientations(): void {
    for (const view of this.balls.values()) view.oriented = false;
  }

  private buildRoom(): THREE.SpotLight {
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(18, 18),
      new THREE.MeshStandardMaterial({ color: "#140c0e", roughness: 0.94 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.82;
    floor.receiveShadow = true;
    this.scene.add(floor);

    const hemi = new THREE.HemisphereLight("#3a2428", "#080406", 0.1);
    this.scene.add(hemi);

    // Warm cone over the bed only. The room stays dim; the cloth and rails
    // catch the pool of light from the overhead shades.
    const lamp = new THREE.SpotLight("#ffd09a", 46, 7.2, 0.58, 0.82, 2);
    lamp.position.set(0, 2.45, 0);
    lamp.target.position.set(0, 0, 0);
    lamp.castShadow = true;
    const shadowSize = this.quality === "high" ? 1024 : 256;
    lamp.shadow.mapSize.set(shadowSize, shadowSize);
    lamp.shadow.bias = -0.00035;
    lamp.shadow.radius = this.quality === "high" ? 5 : 3;
    lamp.shadow.camera.near = 0.4;
    lamp.shadow.camera.far = 8;
    lamp.shadow.camera.layers.enable(2);
    this.scene.add(lamp);
    this.scene.add(lamp.target);

    const fill = new THREE.PointLight("#c4a090", 0.16, 5);
    fill.position.set(-1.15, 1.55, 1.15);
    this.scene.add(fill);

    const metal = new THREE.MeshBasicMaterial({ color: "#1a1614", fog: false });
    const inner = new THREE.MeshBasicMaterial({ color: "#c4a060", side: THREE.DoubleSide, fog: false });
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.025, 0.04), metal);
    bar.position.y = 0.08;
    this.lampFixture.add(bar);
    for (const x of [-0.28, 0, 0.28]) {
      const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.13, 0.11, 14, 1, true), metal);
      shade.position.set(x, 0.01, 0);
      const lining = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.118, 0.1, 14, 1, true), inner);
      lining.position.set(x, 0.005, 0);
      const rim = new THREE.Mesh(
        new THREE.TorusGeometry(0.13, 0.008, 6, 16),
        new THREE.MeshBasicMaterial({ color: "#2a2420", fog: false }),
      );
      rim.rotation.x = Math.PI / 2;
      rim.position.set(x, -0.045, 0);
      const bulb = new THREE.Mesh(
        new THREE.SphereGeometry(0.035, 8, 6),
        new THREE.MeshBasicMaterial({ color: "#fff1c4", fog: false }),
      );
      bulb.position.set(x, -0.06, 0);
      const glow = new THREE.Mesh(
        new THREE.SphereGeometry(0.08, 10, 8),
        new THREE.MeshBasicMaterial({ color: "#ffe7a8", transparent: true, opacity: 0.55, depthWrite: false, fog: false }),
      );
      glow.position.set(x, -0.07, 0);
      this.lampFixture.add(shade, lining, rim, bulb, glow);
    }
    const cone = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.55, 0.48, 16, 1, true),
      new THREE.MeshBasicMaterial({
        color: "#ffe7a8",
        transparent: true,
        opacity: 0.06,
        depthWrite: false,
        side: THREE.DoubleSide,
        fog: false,
      }),
    );
    cone.position.y = -0.3;
    const cord = new THREE.Mesh(
      new THREE.CylinderGeometry(0.008, 0.008, 0.32, 6),
      new THREE.MeshBasicMaterial({ color: "#1a1412", fog: false }),
    );
    cord.position.y = 0.24;
    this.lampFixture.add(cone, cord);
    this.scene.add(this.lampFixture);

    return lamp;
  }

  private buildTable(): void {
    const cloth = new THREE.Mesh(
      new THREE.PlaneGeometry(TABLE_LENGTH, TABLE_WIDTH),
      new THREE.MeshStandardMaterial({
        map: makeClothTexture(),
        color: "#ffffff",
        roughness: 0.92,
        metalness: 0,
      }),
    );
    cloth.rotation.x = -Math.PI / 2;
    cloth.receiveShadow = true;
    this.scene.add(cloth);

    // The portrait camera looks down the head rail. A bright clearcoat on that
    // top face turns the near rail into a pale band, so the rails stay a duller
    // polish than the balls.
    const wood = new THREE.MeshBasicMaterial({
      map: makeWoodTexture(),
      color: "#1a1618",
    });
    const cushion = new THREE.MeshStandardMaterial({
      color: "#3a1018",
      roughness: 0.62,
      metalness: 0.02,
    });
    const cushionNose = new THREE.MeshStandardMaterial({
      color: "#5a1c26",
      roughness: 0.48,
    });

    const railH = RAIL_HEIGHT;
    const railT = RAIL_THICKNESS;
    const cornerGap = 0.1;
    const sideGap = 0.078;

    const addRail = (length: number, alongX: boolean, x: number, z: number) => {
      const geometry = alongX
        ? new THREE.BoxGeometry(length, railH, railT)
        : new THREE.BoxGeometry(railT, railH, length);
      const rail = new THREE.Mesh(geometry, wood);
      rail.position.set(x, railH / 2, z);
      rail.castShadow = true;
      rail.receiveShadow = false;
      this.scene.add(rail);
      const bevel = new THREE.Mesh(
        alongX
          ? new THREE.BoxGeometry(length, 0.006, railT * 0.16)
          : new THREE.BoxGeometry(railT * 0.16, 0.006, length),
        new THREE.MeshBasicMaterial({ color: "#6a5438" }),
      );
      bevel.position.set(x, railH + 0.002, z);
      bevel.receiveShadow = true;
      this.scene.add(bevel);
    };

    const longPiece = HALF_LENGTH - cornerGap - sideGap;
    const longCenter = sideGap + longPiece / 2;
    for (const sign of [-1, 1]) {
      const z = sign * (HALF_WIDTH + railT / 2);
      addRail(longPiece, true, -longCenter, z);
      addRail(longPiece, true, longCenter, z);
    }
    const shortPiece = TABLE_WIDTH - cornerGap * 2;
    for (const sign of [-1, 1]) {
      addRail(shortPiece, false, sign * (HALF_LENGTH + railT / 2), 0);
    }

    const addCushion = (length: number, alongX: boolean, x: number, z: number) => {
      const body = new THREE.Mesh(
        alongX
          ? new THREE.BoxGeometry(length, 0.036, 0.034)
          : new THREE.BoxGeometry(0.034, 0.036, length),
        cushion,
      );
      body.position.set(x, 0.028, z);
      body.castShadow = true;
      body.receiveShadow = true;
      this.scene.add(body);
      const nose = new THREE.Mesh(
        alongX
          ? new THREE.CylinderGeometry(0.012, 0.012, length, 10)
          : new THREE.CylinderGeometry(0.012, 0.012, length, 10),
        cushionNose,
      );
      if (alongX) nose.rotation.z = Math.PI / 2;
      else nose.rotation.x = Math.PI / 2;
      nose.position.set(x, 0.03, z);
      this.scene.add(nose);
    };

    const cushionInset = 0.012;
    for (const sign of [-1, 1]) {
      const z = sign * (HALF_WIDTH - cushionInset);
      addCushion(longPiece - 0.02, true, -longCenter, z);
      addCushion(longPiece - 0.02, true, longCenter, z);
      addCushion(shortPiece - 0.04, false, sign * (HALF_LENGTH - cushionInset), 0);
    }

    const apron = new THREE.Mesh(
      new THREE.BoxGeometry(
        TABLE_LENGTH + railT * 2 + 0.06,
        0.62,
        TABLE_WIDTH + railT * 2 + 0.06,
      ),
      new THREE.MeshStandardMaterial({ color: "#0c0a0b", roughness: 0.78 }),
    );
    apron.position.y = -0.36;
    apron.receiveShadow = true;
    this.scene.add(apron);

    const leather = new THREE.MeshStandardMaterial({ color: "#1a1012", roughness: 0.7 });
    const iron = new THREE.MeshStandardMaterial({ color: "#8a6840", roughness: 0.36, metalness: 0.58 });
    const holeMat = new THREE.MeshStandardMaterial({ color: "#030202", roughness: 0.96 });
    for (const pocket of pockets()) {
      const cavity = new THREE.Mesh(new THREE.CylinderGeometry(0.074, 0.05, 0.1, 20), holeMat);
      cavity.position.set(pocket.x, -0.02, pocket.y);
      this.scene.add(cavity);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.016, 8, 22), leather);
      rim.rotation.x = Math.PI / 2;
      rim.position.set(pocket.x, 0.018, pocket.y);
      this.scene.add(rim);
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.005, 6, 22), iron);
      band.rotation.x = Math.PI / 2;
      band.position.set(pocket.x, 0.028, pocket.y);
      this.scene.add(band);
      const hole = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.03, 0.16, 22), holeMat);
      hole.position.set(pocket.x, -0.04, pocket.y);
      this.scene.add(hole);
    }

    const sightMat = new THREE.MeshStandardMaterial({
      color: "#8a7048",
      roughness: 0.32,
      metalness: 0.55,
    });
    const sightRim = new THREE.MeshStandardMaterial({
      color: "#3a2a1c",
      roughness: 0.42,
      metalness: 0.4,
    });
    for (let i = -3; i <= 3; i++) {
      if (i === 0) continue;
      for (const sign of [-1, 1]) {
        const x = (i * TABLE_LENGTH) / 8;
        const z = sign * (HALF_WIDTH + railT / 2);
        const rim = new THREE.Mesh(new THREE.CircleGeometry(0.016, 4), sightRim);
        rim.rotation.x = -Math.PI / 2;
        rim.rotation.z = Math.PI / 4;
        rim.position.set(x, railH + 0.0012, z);
        this.scene.add(rim);
        const sight = new THREE.Mesh(new THREE.CircleGeometry(0.011, 4), sightMat);
        sight.rotation.x = -Math.PI / 2;
        sight.rotation.z = Math.PI / 4;
        sight.position.set(x, railH + 0.002, z);
        this.scene.add(sight);
      }
    }
    for (const sign of [-1, 1]) {
      for (const along of [-0.28, 0.28]) {
        const x = sign * (HALF_LENGTH + railT / 2);
        const rim = new THREE.Mesh(new THREE.CircleGeometry(0.016, 4), sightRim);
        rim.rotation.x = -Math.PI / 2;
        rim.rotation.z = Math.PI / 4;
        rim.position.set(x, railH + 0.0012, along);
        this.scene.add(rim);
        const sight = new THREE.Mesh(new THREE.CircleGeometry(0.011, 4), sightMat);
        sight.rotation.x = -Math.PI / 2;
        sight.rotation.z = Math.PI / 4;
        sight.position.set(x, railH + 0.002, along);
        this.scene.add(sight);
      }
    }

    const mark = new THREE.MeshBasicMaterial({ color: "#e8d4c4" });
    const head = new THREE.Mesh(new THREE.PlaneGeometry(0.004, TABLE_WIDTH - 0.04), mark);
    head.rotation.x = -Math.PI / 2;
    head.position.set(-TABLE_LENGTH / 4, 0.0015, 0);
    this.scene.add(head);
    const foot = new THREE.Mesh(new THREE.CircleGeometry(0.008, 16), mark);
    foot.rotation.x = -Math.PI / 2;
    foot.position.set(TABLE_LENGTH / 4, 0.0016, 0);
    this.scene.add(foot);
  }

  private buildBalls(): void {
    const segments = this.quality === "high" ? 36 : 28;
    const rings = this.quality === "high" ? 24 : 18;
    const mapWidth = 256;
    for (let id = 0; id <= 15; id++) {
      const material = makeBallMaterial(makeBallTexture(id, mapWidth));
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(BALL_RADIUS, segments, rings), material);
      mesh.castShadow = true;
      const blob = new THREE.Mesh(
        new THREE.CircleGeometry(BALL_RADIUS * 1.2, 16),
        new THREE.MeshBasicMaterial({ color: "#12080a", transparent: true, opacity: 0.42, depthWrite: false, fog: false }),
      );
      blob.rotation.x = -Math.PI / 2;
      blob.position.y = 0.002;
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(BALL_RADIUS * 1.42, BALL_RADIUS * 1.58, 28),
        new THREE.MeshBasicMaterial({ color: "#f4efe4", side: THREE.DoubleSide, transparent: true, opacity: 0.42, depthWrite: false }),
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.003;
      ring.visible = false;
      this.scene.add(blob);
      this.scene.add(ring);
      this.scene.add(mesh);
      this.balls.set(id, { mesh, blob, ring, drop: 0, oriented: false });
    }
  }

  private buildCue(): void {
    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.008, 0.012, 0.46, 8),
      new THREE.MeshBasicMaterial({ color: "#161214" }),
    );
    shaft.rotation.z = Math.PI / 2;
    shaft.position.x = -0.31;
    const collar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0125, 0.0125, 0.028, 10),
      new THREE.MeshBasicMaterial({ color: "#8a6840" }),
    );
    collar.rotation.z = Math.PI / 2;
    collar.position.x = -0.545;
    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0128, 0.0128, 0.012, 10),
      new THREE.MeshBasicMaterial({ color: "#7a2030" }),
    );
    band.rotation.z = Math.PI / 2;
    band.position.x = -0.568;
    const butt = new THREE.Mesh(
      new THREE.CylinderGeometry(0.011, 0.013, 0.18, 12),
      new THREE.MeshBasicMaterial({ color: "#0e0c0d" }),
    );
    butt.rotation.z = Math.PI / 2;
    butt.position.x = -0.66;
    this.cue.add(shaft, collar, band, butt);
    this.cue.visible = false;
    this.scene.add(this.cue);
  }

  resize(): void {
    const width = this.canvas.clientWidth || window.innerWidth;
    const height = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(width, height, false);
    this.frameView(false);
  }

  private frameView(_finalBall: boolean): void {
    this.applyTopCamera();
  }

  /** Straight-down view. Recomputed only when the canvas or the free area changes. */
  private applyTopCamera(): void {
    const width = this.canvas.clientWidth || window.innerWidth;
    const height = this.canvas.clientHeight || window.innerHeight;
    const key = [width, height, this.insets.top, this.insets.right, this.insets.bottom, this.insets.left].join(",");
    if (this.frame && this.topKey === key && this.canvas.dataset.camera === "top") {
      this.camera.clearViewOffset();
      this.lampFixture.visible = false;
      this.lampLight.position.set(0, 2.25, 0);
      this.lampLight.target.position.set(0, 0, 0);
      return;
    }
    this.camera.clearViewOffset();
    const frame = fitTopCamera(this.camera, { width, height }, this.insets);
    this.lampFixture.visible = false;
    this.lampLight.position.set(0, 2.25, 0);
    this.lampLight.target.position.set(0, 0, 0);
    frame.lampClear = true;
    this.frame = frame;
    this.topKey = key;
    this.pose = null;
    this.canvas.dataset.tableInside = frame.tableInside ? "true" : "false";
    this.canvas.dataset.lampClear = "true";
    this.canvas.dataset.camera = "top";
    this.canvas.dataset.tableBox = [frame.table.left, frame.table.top, frame.table.right, frame.table.bottom]
      .map((value) => value.toFixed(1))
      .join(",");
    this.canvas.dataset.freeBox = [frame.free.left, frame.free.top, frame.free.right, frame.free.bottom]
      .map((value) => value.toFixed(1))
      .join(",");
    this.canvas.dataset.camPos = [this.camera.position.x, this.camera.position.y, this.camera.position.z]
      .map((value) => value.toFixed(2))
      .join(",");
  }

  /** Project a screen point onto the cloth. Returns physics coordinates. */
  clothPoint(clientX: number, clientY: number): { x: number; y: number } | null {
    const rect = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(ndc, this.camera);
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const hit = new THREE.Vector3();
    if (!raycaster.ray.intersectPlane(plane, hit)) return null;
    return { x: hit.x, y: hit.z };
  }

  sync(state: TableState, view: ViewState, dt: number): void {
    this.lastTable = state;
    if (view.cameraMode === "top") {
      this.applyTopCamera();
    } else if (view.aimLocked && this.pose) {
      this.holdBehindPose();
    } else {
      this.applyBehindCamera(state, view, dt);
    }

    if (this.facedMode !== view.cameraMode || (this.wasShot && !view.shotActive)) {
      for (const viewBall of this.balls.values()) viewBall.oriented = false;
      this.facedMode = view.cameraMode;
    }
    this.wasShot = view.shotActive;

    for (const ball of state.balls) {
      const viewBall = this.balls.get(ball.id);
      if (!viewBall) continue;
      if (ball.pocketed) {
        viewBall.drop = Math.min(1, viewBall.drop + dt * 2.4);
        const y = BALL_RADIUS - viewBall.drop * 0.16;
        viewBall.mesh.position.set(ball.x, y, ball.y);
        const shown = viewBall.drop < 1;
        viewBall.mesh.visible = shown;
        viewBall.blob.visible = shown;
        viewBall.ring.visible = false;
        viewBall.blob.position.set(ball.x, 0.002, ball.y);
      } else {
        viewBall.drop = 0;
        viewBall.mesh.visible = true;
        viewBall.blob.visible = true;
        viewBall.mesh.position.set(ball.x, BALL_RADIUS, ball.y);
        viewBall.blob.position.set(ball.x, 0.002, ball.y);
        viewBall.ring.position.set(ball.x, 0.003, ball.y);
        const marked = view.markLegal && view.legalIds.includes(ball.id);
        const targeted = view.guide?.targetId === ball.id;
        viewBall.ring.visible = marked || targeted;
        const ringMat = viewBall.ring.material;
        if (ringMat instanceof THREE.MeshBasicMaterial) {
          ringMat.color.set(targeted && view.guide && !view.guide.legal ? "#ff8a6a" : "#f4efe4");
        }
        if (!viewBall.oriented) {
          this.faceNumberToCamera(viewBall.mesh);
          viewBall.oriented = true;
        }
        this.spinMesh(viewBall.mesh, ball, dt);
      }
    }

    const cue = state.balls.find((ball) => ball.id === 0);
    if (cue && view.showCue && !cue.pocketed) {
      this.cue.visible = true;
      this.cue.position.set(cue.x, BALL_RADIUS, cue.y);
      this.cue.rotation.y = -view.aimAngle;
      this.cue.translateX(-view.cuePull * 0.16);
    } else {
      this.cue.visible = false;
    }

    if (cue && view.showAim && !cue.pocketed && view.guide) {
      const guide = view.guide;
      const dx = guide.endX - cue.x;
      const dy = guide.endY - cue.y;
      const full = Math.hypot(dx, dy);
      const start = BALL_RADIUS * 1.55;
      const length = Math.max(0.02, full - start);
      const dirX = full > 1e-6 ? dx / full : Math.cos(view.aimAngle);
      const dirY = full > 1e-6 ? dy / full : Math.sin(view.aimAngle);
      const mid = start + length * 0.5;
      this.aimLine.visible = true;
      this.aimLine.position.set(cue.x + dirX * mid, BALL_RADIUS + 0.004, cue.y + dirY * mid);
      this.aimLine.rotation.set(-Math.PI / 2, 0, -Math.atan2(dirY, dirX));
      this.aimLine.scale.set(length, guide.legal ? 1 : 0.7, 1);
      const lineMat = this.aimLine.material;
      if (lineMat instanceof THREE.MeshBasicMaterial) {
        lineMat.color.set(guide.legal ? "#fff6d2" : "#ff8a6a");
        lineMat.map = guide.legal ? null : this.aimDash;
        lineMat.needsUpdate = true;
        this.aimDash.repeat.set(Math.max(2, length / 0.08), 1);
      }
      const hitBall = guide.kind === "ball";
      this.ghostRing.visible = hitBall;
      if (hitBall) this.ghostRing.position.set(guide.endX, 0.004, guide.endY);
      this.objectLine.visible = hitBall;
      if (hitBall && guide.targetId !== null) {
        const target = state.balls.find((ball) => ball.id === guide.targetId);
        if (target) {
          const shotLength = 0.34;
          this.objectLine.position.set(
            target.x + guide.objectX * (BALL_RADIUS + shotLength * 0.5),
            BALL_RADIUS + 0.004,
            target.y + guide.objectY * (BALL_RADIUS + shotLength * 0.5),
          );
          this.objectLine.rotation.set(-Math.PI / 2, 0, -Math.atan2(guide.objectY, guide.objectX));
          this.objectLine.scale.set(shotLength, 1, 1);
        }
      }
    } else {
      this.aimLine.visible = false;
      this.objectLine.visible = false;
      this.ghostRing.visible = false;
    }

    this.ghost.visible = view.ghost !== null;
    if (view.ghost) this.ghost.position.set(view.ghost.x, BALL_RADIUS, view.ghost.y);

    this.bar.update(dt, view.cameraMode, view.reducedMotion);
    if (view.shotActive) this.lampFixture.visible = false;
    this.drawPaths(view.paths);
    this.camera.layers.set(0);
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.scene, this.camera);
    this.renderer.autoClear = false;
    this.renderer.clearDepth();
    this.renderer.render(this.overlay, this.camera);
    this.renderer.autoClear = true;
  }

  private applyBehindCamera(state: TableState, view: ViewState, dt: number): void {
    const width = this.canvas.clientWidth || window.innerWidth;
    const height = this.canvas.clientHeight || window.innerHeight;
    const portrait = height > width;
    this.camera.aspect = width / Math.max(1, height);
    this.camera.fov = portrait ? 52 : height < 520 ? 50 : 48;
    this.camera.near = 0.05;
    this.camera.far = 30;
    this.camera.up.set(0, 1, 0);

    const wanted = desiredBehindPose({
      table: state,
      aimAngle: view.aimAngle,
      shotActive: view.shotActive,
      cramped: height < 520,
    });
    if (!this.pose) this.pose = { position: wanted.position.clone(), target: wanted.target.clone() };
    this.pose = easePose(this.pose, wanted, dt, view.reducedMotion);

    this.camera.position.copy(this.pose.position);
    this.fitBehindFrame(state, width, height, this.pose.target);
    this.placeBehindLamp(width, height, portrait);
    this.markBehindFrame(width, height, view);
  }

  /** Hold the behind-ball pose while a finger is dragging to aim. */
  private holdBehindPose(): void {
    if (!this.pose) return;
    const width = this.canvas.clientWidth || window.innerWidth;
    const height = this.canvas.clientHeight || window.innerHeight;
    const portrait = height > width;
    this.camera.aspect = width / Math.max(1, height);
    this.camera.fov = portrait ? 52 : height < 520 ? 50 : 48;
    this.camera.near = 0.05;
    this.camera.far = 30;
    this.camera.up.set(0, 1, 0);
    this.camera.position.copy(this.pose.position);
    if (this.lastTable) this.fitBehindFrame(this.lastTable, width, height, this.pose.target);
    else {
      this.camera.lookAt(this.pose.target);
      this.camera.updateMatrixWorld(true);
      this.camera.updateProjectionMatrix();
      this.shiftIntoPlayfield(width, height);
    }
    this.placeBehindLamp(width, height, portrait);
    this.canvas.dataset.camera = "behind";
  }

  /**
   * Keep the behind seat, then pull back only when a near ball would sit under
   * the controls or the cue ball would leave the free area. Sliding the view
   * alone cannot show both when the cue is already against the scoreboard.
   */
  private fitBehindFrame(state: TableState, width: number, height: number, target: THREE.Vector3): void {
    const cue = state.balls.find((ball) => ball.id === 0 && !ball.pocketed);
    const start = this.camera.position.clone();
    for (let step = 0; step < 5; step++) {
      if (cue) keepSeatClear(this.camera.position, cue);
      this.camera.lookAt(target);
      this.camera.updateMatrixWorld(true);
      this.camera.updateProjectionMatrix();
      this.shiftIntoPlayfield(width, height);
      this.keepCueInFreeArea(state, width, height);
      if (this.behindFrameClear(state, width, height)) return;
      if (!cue) return;
      if (this.camera.position.distanceTo(start) >= 0.48) break;
      const awayX = this.camera.position.x - cue.x;
      const awayZ = this.camera.position.z - cue.y;
      const span = Math.hypot(awayX, awayZ);
      if (span < 1e-4) break;
      // Stay at the seat height. Rising pulls the camera into the lamp.
      this.camera.position.x += (awayX / span) * 0.1;
      this.camera.position.z += (awayZ / span) * 0.1;
      if (cue) keepSeatClear(this.camera.position, cue);
    }
    this.camera.lookAt(target);
    this.camera.updateMatrixWorld(true);
    this.camera.updateProjectionMatrix();
    if (cue) keepSeatClear(this.camera.position, cue);
    this.camera.lookAt(target);
    this.camera.updateMatrixWorld(true);
    this.camera.updateProjectionMatrix();
    this.shiftIntoPlayfield(width, height);
    this.keepCueInFreeArea(state, width, height);
    this.liftBallsOffControls(state, width, height);
  }

  private projectScreen(
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
  ): { x: number; y: number } | null {
    const point = this.scratch.set(x, y, z).project(this.camera);
    if (point.z < -1 || point.z > 1) return null;
    return { x: (point.x * 0.5 + 0.5) * width, y: (-point.y * 0.5 + 0.5) * height };
  }

  /**
   * Screen radius of a ball. One world-axis offset collapses when the camera
   * looks along that axis, so the silhouette is measured on every axis.
   */
  private ballScreenRadius(
    ball: { x: number; y: number },
    center: { x: number; y: number },
    width: number,
    height: number,
  ): number {
    let radius = 8;
    const samples: Array<[number, number, number]> = [
      [ball.x + BALL_RADIUS, BALL_RADIUS, ball.y],
      [ball.x - BALL_RADIUS, BALL_RADIUS, ball.y],
      [ball.x, BALL_RADIUS, ball.y + BALL_RADIUS],
      [ball.x, BALL_RADIUS, ball.y - BALL_RADIUS],
      [ball.x, 0, ball.y],
      [ball.x, BALL_RADIUS * 2, ball.y],
    ];
    for (const [x, y, z] of samples) {
      const point = this.scratch.set(x, y, z).project(this.camera);
      if (point.z < -1 || point.z > 1) continue;
      const sx = (point.x * 0.5 + 0.5) * width;
      const sy = (-point.y * 0.5 + 0.5) * height;
      radius = Math.max(radius, Math.hypot(sx - center.x, sy - center.y));
    }
    return radius;
  }

  /** Slide the picture up until near balls clear the controls, keeping the cue centre on screen. */
  private liftBallsOffControls(state: TableState, width: number, height: number): void {
    const cue = state.balls.find((ball) => ball.id === 0 && !ball.pocketed);
    if (!cue) return;
    const top = this.insets.top + 8;
    const bottom = height - this.insets.bottom - 8;
    for (let pass = 0; pass < 4; pass++) {
      const cueScreen = this.projectScreen(cue.x, BALL_RADIUS, cue.y, width, height);
      if (!cueScreen) return;
      let lowest = -Infinity;
      for (const ball of state.balls) {
        if (ball.pocketed) continue;
        const center = this.projectScreen(ball.x, BALL_RADIUS, ball.y, width, height);
        if (!center) continue;
        const radius = this.ballScreenRadius(ball, center, width, height);
        if (center.x + radius < 0 || center.x - radius > width) continue;
        lowest = Math.max(lowest, center.y + radius + 4);
      }
      if (lowest <= bottom) return;
      const room = cueScreen.y - top;
      const shiftY = Math.min(lowest - bottom, Math.max(0, room), 160);
      if (shiftY < 1) return;
      this.viewOffsetY += shiftY;
      this.applyViewOffset(width, height);
    }
  }

  private behindFrameClear(state: TableState, width: number, height: number): boolean {
    const top = this.insets.top + 8;
    const bottom = height - this.insets.bottom - 8;
    const left = this.insets.left + 8;
    const right = width - this.insets.right - 8;
    const cue = state.balls.find((ball) => ball.id === 0 && !ball.pocketed);
    if (cue) {
      const cueScreen = this.projectScreen(cue.x, BALL_RADIUS, cue.y, width, height);
      if (!cueScreen) return false;
      if (cueScreen.x < left || cueScreen.x > right || cueScreen.y < top || cueScreen.y > bottom) return false;
    }
    for (const ball of state.balls) {
      if (ball.pocketed) continue;
      const center = this.projectScreen(ball.x, BALL_RADIUS, ball.y, width, height);
      if (!center) continue;
      const radius = this.ballScreenRadius(ball, center, width, height);
      if (center.x + radius < 0 || center.x - radius > width) continue;
      if (center.y + radius + 4 > bottom) return false;
    }
    return true;
  }

  private markBehindFrame(width: number, height: number, view: ViewState): void {
    const table = projectTable(this.camera, { width, height }, tableBodyPoints());
    const free = freeRect({ width, height }, this.insets);
    this.canvas.dataset.tableInside = rectInside(table, free) ? "true" : "false";
    this.canvas.dataset.tableBox = [table.left, table.top, table.right, table.bottom]
      .map((value) => value.toFixed(1))
      .join(",");
    this.canvas.dataset.freeBox = [free.left, free.top, free.right, free.bottom]
      .map((value) => value.toFixed(1))
      .join(",");
    this.canvas.dataset.camera = "behind";
    this.canvas.dataset.camPos = [this.camera.position.x, this.camera.position.y, this.camera.position.z]
      .map((value) => value.toFixed(2))
      .join(",");
    this.canvas.dataset.shotActive = view.shotActive ? "true" : "false";
    this.canvas.dataset.computerTurn = view.computerTurn ? "true" : "false";
    if (this.lastTable && this.debugFrame) {
      const bottom = height - this.insets.bottom - 8;
      this.canvas.dataset.frameBottom = String(bottom);
      this.canvas.dataset.viewOffset = `${this.viewOffsetX.toFixed(1)},${this.viewOffsetY.toFixed(1)}`;
      this.canvas.dataset.ballScreens = this.lastTable.balls
        .filter((ball) => !ball.pocketed)
        .map((ball) => {
          const center = this.projectScreen(ball.x, BALL_RADIUS, ball.y, width, height);
          if (!center) return `${ball.id}:off`;
          const radius = this.ballScreenRadius(ball, center, width, height);
          return `${ball.id}:${center.x.toFixed(0)},${center.y.toFixed(0)},r${radius.toFixed(0)},b${(center.y + radius).toFixed(0)}`;
        })
        .join(" ");
      const cue = this.lastTable.balls.find((ball) => ball.id === 0 && !ball.pocketed);
      if (cue) this.canvas.dataset.cueWorld = `${cue.x.toFixed(3)},${cue.y.toFixed(3)}`;
    }
  }

  /** Show the lamp only when it stays off the cloth. Never move the camera to dodge it. */
  private placeBehindLamp(width: number, height: number, portrait: boolean): void {
    const table = projectTable(this.camera, { width, height }, tableBodyPoints());
    const lamp = placeLamp(
      this.camera,
      { width, height },
      table,
      portrait,
      LAMP_RADIUS,
      CORD_RADIUS,
      this.insets.top,
    );
    this.lampLight.position.set(0, 2.25, 0);
    this.lampLight.target.position.set(0, 0, 0);
    if (!lamp) {
      this.lampFixture.visible = false;
      this.canvas.dataset.lampClear = "true";
      return;
    }
    const clear = !lampBlocksTable(this.camera, {
      x: lamp.x,
      y: lamp.y,
      z: lamp.z,
      radius: LAMP_RADIUS,
      cordTop: lamp.y + 0.9,
      cordRadius: CORD_RADIUS,
    });
    const shade = projectLampShade(this.camera, lamp, LAMP_RADIUS, { width, height });
    const overlapsTable =
      shade.left < table.right &&
      shade.right > table.left &&
      shade.top < table.bottom + 4 &&
      shade.bottom > table.top - 4;
    const lampDistance = Math.hypot(
      this.camera.position.x - lamp.x,
      this.camera.position.y - lamp.y,
      this.camera.position.z - lamp.z,
    );
    if (!clear || overlapsTable || lampDistance < 0.55) {
      this.lampFixture.visible = false;
      this.canvas.dataset.lampClear = "true";
      return;
    }
    this.lampFixture.visible = true;
    this.lampFixture.position.set(lamp.x, lamp.y, lamp.z);
    this.canvas.dataset.lampClear = "true";
  }

  /** Keep the dynamic view centred in the free area between the scoreboard and the controls. */
  private shiftIntoPlayfield(width: number, height: number): void {
    const freeCx = this.insets.left + (width - this.insets.left - this.insets.right) / 2;
    const freeCy = this.insets.top + (height - this.insets.top - this.insets.bottom) / 2;
    this.viewOffsetX = width / 2 - freeCx;
    this.viewOffsetY = height / 2 - freeCy;
    this.applyViewOffset(width, height);
  }

  private applyViewOffset(width: number, height: number): void {
    if (Math.abs(this.viewOffsetX) < 0.5 && Math.abs(this.viewOffsetY) < 0.5) {
      this.camera.clearViewOffset();
      this.camera.updateProjectionMatrix();
      return;
    }
    this.camera.setViewOffset(width, height, this.viewOffsetX, this.viewOffsetY, width, height);
    this.camera.updateProjectionMatrix();
  }

  /**
   * The behind seat stays put and keeps looking along the aim. Slide the view
   * only far enough to keep the cue ball clear of the scoreboard and controls.
   * Chasing every ball would pull the cue off a narrow phone screen.
   * A larger X offset moves the picture left. A larger Y offset moves it up.
   */
  private keepCueInFreeArea(state: TableState, width: number, height: number): void {
    const cue = state.balls.find((ball) => ball.id === 0 && !ball.pocketed);
    if (!cue) return;
    const top = this.insets.top + 8;
    const bottom = height - this.insets.bottom - 8;
    const left = this.insets.left + 8;
    const right = width - this.insets.right - 8;
    if (bottom - top < 80 || right - left < 80) return;
    const pad = Math.max(22, Math.min(width, height) * 0.045);

    for (let pass = 0; pass < 6; pass++) {
      const cueScreen = this.projectScreen(cue.x, BALL_RADIUS, cue.y, width, height);
      if (!cueScreen) return;
      let shiftX = 0;
      let shiftY = 0;
      if (cueScreen.x - pad < left) shiftX = left - (cueScreen.x - pad);
      else if (cueScreen.x + pad > right) shiftX = right - (cueScreen.x + pad);
      // A ball below the free area needs the picture moved up, which raises the Y offset.
      if (cueScreen.y + pad > bottom) shiftY = cueScreen.y + pad - bottom;
      else if (cueScreen.y - pad < top) shiftY = cueScreen.y - pad - top;
      shiftX = Math.max(-160, Math.min(160, shiftX));
      shiftY = Math.max(-160, Math.min(160, shiftY));
      if (Math.abs(shiftX) < 1 && Math.abs(shiftY) < 1) {
        // Cue is clear. Lift a ball whose body sits under the controls, but only
        // while the cue ball stays inside the free area.
        let lowest = -Infinity;
        for (const ball of state.balls) {
          if (ball.pocketed) continue;
          const center = this.projectScreen(ball.x, BALL_RADIUS, ball.y, width, height);
          if (!center) continue;
          const radius = this.ballScreenRadius(ball, center, width, height);
          // A near ball can sit under the controls even when its centre is past the screen edge.
          if (center.x + radius < 0 || center.x - radius > width) continue;
          lowest = Math.max(lowest, center.y + radius + 6);
        }
        if (lowest <= bottom) return;
        const cueRoom = cueScreen.y - pad - top;
        shiftY = Math.min(lowest - bottom, Math.max(0, cueRoom), 160);
        if (shiftY < 1) return;
      }
      this.viewOffsetX -= shiftX;
      this.viewOffsetY += shiftY;
      this.applyViewOffset(width, height);
    }
  }

  /** Turn the ball so one number circle faces the camera at the start of a rack. */
  private faceNumberToCamera(mesh: THREE.Mesh): void {
    const toCamera = this.camera.position.clone().sub(mesh.position);
    if (toCamera.lengthSq() < 1e-8) return;
    toCamera.normalize();
    // The first number sits on local +X, on the equator of the texture.
    // SphereGeometry puts texture u = 0.25 on local +Z, where the first number is drawn.
    // Local +Z faces the camera, and local +Y follows the camera up so the number stays upright.
    const forward = toCamera;
    const right = new THREE.Vector3().crossVectors(this.camera.up, forward);
    if (right.lengthSq() < 1e-6) right.set(1, 0, 0);
    right.normalize();
    const up = new THREE.Vector3().crossVectors(forward, right).normalize();
    const basis = new THREE.Matrix4().makeBasis(right, up, forward);
    mesh.quaternion.setFromRotationMatrix(basis);
  }

  private spinMesh(mesh: THREE.Mesh, ball: Ball, dt: number): void {
    if (dt <= 0) return;
    // Physics y is Three.js z, and physics vertical spin is Three.js y.
    const axis = new THREE.Vector3(ball.wx, ball.wz, ball.wy);
    const speed = axis.length();
    if (speed < 1e-4) return;
    axis.multiplyScalar(1 / speed);
    mesh.rotateOnWorldAxis(axis, speed * dt);
  }

  private drawPaths(paths: PathLine[]): void {
    const clear = (group: THREE.Group) => {
      while (group.children.length > 0) {
        const child = group.children[0];
        if (!child) break;
        group.remove(child);
        if (child instanceof THREE.Line) {
          child.geometry.dispose();
          const material = child.material;
          if (Array.isArray(material)) material.forEach((item) => item.dispose());
          else material.dispose();
        }
      }
    };
    clear(this.pathGroup);
    clear(this.overlayPaths);
    for (const path of paths) {
      if (path.points.length < 2) continue;
      const points = path.points.map((point) => new THREE.Vector3(point.x, BALL_RADIUS + 0.004, point.y));
      const geometry = new THREE.BufferGeometry().setFromPoints(points);
      const color = PATH_COLORS[path.id % PATH_COLORS.length] ?? "#f4efe6";
      const line = new THREE.Line(geometry, new THREE.LineBasicMaterial({ color }));
      this.pathGroup.add(line);
      const overlay = new THREE.Line(geometry.clone(), new THREE.LineBasicMaterial({ color }));
      this.overlayPaths.add(overlay);
    }
  }
}

export function webglAvailable(): boolean {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(canvas.getContext("webgl2") || canvas.getContext("webgl"));
  } catch {
    return false;
  }
}
