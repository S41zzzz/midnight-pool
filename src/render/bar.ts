import * as THREE from "three";
import { HALF_LENGTH, HALF_WIDTH } from "../physics/table";
import { RAIL_THICKNESS } from "./framing";

interface Patron {
  body: THREE.Group;
  shadow: THREE.Mesh;
  path: "walk" | "stand";
  speed: number;
  phase: number;
  lane: number;
  side: number;
}

function woodPanel(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2D canvas is unavailable.");
  ctx.fillStyle = "#3a2418";
  ctx.fillRect(0, 0, 64, 64);
  for (let x = 0; x < 64; x += 8) {
    ctx.fillStyle = x % 16 === 0 ? "#4a2e1c" : "#2e1c12";
    ctx.fillRect(x, 0, 7, 64);
    ctx.fillStyle = "#1a100c";
    ctx.fillRect(x + 7, 0, 1, 64);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(6, 3);
  return texture;
}

function bottle(color: string, height: number): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.028, 0.032, height, 6),
    new THREE.MeshBasicMaterial({ color }),
  );
  mesh.castShadow = true;
  return mesh;
}

function glass(): THREE.Mesh {
  return new THREE.Mesh(
    new THREE.CylinderGeometry(0.026, 0.02, 0.07, 6),
    new THREE.MeshBasicMaterial({ color: "#f0d7a0" }),
  );
}

function makePatron(seed: number): Patron {
  const body = new THREE.Group();
  const shade = seed % 2 === 0 ? "#6a4630" : "#7a5236";
  const mat = new THREE.MeshBasicMaterial({ color: shade });
  const tall = 1.45 + (seed % 4) * 0.08;
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.62, 0.16), mat);
  torso.position.y = 0.78;
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.18, 0.16), mat);
  head.position.y = 1.2;
  const legL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.48, 0.08), mat);
  legL.position.set(-0.07, 0.24, 0);
  const legR = legL.clone();
  legR.position.x = 0.07;
  body.add(torso, head, legL, legR);
  // Short enough to stay in the behind-ball frame above the far rail.
  body.scale.setScalar((tall / 1.45) * 0.42);

  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.28, 8),
    new THREE.MeshBasicMaterial({ color: "#050302", transparent: true, opacity: 0.38, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = -0.77;

  return {
    body,
    shadow,
    path: seed % 3 === 0 ? "stand" : "walk",
    speed: 0.18 + (seed % 5) * 0.035,
    phase: seed * 1.7,
    lane: -2.4 - (seed % 3) * 0.35,
    side: seed % 2 === 0 ? 1 : -1,
  };
}

/** Dim bar around the table. Top view keeps only hints that stay off the cloth. */
export class BarRoom {
  readonly group = new THREE.Group();
  private readonly patrons: Patron[] = [];
  private readonly behindOnly = new THREE.Group();
  private readonly topHints = new THREE.Group();
  private time = 0;

  constructor() {
    const panel = new THREE.MeshBasicMaterial({ map: woodPanel() });
    // The behind-ball camera looks toward the foot rail, so the bar sits just past it.
    const back = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 1.15), panel);
    back.position.set(2.05, 0.28, 0);
    back.rotation.y = -Math.PI / 2;
    this.behindOnly.add(back);

    const counter = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.42, 2.8),
      new THREE.MeshBasicMaterial({ color: "#8a5532" }),
    );
    counter.position.set(1.62, -0.18, 0);
    counter.castShadow = true;
    this.behindOnly.add(counter);

    const shelfMat = new THREE.MeshBasicMaterial({ color: "#5a3420" });
    for (let row = 0; row < 2; row++) {
      const shelfY = 0.08 + row * 0.18;
      const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.035, 2.2), shelfMat);
      shelf.position.set(1.86, shelfY, 0);
      this.behindOnly.add(shelf);
      for (let i = 0; i < 7; i++) {
        const colors = ["#6b3a22", "#1f4a32", "#7a2430", "#c4a574", "#3a2418"];
        const height = i % 3 === 0 ? 0.07 : 0.12 + (i % 3) * 0.02;
        const item = i % 3 === 0 ? glass() : bottle(colors[i % colors.length] ?? "#6b3a22", height);
        item.position.set(1.86, shelfY + 0.02 + height / 2, -1.05 + i * 0.35);
        this.behindOnly.add(item);
      }
    }

    // Unlabelled bottles and glasses on the counter. No brand marks.
    for (let i = 0; i < 5; i++) {
      const drink = i % 2 === 0 ? bottle("#8a5532", 0.14) : glass();
      drink.position.set(1.58, 0.12, -0.9 + i * 0.42);
      this.behindOnly.add(drink);
    }

    const sideTable = (x: number, z: number) => {
      const top = new THREE.Mesh(
        new THREE.CylinderGeometry(0.28, 0.28, 0.04, 8),
        new THREE.MeshStandardMaterial({ color: "#5a3420", roughness: 0.7 }),
      );
      top.position.set(x, -0.42, z);
      const stem = new THREE.Mesh(
        new THREE.CylinderGeometry(0.04, 0.05, 0.34, 6),
        new THREE.MeshStandardMaterial({ color: "#2a1a12", roughness: 0.8 }),
      );
      stem.position.set(x, -0.6, z);
      this.group.add(top, stem);
      const drink = glass();
      drink.position.set(x + 0.06, -0.36, z);
      this.group.add(drink);
    };
    sideTable(-2.15, 0.9);
    sideTable(2.2, -0.7);

    // Drinks on the outer rail, clear of the cloth and the aim line.
    const railZ = HALF_WIDTH + RAIL_THICKNESS * 0.55;
    for (const sign of [-1, 1]) {
      const drink = glass();
      drink.position.set(sign * 0.72, 0.1, sign * railZ);
      this.topHints.add(drink);
      const bottleMesh = bottle("#6b3a22", 0.16);
      bottleMesh.position.set(sign * -0.95, 0.14, sign * railZ);
      this.topHints.add(bottleMesh);
    }

    for (let i = 0; i < 6; i++) {
      const patron = makePatron(i + 1);
      this.patrons.push(patron);
      this.behindOnly.add(patron.body);
      this.group.add(patron.shadow);
    }

    const glow = new THREE.PointLight("#ffc48a", 1.4, 3.2);
    glow.position.set(1.7, 0.55, 0);
    this.behindOnly.add(glow);
    this.group.add(this.behindOnly, this.topHints);
  }

  update(dt: number, cameraMode: "behind" | "top", reducedMotion: boolean): void {
    if (!reducedMotion) this.time += dt;
    const top = cameraMode === "top";
    this.behindOnly.visible = !top;
    this.topHints.visible = true;

    for (const patron of this.patrons) {
      const t = this.time * patron.speed + patron.phase;
      let x: number;
      let z: number;
      if (patron.path === "stand") {
        x = 1.92;
        z = patron.side * (0.55 + (patron.phase % 0.3));
        patron.body.rotation.y = patron.side > 0 ? -0.4 : 0.4;
      } else {
        const span = 1.35;
        const travel = ((t % (span * 2)) + span * 2) % (span * 2);
        const going = travel < span;
        z = (going ? travel : span * 2 - travel) - span;
        x = 1.98 + Math.sin(t * 0.7) * 0.04;
        patron.body.rotation.y = going ? 0 : Math.PI;
      }
      patron.body.position.set(x, -0.78, z);
      // Top view only shows the shadow, on the floor past the foot rail.
      patron.shadow.position.set(top ? HALF_LENGTH + RAIL_THICKNESS + 0.28 : x, -0.77, z);
      patron.shadow.visible = true;
      patron.body.visible = !top;
      if (!reducedMotion && patron.path === "walk") {
        const swing = Math.sin(t * 6) * 0.25;
        const legs = patron.body.children;
        if (legs[2]) legs[2].rotation.x = swing;
        if (legs[3]) legs[3].rotation.x = -swing;
      }
    }
  }
}
