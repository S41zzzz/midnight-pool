import * as THREE from "three";

/** Warm limited palette taken from a dim bar: wood, lamp, cloth, and ball colours. */
const PALETTE = [
  "#120c09",
  "#24160f",
  "#3a2418",
  "#5a3420",
  "#7a4a2a",
  "#a56a3a",
  "#d7a15a",
  "#f0d7a0",
  "#fff4d2",
  "#0c3a22",
  "#146b34",
  "#1f9a45",
  "#3dcc62",
  "#7ee08a",
  "#1a120c",
  "#f4efe4",
  "#f0c431",
  "#1d4f9c",
  "#c4332a",
  "#6b3a8c",
  "#e07a22",
  "#1f7a45",
  "#7a2430",
  "#141414",
  "#8ec4ff",
  "#ff8d84",
  "#2a1810",
  "#6e4024",
  "#d7b48a",
  "#3b2418",
  "#c4a574",
];

const vertexShader = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const fragmentShader = `
uniform sampler2D tDiffuse;
uniform vec2 resolution;
uniform vec3 palette[31];
varying vec2 vUv;

float bayer(vec2 pixel) {
  int x = int(mod(pixel.x, 4.0));
  int y = int(mod(pixel.y, 4.0));
  int index = x + y * 4;
  float value = 0.0;
  if (index == 0) value = 0.0;
  else if (index == 1) value = 8.0;
  else if (index == 2) value = 2.0;
  else if (index == 3) value = 10.0;
  else if (index == 4) value = 12.0;
  else if (index == 5) value = 4.0;
  else if (index == 6) value = 14.0;
  else if (index == 7) value = 6.0;
  else if (index == 8) value = 3.0;
  else if (index == 9) value = 11.0;
  else if (index == 10) value = 1.0;
  else if (index == 11) value = 9.0;
  else if (index == 12) value = 15.0;
  else if (index == 13) value = 7.0;
  else if (index == 14) value = 13.0;
  else value = 5.0;
  return (value + 0.5) / 16.0 - 0.5;
}

void main() {
  vec2 pixel = floor(vUv * resolution);
  vec2 uv = (pixel + 0.5) / resolution;
  vec3 color = texture2D(tDiffuse, uv).rgb;
  float dither = bayer(pixel) * 0.035;
  color = clamp(color + dither, 0.0, 1.0);

  vec3 best = palette[0];
  float bestDist = 1e9;
  for (int i = 0; i < 31; i++) {
    vec3 delta = color - palette[i];
    float dist = dot(delta, delta);
    if (dist < bestDist) {
      bestDist = dist;
      best = palette[i];
    }
  }
  gl_FragColor = vec4(best, 1.0);
}
`;

/**
 * Draws the table at a low resolution, then scales it up with hard pixels,
 * a warm palette, and ordered dithering. The aim line is drawn afterwards
 * at full resolution so it stays crisp.
 */
export class PixelPass {
  private readonly target: THREE.WebGLRenderTarget;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly material: THREE.ShaderMaterial;
  private width = 1;
  private height = 1;
  scale = 3;

  constructor() {
    this.target = new THREE.WebGLRenderTarget(1, 1, {
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      format: THREE.RGBAFormat,
      colorSpace: THREE.SRGBColorSpace,
      depthBuffer: true,
    });
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: this.target.texture },
        resolution: { value: new THREE.Vector2(1, 1) },
        palette: { value: PALETTE.map((hex) => new THREE.Color(hex)) },
      },
      vertexShader,
      fragmentShader,
      depthTest: false,
      depthWrite: false,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    this.scene.add(quad);
  }

  resize(cssWidth: number, cssHeight: number): void {
    // Two screen pixels per game pixel keeps ball colours and stripe bands readable.
    this.scale = 2;
    this.width = Math.max(120, Math.floor(cssWidth / this.scale));
    this.height = Math.max(80, Math.floor(cssHeight / this.scale));
    this.target.setSize(this.width, this.height);
    const resolution = this.material.uniforms.resolution;
    if (resolution) resolution.value.set(this.width, this.height);
  }

  get pixelSize(): { width: number; height: number } {
    return { width: this.width, height: this.height };
  }

  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): void {
    renderer.setRenderTarget(this.target);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    renderer.render(this.scene, this.camera);
  }
}

/** Nudge the projection so the table centre lands on a pixel and the image does not crawl. */
export function snapCameraToPixels(camera: THREE.PerspectiveCamera, width: number, height: number): void {
  const centre = new THREE.Vector3(0, 0, 0).project(camera);
  const px = (centre.x * 0.5 + 0.5) * width;
  const py = (-centre.y * 0.5 + 0.5) * height;
  const dx = (Math.round(px) - px) / width;
  const dy = (Math.round(py) - py) / height;
  camera.projectionMatrix.elements[8] += dx * 2;
  camera.projectionMatrix.elements[9] -= dy * 2;
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
}
