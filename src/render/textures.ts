import * as THREE from "three";

const BALL_COLORS: Record<number, string> = {
  1: "#f0c431",
  2: "#1d4f9c",
  3: "#c4332a",
  4: "#6b3a8c",
  5: "#e07a22",
  6: "#1f7a45",
  7: "#7a2430",
  8: "#141414",
  9: "#f0c431",
  10: "#1d4f9c",
  11: "#c4332a",
  12: "#6b3a8c",
  13: "#e07a22",
  14: "#1f7a45",
  15: "#7a2430",
};

function canvasTexture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 1;
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}

/** Cloth with a faint nap, drawn once and tiled across the bed. */
export function makeClothTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2D canvas is unavailable.");
  ctx.fillStyle = "#2fbf58";
  ctx.fillRect(0, 0, 64, 64);
  // A light nap only. Heavy dither turns into a grid once the scene is pixelated.
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 64; x++) {
      if (((x + y * 3) & 7) === 0) {
        ctx.fillStyle = "#3dcc62";
        ctx.fillRect(x, y, 1, 1);
      } else if (((x * 3 + y) & 7) === 0) {
        ctx.fillStyle = "#1f9a45";
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
  const texture = canvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(8, 4);
  return texture;
}

/** Polished walnut grain. The colour lives in the map so the rail stays readable. */
export function makeWoodTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2D canvas is unavailable.");
  const base = ctx.createLinearGradient(0, 0, 0, 256);
  base.addColorStop(0, "#8a5532");
  base.addColorStop(0.45, "#6e4024");
  base.addColorStop(1, "#5a321c");
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 512, 256);
  for (let y = 0; y < 256; y++) {
    const wave = Math.sin(y * 0.11) * 10 + Math.sin(y * 0.37) * 4;
    const dark = y % 9 === 0;
    ctx.strokeStyle = dark ? "rgba(42, 22, 12, 0.45)" : "rgba(120, 72, 40, 0.28)";
    ctx.lineWidth = dark ? 1.4 : 1;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(140, y + wave, 320, y - wave, 512, y + wave * 0.35);
    ctx.stroke();
  }
  for (let i = 0; i < 18; i++) {
    ctx.strokeStyle = "rgba(214, 164, 108, 0.16)";
    ctx.beginPath();
    const y = 12 + i * 13;
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(160, y + 6, 340, y - 5, 512, y + 2);
    ctx.stroke();
  }
  const texture = canvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(3, 1);
  return texture;
}

function drawNumberBadge(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  label: string,
  radius: number,
): void {
  ctx.beginPath();
  ctx.fillStyle = "#f6f1e6";
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = Math.max(1.5, radius * 0.08);
  ctx.strokeStyle = "rgba(40, 28, 18, 0.35)";
  ctx.stroke();
  ctx.fillStyle = "#1a120c";
  ctx.font = `bold ${Math.round(radius * 1.25)}px Georgia, serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, x, y + radius * 0.04);
}

/**
 * Equirectangular ball map. Numbers sit on opposite sides of the equator so
 * they turn with the ball. Stripes keep a coloured band and white caps.
 */
export function makeBallTexture(id: number, width = 512): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = width / 2;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2D canvas is unavailable.");
  const height = canvas.height;
  const badge = width * 0.18;

  if (id === 0) {
    ctx.fillStyle = "#f7f3ea";
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = "#b42318";
    ctx.beginPath();
    ctx.arc(width * 0.25, height * 0.5, badge * 0.38, 0, Math.PI * 2);
    ctx.arc(width * 0.75, height * 0.5, badge * 0.38, 0, Math.PI * 2);
    ctx.fill();
  } else {
    const color = BALL_COLORS[id] ?? "#888888";
    const stripe = id >= 9;
    ctx.fillStyle = stripe ? "#f4efe6" : color;
    ctx.fillRect(0, 0, width, height);
    if (stripe) {
      ctx.fillStyle = color;
      ctx.fillRect(0, height * 0.33, width, height * 0.34);
    }
    // Equator is the middle of the map. Two badges, half a turn apart.
    drawNumberBadge(ctx, width * 0.25, height * 0.5, String(id), badge);
    drawNumberBadge(ctx, width * 0.75, height * 0.5, String(id), badge);
  }

  return canvasTexture(canvas);
}

/** Studio environment: a warm lamp and a dim room for the balls to reflect. */
export function makeEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#1a120e");

  const room = new THREE.Mesh(
    new THREE.SphereGeometry(8, 24, 16),
    new THREE.MeshBasicMaterial({ color: "#241810", side: THREE.BackSide }),
  );
  scene.add(room);

  const lamp = new THREE.Mesh(
    new THREE.SphereGeometry(0.85, 16, 12),
    new THREE.MeshBasicMaterial({ color: "#ffe2b0" }),
  );
  lamp.position.set(0, 3.4, 0);
  scene.add(lamp);

  const warm = new THREE.Mesh(
    new THREE.PlaneGeometry(7, 3.2),
    new THREE.MeshBasicMaterial({ color: "#8a5a30" }),
  );
  warm.position.set(0, 1.1, -3.2);
  scene.add(warm);

  const cool = new THREE.Mesh(
    new THREE.PlaneGeometry(4, 2.4),
    new THREE.MeshBasicMaterial({ color: "#3a4650" }),
  );
  cool.position.set(-3.4, 1.4, 0.4);
  cool.rotation.y = Math.PI / 2;
  scene.add(cool);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const texture = pmrem.fromScene(scene, 0.03).texture;
  pmrem.dispose();
  return texture;
}
