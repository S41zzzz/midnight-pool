import * as THREE from "three";
import { BALL_RADIUS, TABLE_LENGTH, TABLE_WIDTH } from "../physics/constants";
import { HALF_LENGTH, HALF_WIDTH, pockets } from "../physics/table";
import type { Ball, TableState } from "../physics/types";
import {
  RAIL_THICKNESS,
  fitTableCamera,
  freeRect,
  lampBlocksTable,
  placeLamp,
  projectTable,
  rectInside,
  tableBodyPoints,
  type FrameResult,
  type PlayfieldInsets,
} from "./framing";
import {
  constrainPose,
  desiredPose,
  easePose,
  type CameraPose,
} from "./broadcast";
import { makeBallTexture, makeClothTexture, makeEnvironment, makeWoodTexture } from "./textures";

export interface PathLine {
  id: number;
  points: { x: number; y: number }[];
}

export type CameraMode = "dynamic" | "steady";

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
  rackOver: boolean;
  cuePull: number;
  orbitYaw: number;
  orbitPitch: number;
  zoom: number;
}

interface BallView {
  mesh: THREE.Mesh;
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
const RAIL_HEIGHT = 0.058;
const LAMP_RADIUS = 0.09;
const CORD_RADIUS = 0.018;

export class PoolScene {
  readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly balls = new Map<number, BallView>();
  private readonly cue = new THREE.Group();
  private readonly aimLine: THREE.Line;
  private readonly pathGroup = new THREE.Group();
  private readonly ghost: THREE.Mesh;
  private readonly canvas: HTMLCanvasElement;
  private readonly quality: "high" | "low";
  private readonly lampFixture = new THREE.Group();
  private readonly lampLight: THREE.SpotLight;
  private insets: PlayfieldInsets = { top: 96, right: 8, bottom: 120, left: 8 };
  private frame: FrameResult | null = null;
  private pose: CameraPose | null = null;

  constructor(canvas: HTMLCanvasElement, quality: "high" | "low") {
    this.canvas = canvas;
    this.quality = quality;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: quality === "high",
      alpha: false,
      powerPreference: "high-performance",
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.03;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, quality === "high" ? 2 : 1.25));

    this.camera = new THREE.PerspectiveCamera(42, 1, 0.05, 30);
    this.scene.background = new THREE.Color("#100c09");
    this.scene.environment = makeEnvironment(this.renderer);
    // Keep the fitted table in front of the fog. Portrait sits about 6.6 m
    // back, so a nearer fog start muddies the cloth on a phone held upright.
    this.scene.fog = new THREE.Fog("#1a130f", 8.4, 14.2);

    this.lampLight = this.buildRoom();
    this.buildTable();
    this.buildBalls();
    this.buildCue();

    const aimGeometry = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(),
      new THREE.Vector3(1, 0, 0),
    ]);
    this.aimLine = new THREE.Line(
      aimGeometry,
      new THREE.LineBasicMaterial({ color: "#f3d7a1", transparent: true, opacity: 0.9 }),
    );
    this.scene.add(this.aimLine);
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
    // Store the free area only. Reframing here would snap a dynamic or
    // aim-locked camera back to the steady view on every animation frame.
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
      new THREE.MeshStandardMaterial({ color: "#2a1c12", roughness: 0.92 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.78;
    floor.receiveShadow = true;
    this.scene.add(floor);

    const wallMat = new THREE.MeshStandardMaterial({ color: "#3a281c", roughness: 0.96 });
    const back = new THREE.Mesh(new THREE.PlaneGeometry(16, 6), wallMat);
    back.position.set(0, 1.6, -5.2);
    this.scene.add(back);
    const left = new THREE.Mesh(new THREE.PlaneGeometry(12, 6), wallMat);
    left.position.set(-5.4, 1.6, 0);
    left.rotation.y = Math.PI / 2;
    this.scene.add(left);
    const right = left.clone();
    right.position.x = 5.4;
    right.rotation.y = -Math.PI / 2;
    this.scene.add(right);

    const hemi = new THREE.HemisphereLight("#6a5340", "#0c0a08", 0.22);
    this.scene.add(hemi);

    // Warm cone over the bed. The middle stays readable, the cloth falls
    // off toward the cushions, and the rails still catch enough light to
    // read as the same walnut.
    const lamp = new THREE.SpotLight("#ffc48a", 54, 8.5, 0.7, 0.66, 2);
    lamp.position.set(0, 2.45, 0);
    lamp.target.position.set(0, 0, 0);
    lamp.castShadow = true;
    const shadowSize = this.quality === "high" ? 1024 : 512;
    lamp.shadow.mapSize.set(shadowSize, shadowSize);
    lamp.shadow.bias = -0.00035;
    lamp.shadow.radius = this.quality === "high" ? 5 : 3;
    lamp.shadow.camera.near = 0.4;
    lamp.shadow.camera.far = 8;
    this.scene.add(lamp);
    this.scene.add(lamp.target);

    const fill = new THREE.PointLight("#d2b496", 0.58, 8);
    fill.position.set(-1.15, 1.55, 1.15);
    this.scene.add(fill);

    const shade = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.09, 0.08, 24, 1, true),
      new THREE.MeshStandardMaterial({
        color: "#3a2418",
        emissive: "#8a4e22",
        emissiveIntensity: 0.55,
        roughness: 0.48,
        side: THREE.DoubleSide,
      }),
    );
    shade.position.y = 0;
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.028, 16, 12),
      new THREE.MeshStandardMaterial({
        color: "#ffe1b5",
        emissive: "#ffbf78",
        emissiveIntensity: 3.2,
      }),
    );
    bulb.position.y = -0.07;
    const cord = new THREE.Mesh(
      new THREE.CylinderGeometry(0.005, 0.005, 0.16, 8),
      new THREE.MeshStandardMaterial({ color: "#2a211c" }),
    );
    cord.position.y = 0.1;
    this.lampFixture.add(shade, bulb, cord);
    this.scene.add(this.lampFixture);

    return lamp;
  }

  private buildTable(): void {
    const cloth = new THREE.Mesh(
      new THREE.PlaneGeometry(TABLE_LENGTH, TABLE_WIDTH),
      new THREE.MeshStandardMaterial({
        map: makeClothTexture(),
        color: "#ffffff",
        roughness: 0.94,
        metalness: 0,
      }),
    );
    cloth.rotation.x = -Math.PI / 2;
    cloth.receiveShadow = true;
    this.scene.add(cloth);

    // The portrait camera looks down the head rail. A bright clearcoat on that
    // top face turns the near rail into a pale band, so the rails stay a duller
    // polish than the balls.
    const wood = new THREE.MeshStandardMaterial({
      map: makeWoodTexture(),
      color: "#e4d0bc",
      roughness: 0.54,
      metalness: 0.02,
      envMapIntensity: 0.42,
    });
    const cushion = new THREE.MeshStandardMaterial({
      color: "#0e3d2c",
      roughness: 0.62,
      metalness: 0.02,
    });
    const cushionNose = new THREE.MeshStandardMaterial({
      color: "#1d6a48",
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
      rail.receiveShadow = true;
      this.scene.add(rail);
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
      new THREE.MeshStandardMaterial({ color: "#1a100c", roughness: 0.78 }),
    );
    apron.position.y = -0.36;
    apron.receiveShadow = true;
    this.scene.add(apron);

    const leather = new THREE.MeshStandardMaterial({ color: "#2a1810", roughness: 0.62 });
    const holeMat = new THREE.MeshStandardMaterial({ color: "#030202", roughness: 0.96 });
    for (const pocket of pockets()) {
      const cavity = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.055, 0.08, 20), holeMat);
      cavity.position.set(pocket.x, -0.01, pocket.y);
      this.scene.add(cavity);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.058, 0.014, 8, 22), leather);
      rim.rotation.x = Math.PI / 2;
      rim.position.set(pocket.x, 0.02, pocket.y);
      this.scene.add(rim);
      const hole = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.034, 0.14, 22), holeMat);
      hole.position.set(pocket.x, -0.03, pocket.y);
      this.scene.add(hole);
    }

    const sightMat = new THREE.MeshStandardMaterial({
      color: "#f0d7b0",
      roughness: 0.35,
      metalness: 0.15,
    });
    for (let i = -3; i <= 3; i++) {
      if (i === 0) continue;
      for (const sign of [-1, 1]) {
        const sight = new THREE.Mesh(new THREE.CircleGeometry(0.009, 12), sightMat);
        sight.rotation.x = -Math.PI / 2;
        sight.position.set(
          (i * TABLE_LENGTH) / 8,
          railH + 0.001,
          sign * (HALF_WIDTH + railT / 2),
        );
        this.scene.add(sight);
      }
    }
  }

  private buildBalls(): void {
    const segments = this.quality === "high" ? 48 : 28;
    const rings = this.quality === "high" ? 32 : 20;
    const mapWidth = this.quality === "high" ? 1024 : 512;
    for (let id = 0; id <= 15; id++) {
      const material = new THREE.MeshPhysicalMaterial({
        map: makeBallTexture(id, mapWidth),
        roughness: 0.12,
        metalness: 0.02,
        clearcoat: 1,
        clearcoatRoughness: 0.05,
        envMapIntensity: 1.7,
      });
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(BALL_RADIUS, segments, rings), material);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.scene.add(mesh);
      this.balls.set(id, { mesh, drop: 0, oriented: false });
    }
  }

  private buildCue(): void {
    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.006, 0.01, 0.48, 12),
      new THREE.MeshStandardMaterial({ color: "#d7b48a", roughness: 0.38 }),
    );
    shaft.rotation.z = Math.PI / 2;
    shaft.position.x = -0.32;
    const butt = new THREE.Mesh(
      new THREE.CylinderGeometry(0.011, 0.013, 0.2, 12),
      new THREE.MeshStandardMaterial({ color: "#3b2418", roughness: 0.46 }),
    );
    butt.rotation.z = Math.PI / 2;
    butt.position.x = -0.62;
    this.cue.add(shaft, butt);
    this.cue.visible = false;
    this.scene.add(this.cue);
  }

  resize(): void {
    const width = this.canvas.clientWidth || window.innerWidth;
    const height = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(width, height, false);
    this.frameView(false);
  }

  private frameView(finalBall: boolean): void {
    this.applySteadyCamera(finalBall);
  }

  private applySteadyCamera(finalBall: boolean): void {
    const width = this.canvas.clientWidth || window.innerWidth;
    const height = this.canvas.clientHeight || window.innerHeight;
    const frame = fitTableCamera(
      this.camera,
      { width, height },
      this.insets,
      finalBall,
    );
    const lamp = placeLamp(
      this.camera,
      { width, height },
      frame.table,
      frame.portrait,
      LAMP_RADIUS,
      CORD_RADIUS,
      this.insets.top,
    );
    if (!lamp) {
      this.lampFixture.visible = false;
      this.lampLight.position.set(0, 2.2, 0);
      this.lampLight.target.position.set(0, 0, 0);
      frame.lampClear = true;
    } else {
      this.lampFixture.visible = true;
      this.lampFixture.position.set(lamp.x, lamp.y, lamp.z);
      // The shade can sit in the margin; the light stays high so the pool covers the cloth.
      this.lampLight.position.set(0, 2.25, 0);
      this.lampLight.target.position.set(0, 0, 0);
      frame.lampClear = !lampBlocksTable(this.camera, {
        x: lamp.x,
        y: lamp.y,
        z: lamp.z,
        radius: LAMP_RADIUS,
        cordTop: lamp.y + 0.9,
        cordRadius: CORD_RADIUS,
      });
    }
    this.camera.clearViewOffset();
    this.frame = frame;
    this.canvas.dataset.tableInside = frame.tableInside ? "true" : "false";
    this.canvas.dataset.lampClear = frame.lampClear ? "true" : "false";
    this.canvas.dataset.camera = "steady";
    this.canvas.dataset.tableBox = [frame.table.left, frame.table.top, frame.table.right, frame.table.bottom]
      .map((value) => value.toFixed(1))
      .join(",");
    this.canvas.dataset.freeBox = [frame.free.left, frame.free.top, frame.free.right, frame.free.bottom]
      .map((value) => value.toFixed(1))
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
    if (view.cameraMode === "steady") {
      this.applySteadyCamera(view.finalBall && !view.reducedMotion);
      this.applyOrbit(view);
    } else if (view.aimLocked && this.pose) {
      this.holdBroadcastPose(state);
    } else {
      this.applyBroadcastCamera(state, view, dt);
    }

    for (const ball of state.balls) {
      const viewBall = this.balls.get(ball.id);
      if (!viewBall) continue;
      if (ball.pocketed) {
        viewBall.drop = Math.min(1, viewBall.drop + dt * 2.4);
        viewBall.mesh.position.set(ball.x, BALL_RADIUS - viewBall.drop * 0.16, ball.y);
        viewBall.mesh.visible = viewBall.drop < 1;
      } else {
        viewBall.drop = 0;
        viewBall.mesh.visible = true;
        viewBall.mesh.position.set(ball.x, BALL_RADIUS, ball.y);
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

    if (cue && view.showAim && !cue.pocketed) {
      this.aimLine.visible = true;
      const length = 0.55;
      const positions = this.aimLine.geometry.getAttribute("position");
      positions.setXYZ(0, cue.x, BALL_RADIUS, cue.y);
      positions.setXYZ(
        1,
        cue.x + Math.cos(view.aimAngle) * length,
        BALL_RADIUS,
        cue.y + Math.sin(view.aimAngle) * length,
      );
      positions.needsUpdate = true;
    } else {
      this.aimLine.visible = false;
    }

    this.ghost.visible = view.ghost !== null;
    if (view.ghost) this.ghost.position.set(view.ghost.x, BALL_RADIUS, view.ghost.y);

    this.drawPaths(view.paths);
    this.renderer.render(this.scene, this.camera);
  }

  private applyOrbit(view: ViewState): void {
    if (Math.abs(view.orbitYaw) < 1e-4 && Math.abs(view.orbitPitch) < 1e-4 && Math.abs(view.zoom - 1) < 1e-3) {
      return;
    }
    const target = new THREE.Vector3(0, 0.02, 0);
    const offset = this.camera.position.clone().sub(target);
    const spherical = new THREE.Spherical().setFromVector3(offset);
    spherical.theta += view.orbitYaw;
    spherical.phi = THREE.MathUtils.clamp(spherical.phi + view.orbitPitch, 0.18, 1.25);
    spherical.radius *= view.zoom;
    offset.setFromSpherical(spherical);
    this.camera.position.copy(target).add(offset);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(target);
    this.camera.updateMatrixWorld(true);
  }

  private applyBroadcastCamera(state: TableState, view: ViewState, dt: number): void {
    const width = this.canvas.clientWidth || window.innerWidth;
    const height = this.canvas.clientHeight || window.innerHeight;
    const portrait = height > width;
    const cramped = height < 520;
    this.camera.aspect = width / Math.max(1, height);
    this.camera.fov = portrait ? 50 : cramped ? 48 : 46;
    this.camera.near = 0.05;
    this.camera.far = 30;
    this.camera.up.set(0, 1, 0);

    const raw = desiredPose({
      table: state,
      aimAngle: view.aimAngle,
      shotActive: view.shotActive,
      finalBall: view.finalBall,
      computerTurn: view.computerTurn && !view.shotActive,
      rackOver: view.rackOver,
      portrait,
      cramped,
      reducedMotion: view.reducedMotion,
    });
    const wanted = constrainPose(raw, state);
    const zoomed = wanted.position.clone().sub(wanted.target).multiplyScalar(view.zoom).add(wanted.target);
    wanted.position.copy(zoomed);

    // Fit the destination before easing so the camera never fights a dolly
    // on the next frame. Pocket close-ups keep their tighter crop.
    if (!raw.closeLook) {
      this.camera.position.copy(wanted.position);
      this.camera.lookAt(wanted.target);
      this.camera.updateMatrixWorld(true);
      this.camera.updateProjectionMatrix();
      this.shiftIntoPlayfield(width, height);
      this.fitBroadcastToPlayfield(width, height, wanted.target, state);
      wanted.position.copy(this.camera.position);
    }

    if (!this.pose) this.pose = { position: wanted.position.clone(), target: wanted.target.clone() };
    this.pose = easePose(this.pose, wanted, dt, view.reducedMotion);
    this.pose = constrainPose(this.pose, state);

    this.camera.position.copy(this.pose.position);
    this.camera.lookAt(this.pose.target);
    let look = this.pose.target;
    if (Math.abs(view.orbitYaw) > 1e-4 || Math.abs(view.orbitPitch) > 1e-4) {
      const target = this.pose.target.clone();
      const offset = this.camera.position.clone().sub(target);
      const spherical = new THREE.Spherical().setFromVector3(offset);
      spherical.theta += view.orbitYaw;
      spherical.phi = THREE.MathUtils.clamp(spherical.phi + view.orbitPitch, 0.2, 1.32);
      offset.setFromSpherical(spherical);
      const orbited = constrainPose(
        { position: target.clone().add(offset), target },
        state,
      );
      this.camera.position.copy(orbited.position);
      this.camera.lookAt(orbited.target);
      look = orbited.target;
    }
    this.camera.updateMatrixWorld(true);
    this.camera.updateProjectionMatrix();
    this.shiftIntoPlayfield(width, height);
    // The destination is already fitted. Fitting the eased pose again
    // fought that seat and made the desktop camera jitter. Only pull back
    // if the in-between pose would clip a rail.
    this.keepTableInPlayfield(width, height, look, state);
    this.pose.position.copy(this.camera.position);

    this.placeDynamicLamp(width, height, portrait);
    const table = projectTable(this.camera, { width, height }, tableBodyPoints());
    const free = freeRect({ width, height }, this.insets);
    this.canvas.dataset.tableInside = rectInside(table, free) ? "true" : "false";
    this.canvas.dataset.tableBox = [table.left, table.top, table.right, table.bottom]
      .map((value) => value.toFixed(1))
      .join(",");
    this.canvas.dataset.freeBox = [free.left, free.top, free.right, free.bottom]
      .map((value) => value.toFixed(1))
      .join(",");
    this.canvas.dataset.camera = "dynamic";
    this.canvas.dataset.camPos = [this.camera.position.x, this.camera.position.y, this.camera.position.z]
      .map((value) => value.toFixed(2))
      .join(",");
    this.canvas.dataset.camTarget = [look.x, look.y, look.z].map((value) => value.toFixed(2)).join(",");
    this.canvas.dataset.closeLook = raw.closeLook ? "true" : "false";
    this.canvas.dataset.shotActive = view.shotActive ? "true" : "false";
    this.canvas.dataset.computerTurn = view.computerTurn ? "true" : "false";
  }

  /** Hold the last dynamic pose while a finger is dragging to aim. */
  private holdBroadcastPose(state: TableState): void {
    if (!this.pose) return;
    const width = this.canvas.clientWidth || window.innerWidth;
    const height = this.canvas.clientHeight || window.innerHeight;
    const portrait = height > width;
    this.camera.aspect = width / Math.max(1, height);
    this.camera.fov = portrait ? 50 : height < 520 ? 48 : 46;
    this.camera.near = 0.05;
    this.camera.far = 30;
    this.camera.up.set(0, 1, 0);
    this.pose = constrainPose(this.pose, state);
    this.camera.position.copy(this.pose.position);
    this.camera.lookAt(this.pose.target);
    this.camera.updateMatrixWorld(true);
    this.camera.updateProjectionMatrix();
    this.shiftIntoPlayfield(width, height);
    this.placeDynamicLamp(width, height, portrait);
    const table = projectTable(this.camera, { width, height }, tableBodyPoints());
    const free = freeRect({ width, height }, this.insets);
    this.canvas.dataset.tableInside = rectInside(table, free) ? "true" : "false";
    this.canvas.dataset.tableBox = [table.left, table.top, table.right, table.bottom]
      .map((value) => value.toFixed(1))
      .join(",");
    this.canvas.dataset.freeBox = [free.left, free.top, free.right, free.bottom]
      .map((value) => value.toFixed(1))
      .join(",");
    this.canvas.dataset.camera = "dynamic";
  }

  /** Dolly out only when a rail would leave the free playfield. */
  private keepTableInPlayfield(
    width: number,
    height: number,
    target: THREE.Vector3,
    state: TableState,
  ): void {
    const viewport = { width, height };
    const free = freeRect(viewport, this.insets);
    for (let i = 0; i < 16; i++) {
      this.camera.updateMatrixWorld(true);
      this.camera.updateProjectionMatrix();
      this.shiftIntoPlayfield(width, height);
      const box = projectTable(this.camera, viewport, tableBodyPoints());
      if (rectInside(box, free) && Number.isFinite(box.left)) return;
      const offset = this.camera.position.clone().sub(target);
      // A close look that cannot fit must not keep pulling back on later frames.
      if (offset.length() > 7.5) return;
      offset.multiplyScalar(1.06);
      const next = constrainPose({ position: target.clone().add(offset), target }, state);
      this.camera.position.copy(next.position);
      this.camera.lookAt(target);
    }
  }

  /**
   * Keep the cloth inside the free playfield and as large as that area allows.
   * The cue stick is left out of the fit: a point behind the camera used to
   * pull the seat back until the table sat small in the middle of the screen.
   * Pocket close-ups skip this so the drop can fill the frame.
   */
  private fitBroadcastToPlayfield(
    width: number,
    height: number,
    target: THREE.Vector3,
    state: TableState,
  ): void {
    const viewport = { width, height };
    const portrait = height > width;
    const free = freeRect(viewport, this.insets);
    // Leave a strip above the cloth so the lamp can hang clear of play.
    if (portrait) free.top += 42;
    else if (height >= 520) free.top += 22;
    const outline = tableBodyPoints();
    const heightCap = height > width ? 6.4 : height < 520 ? 2.8 : 3.8;

    const measure = () => {
      this.camera.updateMatrixWorld(true);
      this.camera.updateProjectionMatrix();
      this.shiftIntoPlayfield(width, height);
      return projectTable(this.camera, viewport, outline);
    };

    const fits = () => {
      const box = measure();
      return Number.isFinite(box.left) && rectInside(box, free);
    };

    const setDistance = (distance: number) => {
      const offset = this.camera.position.clone().sub(target);
      if (offset.lengthSq() < 1e-8) return;
      offset.normalize().multiplyScalar(distance);
      const next = constrainPose({ position: target.clone().add(offset), target }, state);
      if (next.position.y > heightCap) next.position.y = heightCap;
      this.camera.position.copy(next.position);
      this.camera.lookAt(target);
    };

    const panToCenter = () => {
      for (let i = 0; i < 10; i++) {
        const box = measure();
        if (!Number.isFinite(box.left)) return;
        const dx = (free.left + free.right) / 2 - (box.left + box.right) / 2;
        const dy = (free.top + free.bottom) / 2 - (box.top + box.bottom) / 2;
        if (Math.abs(dx) < 0.8 && Math.abs(dy) < 0.8) return;
        const distance = this.camera.position.distanceTo(target);
        const worldPerPixel =
          (2 * distance * Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2)) /
          Math.max(1, height);
        const right = new THREE.Vector3();
        const up = new THREE.Vector3();
        const forward = new THREE.Vector3();
        this.camera.matrixWorld.extractBasis(right, up, forward);
        const shift = right
          .multiplyScalar(-dx * worldPerPixel)
          .add(up.multiplyScalar(dy * worldPerPixel));
        this.camera.position.add(shift);
        target.add(shift);
        // Keep the seat in a readable band. A pan may change height a little;
        // refusing that change left the cloth stuck low and too small to enlarge.
        if (this.camera.position.y > heightCap) this.camera.position.y = heightCap;
        if (this.camera.position.y < 0.42) this.camera.position.y = 0.42;
        target.y = 0.03;
        this.camera.lookAt(target);
        this.camera.updateMatrixWorld(true);
      }
    };

    if (!fits()) {
      let distance = this.camera.position.distanceTo(target);
      for (let i = 0; i < 24 && !fits(); i++) {
        distance = Math.min(12, distance * 1.06);
        setDistance(distance);
      }
    }

    panToCenter();

    // Closest seat that still keeps every rail inside the free area.
    let far = Math.max(0.9, this.camera.position.distanceTo(target));
    if (!fits()) {
      for (let i = 0; i < 16 && !fits(); i++) {
        far = Math.min(12, far * 1.05);
        setDistance(far);
      }
    }
    let near = Math.max(0.72, far * 0.28);
    for (let i = 0; i < 18; i++) {
      const mid = (near + far) / 2;
      setDistance(mid);
      if (fits()) far = mid;
      else near = mid;
    }
    setDistance(far);
    panToCenter();
    if (!fits()) {
      let distance = this.camera.position.distanceTo(target);
      for (let i = 0; i < 14 && !fits(); i++) {
        distance = Math.min(12, distance * 1.03);
        setDistance(distance);
      }
    }
  }

  /** Hang the lamp in the dark margin when the dynamic camera leaves a gap above the cloth. */
  private placeDynamicLamp(width: number, height: number, portrait: boolean): void {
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
    if (!lamp) {
      this.lampFixture.visible = false;
      this.lampLight.position.set(0, 2.25, 0);
      this.lampLight.target.position.set(0, 0, 0);
      this.canvas.dataset.lampClear = "true";
      return;
    }
    this.lampFixture.visible = true;
    this.lampFixture.position.set(lamp.x, lamp.y, lamp.z);
    this.lampLight.position.set(0, 2.25, 0);
    this.lampLight.target.position.set(0, 0, 0);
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
    const clearOfCloth = clear && !overlapsTable;
    if (!clearOfCloth) this.lampFixture.visible = false;
    this.canvas.dataset.lampClear = clearOfCloth ? "true" : "false";
  }

  /** Keep the dynamic view centred in the free area between the scoreboard and the controls. */
  private shiftIntoPlayfield(width: number, height: number): void {
    const freeCx = this.insets.left + (width - this.insets.left - this.insets.right) / 2;
    const freeCy = this.insets.top + (height - this.insets.top - this.insets.bottom) / 2;
    const offsetX = width / 2 - freeCx;
    const offsetY = height / 2 - freeCy;
    if (Math.abs(offsetX) < 0.5 && Math.abs(offsetY) < 0.5) {
      this.camera.clearViewOffset();
      return;
    }
    this.camera.setViewOffset(width, height, offsetX, offsetY, width, height);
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
    while (this.pathGroup.children.length > 0) {
      const child = this.pathGroup.children[0];
      if (!child) break;
      this.pathGroup.remove(child);
      if (child instanceof THREE.Line) {
        child.geometry.dispose();
        const material = child.material;
        if (Array.isArray(material)) material.forEach((item) => item.dispose());
        else material.dispose();
      }
    }
    for (const path of paths) {
      if (path.points.length < 2) continue;
      const points = path.points.map((point) => new THREE.Vector3(point.x, BALL_RADIUS + 0.004, point.y));
      const geometry = new THREE.BufferGeometry().setFromPoints(points);
      const color = PATH_COLORS[path.id % PATH_COLORS.length] ?? "#f4efe6";
      const line = new THREE.Line(geometry, new THREE.LineBasicMaterial({ color }));
      this.pathGroup.add(line);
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
