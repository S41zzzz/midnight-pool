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
  texture.anisotropy = 4;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}

/** Deep oxblood cloth with a fine weave, slight wear, and a quiet diamond border. */
export function makeClothTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2D canvas is unavailable.");
  ctx.fillStyle = "#2c0c14";
  ctx.fillRect(0, 0, 512, 256);
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 512; x++) {
      const edge = x < 22 || y < 18 || x > 489 || y > 237;
      const weave = ((x + y) & 3) === 0;
      if (edge) {
        const diamond = ((x >> 2) + (y >> 2)) & 1;
        ctx.fillStyle = diamond ? "#22080e" : "#280a12";
        ctx.fillRect(x, y, 1, 1);
      } else if (weave) {
        ctx.fillStyle = "#341018";
        ctx.fillRect(x, y, 1, 1);
      } else if (((x * 5 + y * 3) & 31) === 0) {
        ctx.fillStyle = "#240a10";
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
  // Soft wear along the head-string and the usual break lane.
  const wear = ctx.createRadialGradient(256, 128, 20, 256, 128, 180);
  wear.addColorStop(0, "rgba(120, 48, 58, 0.12)");
  wear.addColorStop(1, "rgba(28, 8, 12, 0)");
  ctx.fillStyle = wear;
  ctx.fillRect(0, 0, 512, 256);
  return canvasTexture(canvas);
}

/** Near-black rail with a faint grain. The colour lives in the map so the bevel stays readable. */
export function makeWoodTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2D canvas is unavailable.");
  const base = ctx.createLinearGradient(0, 0, 0, 256);
  base.addColorStop(0, "#1c1618");
  base.addColorStop(0.45, "#141012");
  base.addColorStop(1, "#0e0c0d");
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 512, 256);
  for (let y = 0; y < 256; y++) {
    const wave = Math.sin(y * 0.11) * 10 + Math.sin(y * 0.37) * 4;
    const dark = y % 9 === 0;
    ctx.strokeStyle = dark ? "rgba(0, 0, 0, 0.45)" : "rgba(48, 36, 38, 0.28)";
    ctx.lineWidth = dark ? 1.4 : 1;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(140, y + wave, 320, y - wave, 512, y + wave * 0.35);
    ctx.stroke();
  }
  for (let i = 0; i < 18; i++) {
    ctx.strokeStyle = "rgba(120, 96, 72, 0.10)";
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
export function makeBallTexture(id: number, width = 256): THREE.CanvasTexture {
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

  const texture = canvasTexture(canvas);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  return texture;
}

/** Unlit ball with a camera-facing square highlight and a darker underside. */
export function makeBallMaterial(map: THREE.Texture): THREE.MeshBasicMaterial {
  const material = new THREE.MeshBasicMaterial({ map, fog: false });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
         varying vec3 vBallNormal;
         varying vec3 vBallWorld;`,
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
         vBallNormal = normalize(mat3(modelMatrix) * normal);
         vBallWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
         varying vec3 vBallNormal;
         varying vec3 vBallWorld;`,
      )
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
         {
           vec3 n = normalize(vBallNormal);
           float shade = smoothstep(-0.72, 0.22, n.y);
           diffuseColor.rgb *= mix(0.38, 1.0, shade);
           vec3 viewN = normalize((viewMatrix * vec4(n, 0.0)).xyz);
           float gloss = smoothstep(0.62, 0.92, viewN.z) * smoothstep(-0.02, 0.28, viewN.y) * smoothstep(0.22, -0.08, viewN.x);
           diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.98, 0.92), gloss * 0.72);
           float rim = smoothstep(0.48, 0.06, viewN.z);
           diffuseColor.rgb *= mix(1.0, 0.48, rim);
         }`,
      );
  };
  material.customProgramCacheKey = () => "pixel-ball-shade";
  return material;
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
