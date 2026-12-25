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
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

/** Cloth with a faint nap, drawn once and tiled across the bed. */
export function makeClothTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2D canvas is unavailable.");
  ctx.fillStyle = "#0d5c38";
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1800; i++) {
    const shade = 18 + ((i * 17) % 22);
    ctx.fillStyle = `rgba(${shade}, ${70 + (i % 24)}, ${52}, 0.22)`;
    ctx.fillRect((i * 47) % 256, (i * 91) % 256, 2, 1);
  }
  const texture = canvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(6, 3);
  return texture;
}

/** Dark walnut grain for the rails. */
export function makeWoodTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2D canvas is unavailable.");
  ctx.fillStyle = "#3a2418";
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y++) {
    const wave = Math.sin(y * 0.18) * 8 + Math.sin(y * 0.47) * 3;
    ctx.strokeStyle = `rgba(20, 10, 6, ${0.18 + (y % 7) * 0.02})`;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(80, y + wave, 160, y - wave, 256, y + wave * 0.4);
    ctx.stroke();
  }
  const texture = canvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(2, 1);
  return texture;
}

function drawNumberBadge(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  label: string,
  radius = 46,
): void {
  ctx.beginPath();
  ctx.fillStyle = "#f7f4ee";
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#1a120c";
  ctx.font = `bold ${Math.round(radius * 1.15)}px Georgia, serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, x, y + 2);
}

/**
 * Equirectangular ball map. The number sits on both sides of the ball so it
 * stays readable as the ball turns. Stripes get a pale band around the middle.
 */
export function makeBallTexture(id: number): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2D canvas is unavailable.");

  if (id === 0) {
    ctx.fillStyle = "#f4f1ea";
    ctx.fillRect(0, 0, 512, 256);
    // A small red spot so the cue ball's roll is visible.
    ctx.fillStyle = "#b42318";
    ctx.beginPath();
    ctx.arc(256, 36, 11, 0, Math.PI * 2);
    ctx.fill();
  } else {
    const color = BALL_COLORS[id] ?? "#888888";
    const stripe = id >= 9;
    ctx.fillStyle = stripe ? "#f3efe6" : color;
    ctx.fillRect(0, 0, 512, 256);
    if (stripe) {
      ctx.fillStyle = color;
      ctx.fillRect(0, 86, 512, 84);
    }
    // SphereGeometry puts v = 0 at the top of the ball, which is canvas y = 0.
    // The elevated camera sees that pole, so the number lives there.
    drawNumberBadge(ctx, 256, 48, String(id), 40);
    drawNumberBadge(ctx, 128, 128, String(id));
    drawNumberBadge(ctx, 384, 128, String(id));
  }

  return canvasTexture(canvas);
}

/** Camera-facing number, so the ball stays readable from the elevated view. */
export function makeNumberSprite(id: number): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2D canvas is unavailable.");
  ctx.clearRect(0, 0, 128, 128);
  ctx.beginPath();
  ctx.fillStyle = "#f7f4ee";
  ctx.arc(64, 64, 52, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#1a120c";
  ctx.font = "bold 64px Georgia, serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(String(id), 64, 68);
  return canvasTexture(canvas);
}

/** Small studio environment so the glossy balls have something to reflect. */
export function makeEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#120e0c");

  const room = new THREE.Mesh(
    new THREE.SphereGeometry(8, 24, 16),
    new THREE.MeshBasicMaterial({ color: "#1a1410", side: THREE.BackSide }),
  );
  scene.add(room);

  const lamp = new THREE.Mesh(
    new THREE.SphereGeometry(0.7, 16, 12),
    new THREE.MeshBasicMaterial({ color: "#ffd7a1" }),
  );
  lamp.position.set(0, 3.2, 0);
  scene.add(lamp);

  const warm = new THREE.Mesh(
    new THREE.PlaneGeometry(6, 3),
    new THREE.MeshBasicMaterial({ color: "#6a4a28" }),
  );
  warm.position.set(0, 1.2, -3);
  scene.add(warm);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const texture = pmrem.fromScene(scene, 0.04).texture;
  pmrem.dispose();
  return texture;
}
