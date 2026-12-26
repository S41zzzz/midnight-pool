import * as THREE from "three";
import { HALF_LENGTH, HALF_WIDTH } from "../physics/table";
import { RAIL_THICKNESS } from "./framing";

interface Patron {
  body: THREE.Group;
  shadow: THREE.Mesh;
  phase: number;
  homeX: number;
  homeZ: number;
  yaw: number;
}

const FLOOR_Y = -0.79;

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
    ctx.fillStyle = "#3a1016";
    ctx.fillRect(0, 0, width, height);
    for (let x = 0; x < width; x += 8) {
      ctx.fillStyle = x % 16 === 0 ? "#5a1c24" : "#48141c";
      ctx.fillRect(x, 0, 7, height);
      ctx.fillStyle = "#22080c";
      ctx.fillRect(x + 7, 0, 1, height);
      ctx.fillStyle = "rgba(90, 40, 36, 0.35)";
      ctx.fillRect(x + 2, 8, 1, height - 18);
    }
    ctx.fillStyle = "#2a0c10";
    ctx.fillRect(0, height - 8, width, 8);
    ctx.fillStyle = "#6a4030";
    ctx.fillRect(0, height - 8, width, 1);
  });
}

function tilePanel(): THREE.CanvasTexture {
  return canvasTexture(64, 48, (ctx, width, height) => {
    ctx.fillStyle = "#6a2430";
    ctx.fillRect(0, 0, width, height);
    for (let y = 0; y < height; y += 8) {
      for (let x = 0; x < width; x += 8) {
        ctx.fillStyle = ((x + y) / 8) % 2 === 0 ? "#7a3040" : "#5a1c28";
        ctx.fillRect(x + 1, y + 1, 6, 6);
      }
    }
    const wash = ctx.createLinearGradient(0, 0, 0, height);
    wash.addColorStop(0, "rgba(255, 196, 120, 0.42)");
    wash.addColorStop(1, "rgba(90, 28, 32, 0.08)");
    ctx.fillStyle = wash;
    ctx.fillRect(0, 0, width, height);
  });
}

function pictureSprite(seed: number): THREE.CanvasTexture {
  return canvasTexture(40, 30, (ctx) => {
    ctx.fillStyle = "#1a1210";
    ctx.fillRect(0, 0, 40, 30);
    ctx.fillStyle = "#8a6840";
    ctx.fillRect(1, 1, 38, 28);
    ctx.fillStyle = seed % 2 === 0 ? "#2a1014" : "#1c1418";
    ctx.fillRect(3, 3, 34, 24);
    ctx.fillStyle = "#6a3030";
    ctx.fillRect(8, 12, 10, 12);
    ctx.fillStyle = "#3a2824";
    ctx.fillRect(20, 8, 12, 16);
    ctx.fillStyle = "#c4a070";
    ctx.fillRect(11, 10, 3, 3);
  });
}

function floorTexture(): THREE.CanvasTexture {
  return canvasTexture(64, 64, (ctx) => {
    ctx.fillStyle = "#1a1012";
    ctx.fillRect(0, 0, 64, 64);
    for (let y = 0; y < 64; y += 8) {
      ctx.fillStyle = y % 16 === 0 ? "#221418" : "#160e10";
      ctx.fillRect(0, y, 64, 7);
    }
  });
}

/** Loose brushstroke figure. Every person carries one small red accent. */
function painterTexture(seed: number): THREE.CanvasTexture {
  return canvasTexture(96, 192, (ctx, width, height) => {
    ctx.clearRect(0, 0, width, height);
    const ink = ["#121014", "#1a181c", "#222024", "#2a282c", "#161418", "#1e1c20"][seed % 6]!;
    const mid = ["#343238", "#3e3c42", "#2c2a30"][seed % 3]!;
    const red = ["#9a2834", "#b03840", "#7a2030", "#c04848"][seed % 4]!;
    const stroke = (x: number, y: number, w: number, h: number, color: string, tilt: number) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(tilt);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.ellipse(0, 0, w, h, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };
    stroke(38, 148, 9, 32, ink, -0.1);
    stroke(58, 150, 9, 30, mid, 0.12);
    stroke(48, 96, 20, 38, ink, (seed % 5) * 0.04 - 0.08);
    stroke(48, 72, 24, 14, mid, 0.05);
    stroke(26, 92, 7, 24, ink, 0.42);
    stroke(70, 88, 7, 22, mid, -0.36);
    stroke(49, 42, 13, 16, ink, 0.04);
    stroke(49, 28, 14, 10, mid, -0.06);
    const accent = seed % 5;
    if (accent === 0) stroke(48, 70, 3.2, 16, red, 0.02);
    else if (accent === 1) stroke(48, 62, 12, 4.5, red, 0.1);
    else if (accent === 2) stroke(34, 76, 6, 10, red, 0.22);
    else if (accent === 3) stroke(70, 104, 5, 4.5, red, 0);
    else {
      stroke(74, 96, 4.5, 8, red, 0.12);
      stroke(74, 88, 3, 2.4, "#e4d4bc", 0);
    }
    for (let i = 0; i < 10; i++) {
      stroke(22 + ((seed * 7 + i * 11) % 52), 30 + ((seed * 5 + i * 13) % 130), 3.2, 5.2, i % 2 ? mid : ink, i * 0.18);
    }
  });
}

function bartenderTexture(): THREE.CanvasTexture {
  return canvasTexture(80, 140, (ctx, width, height) => {
    ctx.clearRect(0, 0, width, height);
    const stroke = (x: number, y: number, w: number, h: number, color: string, tilt: number) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(tilt);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.ellipse(0, 0, w, h, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };
    stroke(34, 108, 8, 22, "#161416", -0.06);
    stroke(48, 110, 8, 20, "#1e1c1e", 0.08);
    stroke(40, 72, 16, 28, "#1a181a", 0.02);
    stroke(40, 78, 13, 22, "#8a2430", 0.04);
    stroke(40, 52, 15, 8, "#2a282a", 0);
    stroke(24, 64, 5, 16, "#1a181a", 0.4);
    stroke(58, 58, 5, 14, "#222022", -0.55);
    stroke(62, 46, 3, 7, "#c4a070", -0.2);
    stroke(41, 32, 10, 12, "#1c1a1c", 0.04);
    stroke(41, 22, 11, 7, "#2a282c", -0.05);
    stroke(40, 48, 2.4, 8, "#c4a070", 0);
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

function solid(color: string): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ color, fog: false });
}

function makePatron(seed: number): Patron {
  const body = new THREE.Group();
  const figure = sprite(painterTexture(seed), 0.52, 1.08);
  figure.position.y = 0.54;
  body.add(figure);
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.28, 16),
    new THREE.MeshBasicMaterial({ color: "#3a2428", transparent: true, opacity: 0.62, depthWrite: false, fog: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = FLOOR_Y + 0.01;
  const spots = [
    { x: -2.3, z: 2.15, yaw: Math.PI },
    { x: 0.4, z: 2.35, yaw: Math.PI },
    { x: 2.1, z: 2.05, yaw: Math.PI * 0.85 },
    { x: -2.1, z: -2.2, yaw: 0 },
    { x: 0.2, z: -2.4, yaw: 0 },
    { x: 2.2, z: -2.1, yaw: -0.4 },
    { x: -3.15, z: 0.9, yaw: Math.PI / 2 },
    { x: -3.05, z: -1.1, yaw: Math.PI / 2 },
  ];
  const spot = spots[seed % spots.length]!;
  return { body, shadow, phase: seed * 1.7, homeX: spot.x, homeZ: spot.z, yaw: spot.yaw };
}

/** Dim red-and-black speakeasy. Top view keeps the cloth clear and shows floor shadows. */
export class BarRoom {
  readonly group = new THREE.Group();
  private readonly patrons: Patron[] = [];
  private readonly behindOnly = new THREE.Group();
  private bartender: THREE.Group | null = null;
  private time = 0;

  constructor(quality: "high" | "low" = "high") {
    const panel = woodPanel();
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), new THREE.MeshBasicMaterial({ map: floorTexture(), fog: false }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = FLOOR_Y;
    this.group.add(floor);

    const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), solid("#0a0608"));
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.y = 2.55;
    this.behindOnly.add(ceiling);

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

    this.addCabinet(-0.2, 3.28, Math.PI);
    this.addCabinet(-0.1, -3.28, 0);
    this.addPicture(-1.6, 1.25, 3.26, Math.PI, 0);
    this.addPicture(1.5, 1.22, -3.26, 0, 1);
    this.addPicture(-4.16, 1.28, 1.15, Math.PI / 2, 2);
    this.addCueRack(-4.16, -1.15);
    this.addChair(-2.55, 2.35, 0.4);
    this.addChair(2.45, 2.4, -0.5);
    this.addChair(-2.6, -2.4, 2.6);
    this.addChair(2.35, -2.45, 3.5);
    this.addBarStation();

    for (let i = 0; i < 8; i++) {
      const patron = makePatron(i);
      this.patrons.push(patron);
      this.behindOnly.add(patron.body);
      this.group.add(patron.shadow);
    }

    this.group.add(this.behindOnly);
    if (quality === "low") this.flattenMaterials();
  }

  private addCabinet(x: number, z: number, yaw: number): void {
    const cabinet = new THREE.Group();
    const back = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.15, 0.06), solid("#2a1014"));
    back.position.set(0, 0.95, -0.08);
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(2.05, 1.0), solid("#c4844a"));
    glow.position.set(0, 0.95, -0.04);
    cabinet.add(back, glow);
    const colors = ["#6a3020", "#1a3a28", "#3a1818", "#8a6840", "#2a2030", "#4a2018"];
    for (let row = 0; row < 2; row++) {
      const shelfY = 0.52 + row * 0.46;
      const shelf = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.035, 0.22), solid("#1a1012"));
      shelf.position.set(0, shelfY, 0.04);
      cabinet.add(shelf);
      for (let i = 0; i < 7; i++) {
        const tall = 0.16 + ((i + row) % 3) * 0.03;
        const bottle = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, tall, 8), solid(colors[(i + row) % colors.length]!));
        bottle.position.set(-0.9 + i * 0.3, shelfY + 0.018 + tall * 0.5, 0.04);
        const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.014, 0.045, 8), solid(colors[(i + row) % colors.length]!));
        neck.position.set(bottle.position.x, shelfY + 0.018 + tall + 0.02, 0.04);
        cabinet.add(bottle, neck);
      }
    }
    const frameL = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.2, 0.08), solid("#120c0e"));
    frameL.position.set(-1.12, 0.95, 0.02);
    const frameR = frameL.clone();
    frameR.position.x = 1.12;
    cabinet.add(frameL, frameR);
    cabinet.position.set(x, 0, z);
    cabinet.rotation.y = yaw;
    this.behindOnly.add(cabinet);
  }

  private addPicture(x: number, y: number, z: number, yaw: number, seed: number): void {
    const art = sprite(pictureSprite(seed), 0.62, 0.46);
    art.position.set(x, y, z);
    art.rotation.y = yaw;
    const wash = new THREE.Mesh(
      new THREE.PlaneGeometry(0.7, 0.18),
      new THREE.MeshBasicMaterial({ color: "#c4a070", transparent: true, opacity: 0.16, depthWrite: false, fog: false }),
    );
    wash.position.set(x, y + 0.32, z);
    wash.rotation.y = yaw;
    this.behindOnly.add(art, wash);
  }

  private addCueRack(x: number, z: number): void {
    const rack = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.7), solid("#1a1012"));
    rack.position.set(x + 0.08, FLOOR_Y + 0.72, z);
    this.behindOnly.add(rack);
    for (let i = 0; i < 4; i++) {
      const cue = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.012, 1.2, 6), solid("#121012"));
      cue.position.set(x + 0.1, FLOOR_Y + 0.6, z - 0.24 + i * 0.16);
      this.behindOnly.add(cue);
    }
  }

  private addChair(x: number, z: number, yaw: number): void {
    const chair = new THREE.Group();
    const leather = solid("#3a2c30");
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.12, 0.5), leather);
    seat.position.y = FLOOR_Y + 0.38;
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.42, 0.1), leather);
    back.position.set(0, FLOOR_Y + 0.62, -0.22);
    chair.add(seat, back);
    for (const [lx, lz] of [
      [-0.2, -0.18],
      [0.2, -0.18],
      [-0.2, 0.18],
      [0.2, 0.18],
    ] as const) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.32, 0.05), solid("#0c0a0b"));
      leg.position.set(lx, FLOOR_Y + 0.16, lz);
      chair.add(leg);
    }
    // Tuft buttons sit on the back, not in the air.
    for (const [tx, ty] of [
      [-0.12, 0.08],
      [0.12, 0.08],
      [0, -0.06],
    ] as const) {
      const button = new THREE.Mesh(new THREE.SphereGeometry(0.018, 6, 5), solid("#2a2224"));
      button.position.set(tx, FLOOR_Y + 0.62 + ty, -0.16);
      chair.add(button);
    }
    chair.position.set(x, 0, z);
    chair.rotation.y = yaw;
    this.behindOnly.add(chair);
  }

  private addBarStation(): void {
    const front = HALF_LENGTH + RAIL_THICKNESS + 0.48;
    const counter = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.72, 2.7), solid("#2a2024"));
    counter.position.set(front + 0.24, FLOOR_Y + 0.36, 0);
    const top = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.05, 2.82), solid("#3a2c30"));
    top.position.set(front + 0.24, FLOOR_Y + 0.745, 0);
    const under = new THREE.Mesh(
      new THREE.BoxGeometry(0.04, 0.03, 2.5),
      new THREE.MeshBasicMaterial({ color: "#f0c888", fog: false }),
    );
    under.position.set(front - 0.02, FLOOR_Y + 0.62, 0);
    this.behindOnly.add(counter, top, under);

    for (const z of [-0.85, -0.28, 0.28, 0.85]) {
      const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.13, 0.05, 12), solid("#161214"));
      seat.position.set(front - 0.28, FLOOR_Y + 0.52, z);
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.5, 8), solid("#0c0a0b"));
      post.position.set(front - 0.28, FLOOR_Y + 0.25, z);
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.03, 10), solid("#1a1416"));
      foot.position.set(front - 0.28, FLOOR_Y + 0.02, z);
      this.behindOnly.add(seat, post, foot);
    }

    const splash = wall(tilePanel(), 2.8, 1.35);
    splash.position.set(3.35, 0.95, 0);
    splash.rotation.y = -Math.PI / 2;
    this.behindOnly.add(splash);

    const rack = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.04, 2.4), solid("#121012"));
    rack.position.set(front + 0.42, 1.48, 0);
    this.behindOnly.add(rack);
    const bottleColors = ["#5a2818", "#1c3024", "#3a1418", "#6a5030", "#2a2030"];
    for (let i = 0; i < 8; i++) {
      const tall = 0.18 + (i % 3) * 0.03;
      const bottle = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.03, tall, 8), solid(bottleColors[i % bottleColors.length]!));
      bottle.position.set(front + 0.42, 1.5 + tall * 0.5, -1.05 + i * 0.3);
      this.behindOnly.add(bottle);
    }
    for (let i = 0; i < 6; i++) {
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.12, 6), solid("#e4dcd0"));
      stem.position.set(front + 0.28, 1.4, -0.9 + i * 0.36);
      const bowl = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), solid("#efe6da"));
      bowl.scale.set(1, 0.72, 1);
      bowl.position.set(front + 0.28, 1.31, -0.9 + i * 0.36);
      this.behindOnly.add(stem, bowl);
    }

    // A short glass and a bottle stand on the counter, not in the air.
    const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.024, 0.07, 10), solid("#d0c8bc"));
    glass.position.set(front + 0.1, FLOOR_Y + 0.81, 0.35);
    const bottle = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.034, 0.16, 8), solid("#5a2818"));
    bottle.position.set(front + 0.18, FLOOR_Y + 0.855, -0.2);
    this.behindOnly.add(glass, bottle);

    const bartender = new THREE.Group();
    const figure = sprite(bartenderTexture(), 0.72, 1.38);
    figure.position.y = 0.69;
    bartender.add(figure);
    bartender.position.set(front + 0.58, FLOOR_Y, 0.05);
    bartender.rotation.y = -Math.PI / 2;
    this.bartender = bartender;
    this.behindOnly.add(bartender);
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
      const t = this.time * 0.35 + patron.phase;
      const sway = reducedMotion ? 0 : Math.sin(t) * 0.04;
      const drift = reducedMotion ? 0 : Math.sin(t * 0.6) * 0.03;
      patron.body.position.set(patron.homeX + drift, FLOOR_Y, patron.homeZ);
      // Face the behind seat so the painted silhouette reads, not the thin edge.
      patron.body.rotation.y = -Math.PI / 2 + (patron.yaw - Math.PI) * 0.08;
      patron.body.rotation.z = sway;
      patron.body.visible = !top;

      const shadowX = top ? patron.homeX * 0.55 + Math.sin(t * 0.7) * 0.08 : patron.body.position.x;
      const shadowZ = top
        ? Math.sign(patron.homeZ || 1) * (HALF_WIDTH + RAIL_THICKNESS + 0.34) + Math.cos(t * 0.55) * 0.06
        : patron.body.position.z;
      patron.shadow.position.set(shadowX, FLOOR_Y + 0.015, shadowZ);
      patron.shadow.scale.setScalar(top ? 1.7 : 1);
      patron.shadow.visible = true;
    }

    if (this.bartender && !reducedMotion) {
      this.bartender.rotation.z = Math.sin(this.time * 1.3) * 0.03;
    }
  }
}
