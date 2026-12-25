import * as THREE from "three";
import { HALF_LENGTH, HALF_WIDTH } from "../physics/table";
import { RAIL_THICKNESS } from "./framing";

interface Patron {
  body: THREE.Group;
  shadow: THREE.Mesh;
  role: "sit" | "talk" | "walk";
  speed: number;
  phase: number;
  lane: number;
  side: number;
}

function canvasTexture(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, width: number, height: number) => void,
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2D canvas is unavailable.");
  draw(ctx, width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  return texture;
}

function woodPanel(): THREE.CanvasTexture {
  return canvasTexture(96, 64, (ctx, width, height) => {
    ctx.fillStyle = "#4a2218";
    ctx.fillRect(0, 0, width, height);
    for (let x = 0; x < width; x += 8) {
      const mid = 1 - Math.abs(x + 4 - width / 2) / (width / 2);
      const warm = mid > 0.35;
      ctx.fillStyle = warm ? (x % 16 === 0 ? "#a34c34" : "#8a4030") : x % 16 === 0 ? "#6a3020" : "#4a2218";
      ctx.fillRect(x, 0, 7, height);
      ctx.fillStyle = "#2a1410";
      ctx.fillRect(x + 7, 0, 1, height);
      if (warm) {
        ctx.fillStyle = "#c4844a";
        ctx.fillRect(x + 1, 6, 1, height - 16);
        ctx.fillStyle = "#e8b878";
        ctx.fillRect(x + 2, 10, 1, 8);
      }
    }
    // Warm pool of lamp light across the middle of the panelling.
    ctx.fillStyle = "rgba(232, 184, 120, 0.18)";
    ctx.fillRect(18, 8, 60, 36);
    ctx.fillStyle = "#6a3020";
    ctx.fillRect(0, height - 8, width, 8);
    ctx.fillStyle = "#e8b878";
    ctx.fillRect(0, height - 8, width, 1);
  });
}

function shelfSprite(): THREE.CanvasTexture {
  return canvasTexture(96, 48, (ctx, width, height) => {
    ctx.clearRect(0, 0, width, height);
    const bottles: { x: number; h: number; w: number; color: string; neck: number }[] = [
      { x: 3, h: 20, w: 8, color: "#c47828", neck: 7 },
      { x: 15, h: 15, w: 9, color: "#1a6a38", neck: 4 },
      { x: 28, h: 22, w: 7, color: "#d7e2e6", neck: 8 },
      { x: 39, h: 13, w: 10, color: "#e8b878", neck: 3 },
      { x: 53, h: 21, w: 8, color: "#8a4030", neck: 8 },
      { x: 65, h: 16, w: 9, color: "#1a6a38", neck: 5 },
      { x: 78, h: 19, w: 7, color: "#c47828", neck: 6 },
      { x: 88, h: 12, w: 7, color: "#d7e2e6", neck: 3 },
    ];
    for (const row of [0, 22]) {
      ctx.fillStyle = "#6a3020";
      ctx.fillRect(0, row + 20, width, 3);
      ctx.fillStyle = "#c4844a";
      ctx.fillRect(0, row + 20, width, 1);
      for (const bottle of bottles) {
        const top = row + 20 - bottle.h;
        ctx.fillStyle = bottle.color;
        ctx.fillRect(bottle.x, top + bottle.neck, bottle.w, bottle.h - bottle.neck);
        ctx.fillRect(bottle.x + 1, top, Math.max(2, bottle.w - 2), bottle.neck);
        ctx.fillStyle = "#fff4d2";
        ctx.fillRect(bottle.x + 1, top + bottle.neck + 2, 1, 4);
        if (bottle.color === "#c47828") {
          ctx.fillStyle = "#f0d7a0";
          ctx.fillRect(bottle.x + 1, top + bottle.neck + 6, bottle.w - 2, 4);
        }
      }
    }
  });
}

function pictureSprite(): THREE.CanvasTexture {
  return canvasTexture(32, 24, (ctx) => {
    ctx.fillStyle = "#6a3020";
    ctx.fillRect(0, 0, 32, 24);
    ctx.fillStyle = "#c4a574";
    ctx.fillRect(2, 2, 28, 20);
    ctx.fillStyle = "#3a2418";
    ctx.fillRect(4, 4, 24, 16);
    ctx.fillStyle = "#c4844a";
    ctx.fillRect(8, 10, 6, 8);
    ctx.fillStyle = "#1a6a38";
    ctx.fillRect(16, 8, 8, 10);
    ctx.fillStyle = "#f0d7a0";
    ctx.fillRect(10, 8, 2, 2);
  });
}

function neonSprite(): THREE.CanvasTexture {
  return canvasTexture(48, 20, (ctx) => {
    ctx.clearRect(0, 0, 48, 20);
    ctx.fillStyle = "#2a1210";
    ctx.fillRect(0, 0, 48, 20);
    ctx.fillStyle = "#ff8a6a";
    // Soft glass-and-olive mark, no lettering and no brand.
    ctx.fillRect(8, 4, 2, 12);
    ctx.fillRect(8, 4, 10, 2);
    ctx.fillRect(16, 4, 2, 6);
    ctx.fillRect(12, 10, 6, 2);
    ctx.fillRect(14, 12, 2, 4);
    ctx.fillRect(28, 6, 12, 2);
    ctx.fillRect(28, 6, 2, 8);
    ctx.fillRect(38, 6, 2, 8);
    ctx.fillRect(30, 12, 8, 2);
    ctx.fillStyle = "#fff4d2";
    ctx.fillRect(9, 5, 1, 2);
    ctx.fillRect(29, 7, 1, 2);
  });
}

function counterSprite(): THREE.CanvasTexture {
  return canvasTexture(96, 32, (ctx, width, height) => {
    ctx.fillStyle = "#5a3420";
    ctx.fillRect(0, 8, width, height - 8);
    ctx.fillStyle = "#c4844a";
    ctx.fillRect(0, 6, width, 3);
    ctx.fillStyle = "#3a2418";
    ctx.fillRect(0, 9, width, 2);
    for (let x = 6; x < width; x += 18) {
      ctx.fillStyle = "#2a1810";
      ctx.fillRect(x, 22, 8, 10);
      ctx.fillStyle = "#6a3020";
      ctx.fillRect(x + 1, 18, 6, 5);
    }
    // Two tap handles behind the counter, then a pint, a tumbler, and a short glass.
    ctx.fillStyle = "#d7c4a4";
    ctx.fillRect(8, 0, 2, 8);
    ctx.fillRect(6, 0, 6, 2);
    ctx.fillRect(78, 0, 2, 8);
    ctx.fillRect(76, 0, 6, 2);
    // Pint, tumbler with ice, and a short whisky glass on the lit ledge.
    ctx.fillStyle = "#d7e2e6";
    ctx.fillRect(16, 0, 7, 7);
    ctx.fillStyle = "#e8b878";
    ctx.fillRect(17, 3, 5, 4);
    ctx.fillStyle = "#fff4d2";
    ctx.fillRect(17, 1, 1, 3);
    ctx.fillStyle = "#c8d4d8";
    ctx.fillRect(38, 1, 6, 6);
    ctx.fillStyle = "#f4efe4";
    ctx.fillRect(39, 2, 2, 2);
    ctx.fillRect(42, 3, 1, 2);
    ctx.fillStyle = "#c47828";
    ctx.fillRect(60, 2, 5, 5);
    ctx.fillStyle = "#fff4d2";
    ctx.fillRect(61, 3, 1, 2);
    // Coaster under the pint.
    ctx.fillStyle = "#6a3020";
    ctx.fillRect(15, 7, 9, 1);
  });
}

function floorTexture(): THREE.CanvasTexture {
  return canvasTexture(64, 64, (ctx) => {
    ctx.fillStyle = "#5a3420";
    ctx.fillRect(0, 0, 64, 64);
    for (let y = 0; y < 64; y += 8) {
      ctx.fillStyle = y % 16 === 0 ? "#6e4024" : "#4a2e1c";
      ctx.fillRect(0, y, 64, 7);
    }
  });
}

function sprite(map: THREE.CanvasTexture, width: number, height: number): THREE.Mesh {
  const material = new THREE.MeshBasicMaterial({
    map,
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    fog: false,
  });
  return new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
}

function wall(map: THREE.CanvasTexture, width: number, height: number): THREE.Mesh {
  const texture = map.clone();
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(width / 1.6, height / 1.1);
  texture.needsUpdate = true;
  return new THREE.Mesh(
    new THREE.PlaneGeometry(width, height),
    new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide, fog: false }),
  );
}

function cloth(color: string): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.78, metalness: 0.02, fog: false });
}

function makePatron(seed: number): Patron {
  const body = new THREE.Group();
  const shirts = ["#2c3a52", "#5a2828", "#243c30", "#3e3224", "#322844", "#4a3428", "#2a3a40", "#4a2838"];
  const pants = ["#1c1410", "#161c22", "#221810", "#141210", "#1a1814", "#241c16", "#181410", "#201814"];
  const skins = ["#d4a078", "#a56b48", "#ebc49a", "#8a5a3c", "#c9926c", "#b87a52", "#e0b48a", "#9a6244"];
  const hairs = ["#1a100c", "#3a2418", "#6a4a28", "#241810", "#4a3020", "#8a6a40", "#2a1810", "#5a4030"];
  const shirt = cloth(shirts[seed % shirts.length]!);
  const pant = cloth(pants[seed % pants.length]!);
  const skin = cloth(skins[seed % skins.length]!);
  const hairMat = cloth(hairs[seed % hairs.length]!);
  const rim = new THREE.MeshBasicMaterial({ color: "#e0a060", transparent: true, opacity: 0.28, fog: false });
  const wide = 0.22 + (seed % 4) * 0.035;
  const tall = 0.5 + (seed % 5) * 0.045;
  const glow = new THREE.Mesh(new THREE.BoxGeometry(wide + 0.05, tall + 0.1, 0.03), rim);
  glow.position.set(0, 0.3 + tall * 0.5, -0.11);
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(wide * 0.48, wide * 0.56, tall, 8), shirt);
  torso.position.y = 0.3 + tall * 0.5;
  const shoulder = new THREE.Mesh(new THREE.SphereGeometry(wide * 0.52, 8, 6), shirt);
  shoulder.position.y = torso.position.y + tall * 0.38;
  shoulder.scale.set(1.15, 0.42, 0.72);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.06, 8), skin);
  neck.position.y = torso.position.y + tall * 0.5 + 0.02;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.092, 12, 10), skin);
  head.position.y = neck.position.y + 0.1;
  head.scale.set(0.92, 1.08, 0.88);
  const hairStyle = seed % 4;
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.096, 10, 8), hairMat);
  cap.position.y = head.position.y + (hairStyle === 1 ? 0.028 : 0.046);
  cap.scale.set(1.02, hairStyle === 1 ? 0.38 : hairStyle === 2 ? 0.95 : 0.62, 0.98);
  const eyeMat = new THREE.MeshBasicMaterial({ color: "#1a120c", fog: false });
  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.01, 6, 5), eyeMat);
  eyeL.position.set(-0.028, 0.01, 0.078);
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.028;
  head.add(eyeL, eyeR);
  const fall =
    hairStyle === 2
      ? new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.05, 0.16, 8), hairMat)
      : hairStyle === 3
        ? new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), hairMat)
        : null;
  if (fall && hairStyle === 2) fall.position.set(0, head.position.y - 0.04, -0.07);
  if (fall && hairStyle === 3) fall.position.set(0, head.position.y + 0.08, -0.02);
  const legL = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.042, 0.5, 7), pant);
  legL.position.set(-0.06, 0.25, 0);
  const legR = legL.clone();
  legR.position.x = 0.06;
  const armL = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.38, 7), shirt);
  armL.position.set(-(wide * 0.5 + 0.03), torso.position.y - 0.02, 0);
  const armR = armL.clone();
  armR.position.x = wide * 0.5 + 0.03;
  const hand = new THREE.Mesh(new THREE.SphereGeometry(0.028, 7, 6), skin);
  hand.position.set(armR.position.x, armR.position.y - 0.2, 0.02);
  body.add(glow, torso, shoulder, neck, head, cap, legL, legR, armL, armR, hand);
  if (fall) body.add(fall);
  if (seed % 2 === 0 || seed % 3 === 1) {
    const drink = new THREE.Mesh(
      new THREE.CylinderGeometry(0.02, 0.016, 0.065, 10),
      new THREE.MeshStandardMaterial({
        color: seed % 4 === 0 ? "#c47828" : "#e8c878",
        roughness: 0.25,
        metalness: 0.05,
        transparent: true,
        opacity: 0.88,
        fog: false,
      }),
    );
    drink.position.set(wide * 0.5 + 0.08, torso.position.y - 0.08, 0.07);
    body.add(drink);
  }

  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.38, 18),
    new THREE.MeshBasicMaterial({ color: "#120c09", transparent: true, opacity: 0.5, depthWrite: false, fog: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = -0.765;

  const roles: Patron["role"][] = ["sit", "talk", "talk", "walk", "walk", "walk", "sit", "walk"];
  return {
    body,
    shadow,
    role: roles[seed % roles.length] ?? "walk",
    speed: 0.14 + (seed % 5) * 0.028,
    phase: seed * 1.7,
    lane: seed % 3,
    side: seed % 2 === 0 ? 1 : -1,
  };
}

/** Dim bar around the table. Top view keeps the cloth clear and shows floor shadows. */
export class BarRoom {
  readonly group = new THREE.Group();
  private readonly patrons: Patron[] = [];
  private readonly behindOnly = new THREE.Group();
  private time = 0;

  constructor(quality: "high" | "low" = "high") {
    const panel = woodPanel();
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(14, 14),
      new THREE.MeshBasicMaterial({ map: floorTexture(), fog: false }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.79;
    this.group.add(floor);

    // Far enough that the follow camera stays inside the room.
    const foot = wall(panel, 9.2, 3.6);
    foot.position.set(4.3, 0.8, 0);
    foot.rotation.y = -Math.PI / 2;
    const head = wall(panel, 9.2, 3.6);
    head.position.set(-4.3, 0.8, 0);
    head.rotation.y = Math.PI / 2;
    const left = wall(panel, 9.2, 3.6);
    left.position.set(0, 0.8, 3.4);
    left.rotation.y = Math.PI;
    const right = wall(panel, 9.2, 3.6);
    right.position.set(0, 0.8, -3.4);
    this.behindOnly.add(foot, head, left, right);

    const shelves = shelfSprite();
    const placeShelf = (x: number, z: number, yaw: number) => {
      const mesh = sprite(shelves, 2.4, 1.15);
      mesh.position.set(x, 0.85, z);
      mesh.rotation.y = yaw;
      this.behindOnly.add(mesh);
    };
    placeShelf(HALF_LENGTH + RAIL_THICKNESS + 0.68, 0, -Math.PI / 2);
    placeShelf(0.2, HALF_WIDTH + RAIL_THICKNESS + 0.9, Math.PI);
    placeShelf(-0.15, -(HALF_WIDTH + RAIL_THICKNESS + 0.9), 0);
    placeShelf(0.2, 3.32, Math.PI);
    placeShelf(-0.15, -3.32, 0);

    const picture = sprite(pictureSprite(), 0.55, 0.42);
    picture.position.set(-(HALF_LENGTH + RAIL_THICKNESS + 0.8), 1.15, 0.7);
    picture.rotation.y = Math.PI / 2;
    this.behindOnly.add(picture);
    const pictureSide = sprite(pictureSprite(), 0.5, 0.38);
    pictureSide.position.set(-1.3, 1.2, HALF_WIDTH + RAIL_THICKNESS + 0.9);
    pictureSide.rotation.y = Math.PI;
    this.behindOnly.add(pictureSide);

    const neon = sprite(neonSprite(), 0.9, 0.38);
    neon.position.set(1.15, 1.45, -(HALF_WIDTH + RAIL_THICKNESS + 0.9));
    this.behindOnly.add(neon);
    const neonFoot = sprite(neonSprite(), 0.85, 0.36);
    neonFoot.position.set(HALF_LENGTH + RAIL_THICKNESS + 0.68, 1.55, -1.35);
    neonFoot.rotation.y = -Math.PI / 2;
    this.behindOnly.add(neonFoot);

    const counter = sprite(counterSprite(), 2.8, 0.85);
    counter.position.set(HALF_LENGTH + RAIL_THICKNESS + 0.42, 0.05, 0);
    counter.rotation.y = -Math.PI / 2;
    this.behindOnly.add(counter);

    const ledge = new THREE.Mesh(
      new THREE.BoxGeometry(0.22, 0.06, 2.6),
      new THREE.MeshBasicMaterial({ color: "#e8b878", fog: false }),
    );
    ledge.position.set(HALF_LENGTH + RAIL_THICKNESS + 0.38, 0.28, 0);
    this.behindOnly.add(ledge);

    // Detailed amber bottle on the foot ledge, with a pale label.
    const bottle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.035, 0.04, 0.2, 8),
      new THREE.MeshBasicMaterial({ color: "#c47828", fog: false }),
    );
    bottle.position.set(HALF_LENGTH + RAIL_THICKNESS + 0.34, 0.4, 0.55);
    const neck = new THREE.Mesh(
      new THREE.CylinderGeometry(0.014, 0.018, 0.08, 8),
      new THREE.MeshBasicMaterial({ color: "#c47828", fog: false }),
    );
    neck.position.set(bottle.position.x, 0.53, bottle.position.z);
    const label = new THREE.Mesh(
      new THREE.PlaneGeometry(0.05, 0.06),
      new THREE.MeshBasicMaterial({ color: "#f0d7a0", fog: false }),
    );
    label.position.set(bottle.position.x - 0.038, 0.4, bottle.position.z);
    label.rotation.y = -Math.PI / 2;
    this.behindOnly.add(bottle, neck, label);

    for (let i = 0; i < 8; i++) {
      const patron = makePatron(i);
      this.patrons.push(patron);
      this.behindOnly.add(patron.body);
      this.group.add(patron.shadow);
    }

    const wood = new THREE.MeshStandardMaterial({ color: "#6a3c24", roughness: 0.62, fog: false });
    const woodDark = new THREE.MeshStandardMaterial({ color: "#3a2216", roughness: 0.7, fog: false });
    const brass = new THREE.MeshStandardMaterial({ color: "#c4a060", roughness: 0.35, metalness: 0.55, fog: false });
    const barBody = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.62, 2.7), woodDark);
    barBody.position.set(HALF_LENGTH + RAIL_THICKNESS + 0.72, -0.28, 0);
    const barTop = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.05, 2.82), wood);
    barTop.position.set(HALF_LENGTH + RAIL_THICKNESS + 0.72, 0.05, 0);
    this.behindOnly.add(barBody, barTop);
    for (const z of [-0.7, 0.15, 0.85]) {
      const stool = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.06, 12), wood);
      stool.position.set(HALF_LENGTH + RAIL_THICKNESS + 0.38, -0.42, z);
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.36, 8), woodDark);
      post.position.set(stool.position.x, -0.62, z);
      this.behindOnly.add(stool, post);
    }
    for (const z of [-0.35, 0.35]) {
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.014, 0.16, 8), brass);
      stem.position.set(HALF_LENGTH + RAIL_THICKNESS + 0.62, 0.16, z);
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.09, 0.018), wood);
      handle.position.set(stem.position.x, 0.26, z);
      this.behindOnly.add(stem, handle);
    }

    const bottleColors = ["#c47828", "#1f6a3a", "#d7e2e6", "#8a3030", "#e0b060", "#3a5080"];
    const addShelfBottle = (x: number, y: number, z: number, color: string, tall: number) => {
      const body = new THREE.Mesh(
        new THREE.CylinderGeometry(0.028, 0.032, tall, 8),
        new THREE.MeshStandardMaterial({ color, roughness: 0.28, metalness: 0.08, fog: false }),
      );
      body.position.set(x, y + tall * 0.5, z);
      const neck = new THREE.Mesh(
        new THREE.CylinderGeometry(0.01, 0.014, 0.05, 8),
        new THREE.MeshStandardMaterial({ color, roughness: 0.3, fog: false }),
      );
      neck.position.set(x, y + tall + 0.02, z);
      this.behindOnly.add(body, neck);
    };
    for (let i = 0; i < 7; i++) {
      addShelfBottle(HALF_LENGTH + RAIL_THICKNESS + 0.78, 0.72, -1.05 + i * 0.32, bottleColors[i % bottleColors.length]!, 0.16 + (i % 3) * 0.03);
      addShelfBottle(-1.2 + i * 0.38, 0.78, HALF_WIDTH + RAIL_THICKNESS + 0.95, bottleColors[(i + 2) % bottleColors.length]!, 0.15 + (i % 2) * 0.04);
      addShelfBottle(-1.1 + i * 0.36, 0.78, -(HALF_WIDTH + RAIL_THICKNESS + 0.95), bottleColors[(i + 4) % bottleColors.length]!, 0.14 + (i % 3) * 0.035);
    }

    for (const [x, z, yaw] of [
      [-1.6, HALF_WIDTH + RAIL_THICKNESS + 0.92, Math.PI],
      [1.5, -(HALF_WIDTH + RAIL_THICKNESS + 0.92), 0],
      [-(HALF_LENGTH + RAIL_THICKNESS + 0.85), -0.9, Math.PI / 2],
    ] as const) {
      const lamp = new THREE.Mesh(
        new THREE.SphereGeometry(0.06, 10, 8),
        new THREE.MeshBasicMaterial({ color: "#ffd7a0", fog: false }),
      );
      lamp.position.set(x, 1.35, z);
      const shade = new THREE.Mesh(
        new THREE.CylinderGeometry(0.04, 0.09, 0.08, 10, 1, true),
        new THREE.MeshStandardMaterial({ color: "#3d6a38", roughness: 0.6, side: THREE.DoubleSide, fog: false }),
      );
      shade.position.set(x, 1.4, z);
      shade.rotation.y = yaw;
      this.behindOnly.add(lamp, shade);
    }

    const labelMap = canvasTexture(64, 40, (ctx) => {
      ctx.fillStyle = "#f3e2b8";
      ctx.fillRect(0, 0, 64, 40);
      ctx.fillStyle = "#6a3020";
      ctx.fillRect(4, 4, 56, 2);
      ctx.fillRect(4, 34, 56, 2);
      ctx.fillStyle = "#3a2216";
      ctx.font = "bold 11px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("LANTERN", 32, 18);
      ctx.font = "8px sans-serif";
      ctx.fillText("AMBER", 32, 30);
    });

    const addGlass = (x: number, z: number, kind: "pint" | "tumbler" | "bottle", yaw = 0) => {
      const coaster = new THREE.Mesh(
        new THREE.CylinderGeometry(0.07, 0.07, 0.01, 18),
        new THREE.MeshStandardMaterial({ color: "#5a3420", roughness: 0.8, fog: false }),
      );
      coaster.position.set(x, 0.318, z);
      this.behindOnly.add(coaster);
      if (kind === "bottle") {
        const glassMat = new THREE.MeshStandardMaterial({
          color: "#c47828",
          roughness: 0.18,
          metalness: 0.05,
          transparent: true,
          opacity: 0.82,
          fog: false,
        });
        const body = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.042, 0.2, 14), glassMat);
        body.position.set(x, 0.43, z);
        const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.038, 12, 8), glassMat);
        shoulder.position.set(x, 0.52, z);
        shoulder.scale.set(1, 0.55, 1);
        const neck = new THREE.Mesh(
          new THREE.CylinderGeometry(0.014, 0.018, 0.09, 10),
          glassMat,
        );
        neck.position.set(x, 0.58, z);
        const cap = new THREE.Mesh(
          new THREE.CylinderGeometry(0.016, 0.016, 0.018, 10),
          new THREE.MeshStandardMaterial({ color: "#d7b48a", roughness: 0.4, metalness: 0.3, fog: false }),
        );
        cap.position.set(x, 0.632, z);
        const label = new THREE.Mesh(
          new THREE.PlaneGeometry(0.062, 0.04),
          new THREE.MeshBasicMaterial({ map: labelMap, fog: false }),
        );
        label.position.set(x + Math.sin(yaw) * 0.04, 0.43, z + Math.cos(yaw) * 0.04);
        label.rotation.y = yaw;
        this.behindOnly.add(body, shoulder, neck, cap, label);
        return;
      }
      const tall = kind === "pint";
      const glass = new THREE.Mesh(
        new THREE.CylinderGeometry(tall ? 0.042 : 0.038, tall ? 0.03 : 0.032, tall ? 0.15 : 0.095, 16, 1, true),
        new THREE.MeshStandardMaterial({
          color: "#e7eef0",
          roughness: 0.08,
          metalness: 0.05,
          transparent: true,
          opacity: 0.28,
          side: THREE.DoubleSide,
          depthWrite: false,
          fog: false,
        }),
      );
      glass.position.set(x, tall ? 0.4 : 0.372, z);
      const liquid = new THREE.Mesh(
        new THREE.CylinderGeometry(tall ? 0.034 : 0.03, tall ? 0.026 : 0.028, tall ? 0.085 : 0.046, 14),
        new THREE.MeshStandardMaterial({
          color: tall ? "#d4923a" : "#b86a28",
          roughness: 0.22,
          transparent: true,
          opacity: 0.9,
          fog: false,
        }),
      );
      liquid.position.set(x, tall ? 0.372 : 0.352, z);
      const rim = new THREE.Mesh(
        new THREE.TorusGeometry(tall ? 0.041 : 0.037, 0.004, 6, 18),
        new THREE.MeshBasicMaterial({ color: "#fff6e4", fog: false }),
      );
      rim.rotation.x = Math.PI / 2;
      rim.position.set(x, tall ? 0.474 : 0.418, z);
      this.behindOnly.add(glass, liquid, rim);
      if (kind === "tumbler") {
        for (const [dx, dz, dy] of [[-0.01, 0.006, 0.378], [0.011, -0.004, 0.386], [0.0, 0.0, 0.392]] as const) {
          const ice = new THREE.Mesh(
            new THREE.BoxGeometry(0.02, 0.02, 0.02),
            new THREE.MeshStandardMaterial({
              color: "#f7fbff",
              roughness: 0.15,
              transparent: true,
              opacity: 0.78,
              fog: false,
            }),
          );
          ice.position.set(x + dx, dy, z + dz);
          ice.rotation.y = 0.4;
          this.behindOnly.add(ice);
        }
      } else {
        const foam = new THREE.Mesh(
          new THREE.CylinderGeometry(0.034, 0.034, 0.018, 14),
          new THREE.MeshStandardMaterial({ color: "#f4efe4", roughness: 0.85, fog: false }),
        );
        foam.position.set(x, 0.422, z);
        this.behindOnly.add(foam);
      }
    };
    const side = HALF_WIDTH + RAIL_THICKNESS + 0.4;
    addGlass(HALF_LENGTH + RAIL_THICKNESS + 0.36, -0.85, "pint");
    addGlass(HALF_LENGTH + RAIL_THICKNESS + 0.36, -0.55, "tumbler");
    addGlass(HALF_LENGTH + RAIL_THICKNESS + 0.36, 0.7, "bottle", -Math.PI / 2);
    addGlass(0.62, side, "pint");
    addGlass(0.28, side, "tumbler");
    addGlass(-0.42, -side, "bottle", Math.PI);
    addGlass(-0.08, -side, "pint");
    addGlass(0.7, -side, "tumbler");

    if (quality === "high") {
      const glow = new THREE.PointLight("#ffc48a", 1.1, 4.2);
      glow.position.set(1.4, 0.9, 0);
      this.behindOnly.add(glow);
    }
    this.group.add(this.behindOnly);
    if (quality === "low") this.flattenMaterials();
  }

  /** Phones draw the bar unlit so a slowed device can keep the table moving. */
  private flattenMaterials(): void {
    this.group.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      const current = object.material;
      if (!(current instanceof THREE.MeshStandardMaterial)) return;
      object.material = new THREE.MeshBasicMaterial({
        color: current.color,
        map: current.map,
        transparent: current.transparent,
        opacity: current.opacity,
        side: current.side,
        depthWrite: current.depthWrite,
        fog: false,
      });
      current.dispose();
    });
  }

  update(dt: number, cameraMode: "behind" | "top", reducedMotion: boolean): void {
    if (!reducedMotion) this.time += dt;
    const top = cameraMode === "top";
    this.behindOnly.visible = !top;

    for (const patron of this.patrons) {
      const t = this.time * patron.speed + patron.phase;
      let x: number;
      let z: number;
      if (patron.role === "sit") {
        x = HALF_LENGTH + RAIL_THICKNESS + 0.22;
        z = patron.side * 0.55;
        patron.body.rotation.y = -Math.PI / 2;
        patron.body.position.y = -0.92;
      } else if (patron.role === "talk") {
        x = HALF_LENGTH + RAIL_THICKNESS + 0.28;
        z = patron.side * 0.72;
        patron.body.rotation.y = patron.side > 0 ? -2.4 : 2.4;
        patron.body.position.y = -0.78;
      } else {
        const span = 1.55;
        const travel = ((t % (span * 2)) + span * 2) % (span * 2);
        const going = travel < span;
        const along = (going ? travel : span * 2 - travel) - span;
        if (patron.lane === 0) {
          x = HALF_LENGTH + RAIL_THICKNESS + 0.5;
          z = along;
          patron.body.rotation.y = going ? 0 : Math.PI;
        } else if (patron.lane === 1) {
          x = along * 0.7;
          z = HALF_WIDTH + RAIL_THICKNESS + 0.55;
          patron.body.rotation.y = going ? Math.PI / 2 : -Math.PI / 2;
        } else {
          x = along * 0.7;
          z = -(HALF_WIDTH + RAIL_THICKNESS + 0.55);
          patron.body.rotation.y = going ? -Math.PI / 2 : Math.PI / 2;
        }
        patron.body.position.y = -0.78;
      }
      patron.body.position.x = x;
      patron.body.position.z = z;

      // Top view shows the shadow on the floor around the table, drifting with the person.
      const shadowX = top
        ? Math.sin(t * 0.7 + patron.phase) * (HALF_LENGTH * 0.78)
        : x;
      const shadowZ = top
        ? patron.side * (HALF_WIDTH + RAIL_THICKNESS + 0.34) + Math.cos(t * 0.55) * 0.08
        : z;
      patron.shadow.position.set(shadowX, -0.755, shadowZ);
      patron.shadow.scale.setScalar(top ? 1.35 : 1);
      patron.shadow.visible = true;
      patron.body.visible = !top;

      if (!reducedMotion) {
        const limbs = patron.body.children;
        const swing = patron.role === "walk" ? Math.sin(t * 6) * 0.35 : Math.sin(t * 1.4) * 0.12;
        // glow, torso, head, cap, legL, legR, armL, armR
        // glow, torso, shoulder, neck, head, cap, legL, legR, armL, armR, hand
        if (limbs[6]) limbs[6].rotation.x = patron.role === "sit" ? 1.15 : swing;
        if (limbs[7]) limbs[7].rotation.x = patron.role === "sit" ? 1.15 : -swing;
        if (limbs[8]) limbs[8].rotation.x = patron.role === "talk" ? -0.55 + Math.sin(t * 2.2) * 0.35 : swing * 0.6;
        if (limbs[9]) limbs[9].rotation.z = patron.role === "talk" ? Math.sin(t * 1.7) * 0.45 : 0;
        if (patron.role === "sit" && limbs[5]) limbs[5].rotation.z = Math.sin(t * 1.1) * 0.06;
        if (patron.role === "talk") patron.body.rotation.z = Math.sin(t * 0.8) * 0.04;
      }
    }
  }
}
