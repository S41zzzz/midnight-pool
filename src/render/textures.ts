import * as THREE from "three";

export const BALL_COLORS: Record<number, string> = {
  1: "#f5c400",
  2: "#1450e0",
  3: "#e01418",
  4: "#8a28d4",
  5: "#f07808",
  6: "#0c8c32",
  7: "#6a1028",
  8: "#101010",
  9: "#f5c400",
  10: "#1450e0",
  11: "#e01418",
  12: "#8a28d4",
  13: "#f07808",
  14: "#0c8c32",
  15: "#6a1028",
};

function canvasTexture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

/** Oxblood wool baize with a fine weave, soft nap, and a quiet edge. */
export function makeClothTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2D canvas is unavailable.");
  ctx.fillStyle = "#1c080e";
  ctx.fillRect(0, 0, 1024, 512);
  const image = ctx.getImageData(0, 0, 1024, 512);
  const data = image.data;
  for (let y = 0; y < 512; y++) {
    for (let x = 0; x < 1024; x++) {
      const i = (y * 1024 + x) * 4;
      const weave = ((x + y) & 3) === 0 ? 4 : 0;
      const nap = ((x * 5 + y * 3) & 11) === 0 ? 3 : 0;
      const edge = x < 36 || y < 28 || x > 987 || y > 483 ? -4 : 0;
      data[i] = Math.max(0, Math.min(255, 34 + weave + nap + edge));
      data[i + 1] = Math.max(0, Math.min(255, 7 + (weave >> 1) + edge));
      data[i + 2] = Math.max(0, Math.min(255, 12 + (nap >> 1) + edge));
    }
  }
  ctx.putImageData(image, 0, 0);
  const wear = ctx.createRadialGradient(512, 256, 40, 512, 256, 360);
  wear.addColorStop(0, "rgba(92, 36, 44, 0.16)");
  wear.addColorStop(1, "rgba(24, 8, 12, 0)");
  ctx.fillStyle = wear;
  ctx.fillRect(0, 0, 1024, 512);
  const texture = canvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(1, 1);
  return texture;
}

/** Satin black rail with a fine grain. */
export function makeWoodTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2D canvas is unavailable.");
  const base = ctx.createLinearGradient(0, 0, 0, 256);
  base.addColorStop(0, "#121012");
  base.addColorStop(0.45, "#0c0a0b");
  base.addColorStop(1, "#080708");
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 1024, 256);
  for (let y = 0; y < 256; y++) {
    const wave = Math.sin(y * 0.11) * 10 + Math.sin(y * 0.37) * 4;
    const dark = y % 11 === 0;
    ctx.strokeStyle = dark ? "rgba(0, 0, 0, 0.35)" : "rgba(42, 34, 36, 0.22)";
    ctx.lineWidth = dark ? 1.2 : 0.8;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(280, y + wave, 640, y - wave, 1024, y + wave * 0.35);
    ctx.stroke();
  }
  for (let i = 0; i < 22; i++) {
    ctx.strokeStyle = "rgba(150, 124, 96, 0.08)";
    ctx.beginPath();
    const y = 8 + i * 11;
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(320, y + 5, 700, y - 4, 1024, y + 2);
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
  ctx.fillStyle = "#f7f2e8";
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#1a120c";
  ctx.font = `bold ${Math.round(radius * 1.35)}px sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, x, y + radius * 0.06);
}

/**
 * Equirectangular ball map. Numbers sit on opposite sides of the equator so
 * they turn with the ball. Stripes keep a wide coloured band and white caps.
 * The square highlight and lower shade are added on the sphere, so they stay
 * put while the ball rolls.
 */
export function makeBallTexture(id: number, width = 512): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = width / 2;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2D canvas is unavailable.");
  const height = canvas.height;
  const badge = width * 0.135;

  if (id === 0) {
    ctx.fillStyle = "#f7f3ea";
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = "#c42820";
    ctx.beginPath();
    ctx.arc(width * 0.25, height * 0.5, badge * 0.38, 0, Math.PI * 2);
    ctx.arc(width * 0.75, height * 0.5, badge * 0.38, 0, Math.PI * 2);
    ctx.fill();
  } else {
    const color = BALL_COLORS[id] ?? "#888888";
    const stripe = id >= 9;
    ctx.fillStyle = stripe ? "#f7f2e8" : color;
    ctx.fillRect(0, 0, width, height);
    if (stripe) {
      // White caps stay large so a stripe still reads as a banded ball from
      // straight above, where a solid is full colour with only a number spot.
      ctx.fillStyle = color;
      ctx.fillRect(0, height * 0.28, width, height * 0.44);
      ctx.fillStyle = "rgba(26, 18, 12, 0.7)";
      ctx.fillRect(0, height * 0.28, width, 4);
      ctx.fillRect(0, height * 0.72 - 4, width, 4);
    }
    drawNumberBadge(ctx, width * 0.25, height * 0.5, String(id), badge);
    drawNumberBadge(ctx, width * 0.75, height * 0.5, String(id), badge);
  }

  return canvasTexture(canvas);
}

/** Glossy phenolic ball. Colour, stripes, and numbers stay in the map. */
export function makeBallMaterial(map: THREE.Texture): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    map,
    roughness: 0.14,
    metalness: 0.05,
    clearcoat: 1,
    clearcoatRoughness: 0.08,
    envMapIntensity: 0.55,
    fog: false,
  });
}

/** Studio environment: a warm lamp and a dim crimson room for the rails to reflect. */
export function makeEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#12080a");

  const room = new THREE.Mesh(
    new THREE.SphereGeometry(8, 24, 16),
    new THREE.MeshBasicMaterial({ color: "#1c0c10", side: THREE.BackSide }),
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
    new THREE.MeshBasicMaterial({ color: "#5a2420" }),
  );
  warm.position.set(0, 1.1, -3.2);
  scene.add(warm);

  const cool = new THREE.Mesh(
    new THREE.PlaneGeometry(4, 2.4),
    new THREE.MeshBasicMaterial({ color: "#241418" }),
  );
  cool.position.set(-3.4, 1.4, 0.4);
  cool.rotation.y = Math.PI / 2;
  scene.add(cool);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const texture = pmrem.fromScene(scene, 0.03).texture;
  pmrem.dispose();
  return texture;
}
