import * as THREE from "three";
import { BALL_RADIUS, TABLE_LENGTH, TABLE_WIDTH } from "../physics/constants";
import { HALF_LENGTH, HALF_WIDTH, pockets } from "../physics/table";
import type { Ball, TableState } from "../physics/types";
import {
  makeBallTexture,
  makeClothTexture,
  makeEnvironment,
  makeNumberSprite,
  makeWoodTexture,
} from "./textures";

export interface PathLine {
  id: number;
  points: { x: number; y: number }[];
}

export interface ViewState {
  aimAngle: number;
  showCue: boolean;
  showAim: boolean;
  paths: PathLine[];
  ghost: { x: number; y: number } | null;
  finalBall: boolean;
  reducedMotion: boolean;
}

interface BallView {
  mesh: THREE.Mesh;
  label: THREE.Sprite | null;
  drop: number;
}

const PATH_COLORS = ["#f4efe6", "#f0c431", "#7eb6ff", "#ff8d84", "#d7b4f0", "#ffc089"];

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
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, quality === "high" ? 2 : 1.25));

    this.camera = new THREE.PerspectiveCamera(42, 1, 0.05, 30);
    this.scene.background = new THREE.Color("#070605");
    this.scene.environment = makeEnvironment(this.renderer);
    this.scene.fog = new THREE.Fog("#070605", 8, 18);

    this.buildRoom();
    this.buildTable();
    this.buildBalls();
    this.buildCue();

    const aimGeometry = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(),
      new THREE.Vector3(1, 0, 0),
    ]);
    this.aimLine = new THREE.Line(
      aimGeometry,
      new THREE.LineBasicMaterial({ color: "#f3d7a1", transparent: true, opacity: 0.85 }),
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

  private buildRoom(): void {
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(16, 16),
      new THREE.MeshStandardMaterial({ color: "#120e0c", roughness: 0.92 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.78;
    floor.receiveShadow = true;
    this.scene.add(floor);

    const hemi = new THREE.HemisphereLight("#6d5a48", "#0a0807", 0.35);
    this.scene.add(hemi);

    const lamp = new THREE.SpotLight("#ffe0b0", 14, 7, Math.PI / 3.1, 0.85, 1.2);
    lamp.position.set(0, 2.15, 0);
    lamp.target.position.set(0, 0, 0);
    lamp.castShadow = true;
    const shadowSize = this.quality === "high" ? 1024 : 512;
    lamp.shadow.mapSize.set(shadowSize, shadowSize);
    lamp.shadow.bias = -0.0004;
    lamp.shadow.radius = 4;
    this.scene.add(lamp);
    this.scene.add(lamp.target);

    const fill = new THREE.PointLight("#9eb4c4", 2.2, 8);
    fill.position.set(-1.6, 1.4, 1.2);
    this.scene.add(fill);

    const shade = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.16, 0.12, 24, 1, true),
      new THREE.MeshStandardMaterial({
        color: "#2a1a12",
        emissive: "#6a3e1c",
        emissiveIntensity: 0.35,
        roughness: 0.55,
        side: THREE.DoubleSide,
      }),
    );
    shade.position.set(0, 2.18, 0);
    this.scene.add(shade);

    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.045, 16, 12),
      new THREE.MeshStandardMaterial({ color: "#ffe1b5", emissive: "#ffbf78", emissiveIntensity: 2.8 }),
    );
    bulb.position.set(0, 2.1, 0);
    this.scene.add(bulb);

    const cord = new THREE.Mesh(
      new THREE.CylinderGeometry(0.007, 0.007, 0.8, 8),
      new THREE.MeshStandardMaterial({ color: "#2a211c" }),
    );
    cord.position.set(0, 2.5, 0);
    this.scene.add(cord);

    lamp.position.set(0, 2.08, 0);
  }

  private buildTable(): void {
    const cloth = new THREE.Mesh(
      new THREE.PlaneGeometry(TABLE_LENGTH, TABLE_WIDTH),
      new THREE.MeshStandardMaterial({
        map: makeClothTexture(),
        color: "#12804c",
        roughness: 0.9,
        metalness: 0,
      }),
    );
    cloth.rotation.x = -Math.PI / 2;
    cloth.receiveShadow = true;
    this.scene.add(cloth);

    const wood = new THREE.MeshStandardMaterial({
      map: makeWoodTexture(),
      color: "#5a3824",
      roughness: 0.48,
      metalness: 0.05,
    });

    const railH = 0.055;
    const railT = 0.09;
    const outerL = TABLE_LENGTH + railT * 2 + 0.04;
    const outerW = TABLE_WIDTH + railT * 2 + 0.04;

    const longRail = new THREE.BoxGeometry(outerL, railH, railT);
    const shortRail = new THREE.BoxGeometry(railT, railH, TABLE_WIDTH + 0.02);

    const north = new THREE.Mesh(longRail, wood);
    north.position.set(0, railH / 2, HALF_WIDTH + railT / 2);
    const south = north.clone();
    south.position.z *= -1;
    const east = new THREE.Mesh(shortRail, wood);
    east.position.set(HALF_LENGTH + railT / 2, railH / 2, 0);
    const west = east.clone();
    west.position.x *= -1;
    for (const rail of [north, south, east, west]) {
      rail.castShadow = true;
      rail.receiveShadow = true;
      this.scene.add(rail);
    }

    const apron = new THREE.Mesh(
      new THREE.BoxGeometry(outerL + 0.04, 0.62, outerW + 0.04),
      new THREE.MeshStandardMaterial({ color: "#24160f", roughness: 0.7 }),
    );
    apron.position.y = -0.36;
    apron.receiveShadow = true;
    this.scene.add(apron);

    const pocketMat = new THREE.MeshStandardMaterial({ color: "#050403", roughness: 0.9 });
    for (const pocket of pockets()) {
      const hole = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.05, 0.1, 22), pocketMat);
      hole.position.set(pocket.x * 0.98, -0.01, pocket.y * 0.98);
      this.scene.add(hole);
    }

    // Diamond sights along the rails.
    const sightMat = new THREE.MeshStandardMaterial({ color: "#e7d3b0", roughness: 0.4 });
    for (let i = -3; i <= 3; i++) {
      if (i === 0) continue;
      for (const sign of [-1, 1]) {
        const sight = new THREE.Mesh(new THREE.CircleGeometry(0.008, 10), sightMat);
        sight.rotation.x = -Math.PI / 2;
        sight.position.set((i * TABLE_LENGTH) / 8, railH + 0.001, sign * (HALF_WIDTH + railT / 2));
        this.scene.add(sight);
      }
    }
  }

  private buildBalls(): void {
    for (let id = 0; id <= 15; id++) {
      const material = new THREE.MeshPhysicalMaterial({
        map: makeBallTexture(id),
        roughness: 0.14,
        metalness: 0.04,
        clearcoat: 1,
        clearcoatRoughness: 0.06,
        envMapIntensity: 1.45,
      });
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(BALL_RADIUS, 32, 24), material);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      // Start with the number facing up so the opening view is readable.
      this.scene.add(mesh);
      let label: THREE.Sprite | null = null;
      if (id !== 0) {
        label = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: makeNumberSprite(id),
            transparent: true,
            depthTest: false,
          }),
        );
        label.scale.set(0.05, 0.05, 1);
        label.center.set(0.5, 0.5);
        this.scene.add(label);
      }
      this.balls.set(id, { mesh, label, drop: 0 });
    }
  }

  private buildCue(): void {
    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.006, 0.01, 0.62, 12),
      new THREE.MeshStandardMaterial({ color: "#d7b48a", roughness: 0.4 }),
    );
    shaft.rotation.z = Math.PI / 2;
    shaft.position.x = -0.38;
    const butt = new THREE.Mesh(
      new THREE.CylinderGeometry(0.011, 0.013, 0.2, 12),
      new THREE.MeshStandardMaterial({ color: "#3b2418", roughness: 0.5 }),
    );
    butt.rotation.z = Math.PI / 2;
    butt.position.x = -0.76;
    this.cue.add(shaft, butt);
    this.cue.visible = false;
    this.scene.add(this.cue);
  }

  resize(): void {
    const width = this.canvas.clientWidth || window.innerWidth;
    const height = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
    this.frameCamera(width / Math.max(1, height), false);
  }

  private frameCamera(aspect: number, finalBall: boolean): void {
    const portrait = aspect < 1;
    const fov = THREE.MathUtils.degToRad(this.camera.fov);
    // Fit the long axis, with room for the rails, the cue, and the on-screen controls.
    const span = TABLE_LENGTH + (finalBall ? 0.45 : portrait ? 1.55 : 0.55);
    const fit = portrait ? span : span / Math.max(aspect, 1);
    const distance = (fit * 0.5) / Math.tan(fov * 0.5);
    const height = Math.max(finalBall ? 1.7 : 2.15, distance * 0.72);

    if (portrait) {
      // Long axis runs up the screen on a phone held upright.
      this.camera.up.set(1, 0, 0);
      this.camera.position.set(-0.35, height + 0.55, 0);
      this.camera.lookAt(0.05, 0, 0);
    } else {
      this.camera.up.set(0, 1, 0);
      this.camera.position.set(0, height, distance * 0.62);
      this.camera.lookAt(0, 0, -0.05);
    }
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
    for (const ball of state.balls) {
      const viewBall = this.balls.get(ball.id);
      if (!viewBall) continue;
      if (ball.pocketed) {
        viewBall.drop = Math.min(1, viewBall.drop + dt * 2.4);
        viewBall.mesh.position.set(ball.x, BALL_RADIUS - viewBall.drop * 0.16, ball.y);
        viewBall.mesh.visible = viewBall.drop < 1;
        if (viewBall.label) viewBall.label.visible = false;
      } else {
        viewBall.drop = 0;
        viewBall.mesh.visible = true;
        viewBall.mesh.position.set(ball.x, BALL_RADIUS, ball.y);
        this.spinMesh(viewBall.mesh, ball, dt);
        if (viewBall.label) {
          viewBall.label.visible = true;
          viewBall.label.position.set(ball.x, BALL_RADIUS + 0.03, ball.y);
        }
      }
    }

    const cue = state.balls.find((ball) => ball.id === 0);
    if (cue && view.showCue && !cue.pocketed) {
      this.cue.visible = true;
      this.cue.position.set(cue.x, BALL_RADIUS, cue.y);
      this.cue.rotation.y = -view.aimAngle;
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

    const aspect = this.camera.aspect;
    if (!view.reducedMotion) this.frameCamera(aspect, view.finalBall);
    else this.frameCamera(aspect, false);

    this.renderer.render(this.scene, this.camera);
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
