import * as THREE from "three";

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
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  return texture;
}

function wallTexture(): THREE.CanvasTexture {
  return canvasTexture(256, 256, (ctx, width, height) => {
    ctx.fillStyle = "#0c0708";
    ctx.fillRect(0, 0, width, height);
    const wash = ctx.createLinearGradient(0, 0, 0, height);
    wash.addColorStop(0, "rgba(28, 12, 16, 0.35)");
    wash.addColorStop(1, "rgba(6, 4, 5, 0.1)");
    ctx.fillStyle = wash;
    ctx.fillRect(0, 0, width, height);
  });
}

function floorTexture(): THREE.CanvasTexture {
  return canvasTexture(256, 256, (ctx, width, height) => {
    ctx.fillStyle = "#080506";
    ctx.fillRect(0, 0, width, height);
    for (let y = 0; y < height; y += 18) {
      ctx.fillStyle = y % 36 === 0 ? "#0c0708" : "#070405";
      ctx.fillRect(0, y, width, 16);
    }
  });
}

function wall(map: THREE.CanvasTexture, width: number, height: number): THREE.Mesh {
  const texture = map.clone();
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(width / 2.4, height / 2.2);
  texture.needsUpdate = true;
  return new THREE.Mesh(
    new THREE.PlaneGeometry(width, height),
    new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide, fog: true }),
  );
}

/** Dark empty room around the table. Top view hides the walls so the cloth stays clear. */
export class BarRoom {
  readonly group = new THREE.Group();
  private readonly behindOnly = new THREE.Group();

  constructor(_quality: "high" | "low" = "high") {
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(16, 16),
      new THREE.MeshBasicMaterial({ map: floorTexture(), fog: true }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = FLOOR_Y;
    this.group.add(floor);

    const ceiling = new THREE.Mesh(
      new THREE.PlaneGeometry(16, 16),
      new THREE.MeshBasicMaterial({ color: "#050304", fog: true }),
    );
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.y = 2.7;
    this.behindOnly.add(ceiling);

    const panel = wallTexture();
    const foot = wall(panel, 10, 3.8);
    foot.position.set(4.6, 0.85, 0);
    foot.rotation.y = -Math.PI / 2;
    const head = wall(panel, 10, 3.8);
    head.position.set(-4.6, 0.85, 0);
    head.rotation.y = Math.PI / 2;
    const left = wall(panel, 10, 3.8);
    left.position.set(0, 0.85, 3.6);
    left.rotation.y = Math.PI;
    const right = wall(panel, 10, 3.8);
    right.position.set(0, 0.85, -3.6);
    this.behindOnly.add(foot, head, left, right);
    this.group.add(this.behindOnly);
  }

  update(_dt: number, cameraMode: "behind" | "top", _reducedMotion: boolean): void {
    this.behindOnly.visible = cameraMode !== "top";
  }
}
