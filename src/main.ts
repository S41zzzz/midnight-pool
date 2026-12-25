import "./style.css";
import { TableSounds } from "./audio/sounds";
import {
  canPlaceCue,
  createMatch,
  respotBall,
  ruleShot,
  type MatchState,
} from "./game/rules";
import {
  BALL_RADIUS,
  MAX_CUE_SPEED,
  MAX_TIP_OFFSET,
  PHYSICS_DT,
} from "./physics/constants";
import { anyBallMoving, speedOf } from "./physics/motion";
import { applyStrike } from "./physics/strike";
import { cloneState, createRack, cueBall } from "./physics/rack";
import {
  CENTER_MAX_X,
  CENTER_MAX_Y,
  HEAD_STRING_X,
} from "./physics/table";
import type { Shot, TableState } from "./physics/types";
import {
  absorbEvents,
  emptyTrace,
  predictPaths,
  stepFixed,
  type ShotTrace,
} from "./physics";
import { PoolScene, webglAvailable, type PathLine } from "./render/scene";

const statusEl = document.querySelector<HTMLParagraphElement>("#status");
const shootBtn = document.querySelector<HTMLButtonElement>("#shoot");
const powerInput = document.querySelector<HTMLInputElement>("#power");
const physicsBtn = document.querySelector<HTMLButtonElement>("#physics-toggle");
const muteBtn = document.querySelector<HTMLButtonElement>("#mute-toggle");
const rulesBtn = document.querySelector<HTMLButtonElement>("#rules-toggle");
const rulesClose = document.querySelector<HTMLButtonElement>("#rules-close");
const rulesPanel = document.querySelector<HTMLElement>("#rules-panel");
const restartBtn = document.querySelector<HTMLButtonElement>("#restart");
const physicsPanel = document.querySelector<HTMLElement>("#physics-panel");
const physicsReadout = document.querySelector<HTMLUListElement>("#physics-readout");
const spinPad = document.querySelector<HTMLCanvasElement>("#spin-pad");
const spinReadout = document.querySelector<HTMLParagraphElement>("#spin-readout");
const canvas = document.querySelector<HTMLCanvasElement>("#table");
const noWebgl = document.querySelector<HTMLElement>("#no-webgl");
const app = document.querySelector<HTMLElement>("#app");

function required<T>(value: T | null, name: string): T {
  if (!value) throw new Error(`Missing ${name}`);
  return value;
}

const statusNode = required(statusEl, "status");
const shootNode = required(shootBtn, "shoot");
const powerNode = required(powerInput, "power");
const physicsNode = required(physicsBtn, "physics toggle");
const muteNode = required(muteBtn, "mute");
const rulesNode = required(rulesBtn, "rules");
const rulesCloseNode = required(rulesClose, "rules close");
const rulesPanelNode = required(rulesPanel, "rules panel");
const restartNode = required(restartBtn, "restart");
const physicsPanelNode = required(physicsPanel, "physics panel");
const readoutNode = required(physicsReadout, "physics readout");
const spinNode = required(spinPad, "spin pad");
const spinText = required(spinReadout, "spin readout");
const canvasNode = required(canvas, "canvas");
const noWebglNode = required(noWebgl, "webgl message");
const appNode = required(app, "app");

if (!webglAvailable()) {
  appNode.hidden = true;
  noWebglNode.hidden = false;
} else {
  startGame();
}

function startGame(): void {
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const coarse = window.matchMedia("(pointer: coarse)").matches || window.innerWidth < 720;
  const scene = new PoolScene(canvasNode, coarse ? "low" : "high");
  const sounds = new TableSounds();

  let table: TableState = createRack();
  let match: MatchState = createMatch();
  let aimAngle = 0;
  let tipX = 0;
  let tipY = 0;
  let physicsOn = false;
  let shotActive = false;
  let trace: ShotTrace = emptyTrace();
  let paths: PathLine[] = [];
  let predictionDirty = true;
  let placing = false;
  let ghost: { x: number; y: number } | null = null;
  let lastTime = performance.now();
  let accumulator = 0;

  const setStatus = (text: string) => {
    statusNode.textContent = text;
  };

  const powerSpeed = () => (Number(powerNode.value) / 100) * MAX_CUE_SPEED;

  const currentShot = (): Shot => ({
    angle: aimAngle,
    speed: powerSpeed(),
    tipX,
    tipY,
  });

  const objectBallsLeft = () =>
    table.balls.filter((ball) => ball.id !== 0 && !ball.pocketed).length;

  const refreshControls = () => {
    const moving = shotActive || anyBallMoving(table.balls);
    const canShoot = match.status === "playing" && !moving && match.ballInHand === "none";
    shootNode.disabled = !canShoot;
    setStatus(match.message);
  };

  const drawSpinPad = () => {
    const ctx = spinNode.getContext("2d");
    if (!ctx) return;
    const size = spinNode.width;
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = "#f4f1ea";
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size / 2 - 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#cbbba6";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size * 0.28, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = "#8a8178";
    ctx.beginPath();
    ctx.moveTo(size / 2, 10);
    ctx.lineTo(size / 2, size - 10);
    ctx.moveTo(10, size / 2);
    ctx.lineTo(size - 10, size / 2);
    ctx.stroke();
    const px = size / 2 + tipX * (size * 0.38);
    const py = size / 2 - tipY * (size * 0.38);
    ctx.fillStyle = "#b42318";
    ctx.beginPath();
    ctx.arc(px, py, 7, 0, Math.PI * 2);
    ctx.fill();

    const parts: string[] = [];
    if (Math.abs(tipY) < 0.04 && Math.abs(tipX) < 0.04) parts.push("Centre");
    else {
      if (tipY > 0.04) parts.push("Follow");
      if (tipY < -0.04) parts.push("Draw");
      if (tipX > 0.04) parts.push("Right");
      if (tipX < -0.04) parts.push("Left");
    }
    const label = parts.join(" · ");
    spinText.textContent = label;
    spinNode.setAttribute("aria-valuetext", label);
  };

  const setTipFromPointer = (event: PointerEvent) => {
    const rect = spinNode.getBoundingClientRect();
    const nx = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -(((event.clientY - rect.top) / rect.height) * 2 - 1);
    let x = nx * 0.9;
    let y = ny * 0.9;
    const mag = Math.hypot(x, y);
    if (mag > MAX_TIP_OFFSET) {
      x = (x / mag) * MAX_TIP_OFFSET;
      y = (y / mag) * MAX_TIP_OFFSET;
    }
    tipX = x;
    tipY = y;
    predictionDirty = true;
    drawSpinPad();
  };

  const updatePrediction = () => {
    if (!physicsOn || shotActive || match.ballInHand !== "none") {
      paths = [];
      readoutNode.replaceChildren();
      return;
    }
    if (!predictionDirty) return;
    predictionDirty = false;
    const copy = cloneState(table);
    applyStrike(cueBall(copy), currentShot());
    paths = predictPaths(copy, 6);
    readoutNode.replaceChildren();
    const movingIds = new Set(
      paths.filter((path) => path.points.length > 2).map((path) => path.id),
    );
    movingIds.add(0);
    for (const ball of table.balls) {
      if (ball.pocketed || !movingIds.has(ball.id)) continue;
      const item = document.createElement("li");
      const speed = ball.id === 0 ? powerSpeed() : speedOf(ball);
      const spin = ball.id === 0 ? cueSpinLabel() : spinLabel(ball.wx, ball.wy, ball.wz);
      item.textContent = `${ballName(ball.id)}: ${speed.toFixed(2)} m/s, ${spin}`;
      readoutNode.append(item);
    }
  };

  const cueSpinLabel = () => {
    const shot = currentShot();
    const vertical = (2.5 * shot.tipY * shot.speed) / BALL_RADIUS;
    const side = (2.5 * shot.tipX * shot.speed) / BALL_RADIUS;
    return `follow/draw ${vertical.toFixed(0)} rad/s, side ${side.toFixed(0)} rad/s`;
  };

  const finishShot = () => {
    shotActive = false;
    for (const id of [...trace.pocketed]) {
      if (id === 0) {
        const cue = cueBall(table);
        cue.pocketed = true;
      }
    }
    const ruling = ruleShot(match, table.balls, trace);
    match = ruling.match;
    for (const id of ruling.respot) respotBall(table, id);
    if (trace.cueScratched || cueBall(table).pocketed) {
      const cue = cueBall(table);
      cue.pocketed = false;
      cue.vx = 0;
      cue.vy = 0;
      cue.wx = 0;
      cue.wy = 0;
      cue.wz = 0;
      cue.x = match.ballInHand === "kitchen" ? HEAD_STRING_X - 0.12 : 0;
      cue.y = 0;
      placing = match.ballInHand !== "none" && match.status === "playing";
      if (placing) {
        match = {
          ...match,
          message: `${match.message} Tap the cloth to place the cue ball.`,
        };
      }
    }
    predictionDirty = true;
    refreshControls();
  };

  const shoot = async () => {
    if (shootNode.disabled) return;
    await sounds.unlock();
    applyStrike(cueBall(table), currentShot());
    shotActive = true;
    trace = emptyTrace();
    paths = [];
    refreshControls();
  };

  const restart = () => {
    table = createRack();
    match = createMatch();
    aimAngle = 0;
    tipX = 0;
    tipY = 0;
    shotActive = false;
    placing = false;
    ghost = null;
    trace = emptyTrace();
    predictionDirty = true;
    drawSpinPad();
    refreshControls();
  };

  const aimAt = (clientX: number, clientY: number) => {
    const point = scene.clothPoint(clientX, clientY);
    if (!point) return;
    if (placing) {
      ghost = point;
      return;
    }
    if (shotActive || match.status !== "playing" || match.ballInHand !== "none") return;
    const cue = cueBall(table);
    aimAngle = Math.atan2(point.y - cue.y, point.x - cue.x);
    predictionDirty = true;
  };

  const placeCue = (clientX: number, clientY: number) => {
    if (!placing) return;
    const point = scene.clothPoint(clientX, clientY);
    if (!point) return;
    const kitchen = match.ballInHand === "kitchen";
    if (
      !canPlaceCue(
        table,
        point.x,
        point.y,
        kitchen,
        HEAD_STRING_X,
        CENTER_MAX_X,
        CENTER_MAX_Y,
      )
    ) {
      match = { ...match, message: "That spot is blocked or outside the allowed area." };
      refreshControls();
      return;
    }
    const cue = cueBall(table);
    cue.x = point.x;
    cue.y = point.y;
    cue.pocketed = false;
    placing = false;
    ghost = null;
    match = { ...match, ballInHand: "none", message: "Cue ball placed. Your shot." };
    predictionDirty = true;
    refreshControls();
  };

  canvasNode.addEventListener("pointerdown", (event) => {
    canvasNode.setPointerCapture(event.pointerId);
    void sounds.unlock();
    aimAt(event.clientX, event.clientY);
  });
  canvasNode.addEventListener("pointermove", (event) => {
    if (event.buttons === 0 && !placing) return;
    aimAt(event.clientX, event.clientY);
  });
  canvasNode.addEventListener("pointerup", (event) => {
    if (placing) placeCue(event.clientX, event.clientY);
  });

  spinNode.addEventListener("pointerdown", (event) => {
    spinNode.setPointerCapture(event.pointerId);
    setTipFromPointer(event);
  });
  spinNode.addEventListener("pointermove", (event) => {
    if (event.buttons === 0) return;
    setTipFromPointer(event);
  });
  spinNode.addEventListener("keydown", (event) => {
    const step = 0.05;
    if (event.key === "ArrowLeft") tipX -= step;
    else if (event.key === "ArrowRight") tipX += step;
    else if (event.key === "ArrowUp") tipY += step;
    else if (event.key === "ArrowDown") tipY -= step;
    else return;
    event.preventDefault();
    const mag = Math.hypot(tipX, tipY);
    if (mag > MAX_TIP_OFFSET) {
      tipX = (tipX / mag) * MAX_TIP_OFFSET;
      tipY = (tipY / mag) * MAX_TIP_OFFSET;
    }
    predictionDirty = true;
    drawSpinPad();
  });

  shootNode.addEventListener("click", () => {
    void shoot();
  });
  restartNode.addEventListener("click", restart);
  powerNode.addEventListener("input", () => {
    powerNode.setAttribute("aria-valuetext", `${powerNode.value} percent`);
    predictionDirty = true;
  });

  physicsNode.addEventListener("click", () => {
    physicsOn = !physicsOn;
    physicsNode.setAttribute("aria-pressed", String(physicsOn));
    physicsPanelNode.hidden = !physicsOn;
    predictionDirty = true;
  });

  muteNode.addEventListener("click", () => {
    const muted = muteNode.getAttribute("aria-pressed") !== "true";
    muteNode.setAttribute("aria-pressed", String(muted));
    muteNode.textContent = muted ? "Unmute" : "Mute";
    sounds.setMuted(muted);
  });

  const setRulesOpen = (open: boolean) => {
    rulesPanelNode.hidden = !open;
    rulesNode.setAttribute("aria-expanded", String(open));
  };
  rulesNode.addEventListener("click", () => setRulesOpen(rulesPanelNode.hasAttribute("hidden")));
  rulesCloseNode.addEventListener("click", () => setRulesOpen(false));

  window.addEventListener("keydown", (event) => {
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLCanvasElement) return;
    if (event.key === "ArrowLeft") {
      aimAngle -= 0.02;
      predictionDirty = true;
    } else if (event.key === "ArrowRight") {
      aimAngle += 0.02;
      predictionDirty = true;
    } else if (event.key === "ArrowUp") {
      powerNode.value = String(Math.min(100, Number(powerNode.value) + 2));
      predictionDirty = true;
    } else if (event.key === "ArrowDown") {
      powerNode.value = String(Math.max(8, Number(powerNode.value) - 2));
      predictionDirty = true;
    } else if (event.key === "Enter") {
      void shoot();
    } else if (event.key === "p" || event.key === "P") {
      physicsNode.click();
    } else if (event.key === "m" || event.key === "M") {
      muteNode.click();
    } else {
      return;
    }
    event.preventDefault();
  });

  window.addEventListener("resize", () => scene.resize());

  drawSpinPad();
  refreshControls();

  const frame = (now: number) => {
    // Do not drop simulation time when a frame is late. The stepper catches up
    // in fixed increments, and a quarter-second cap stops a background tab from
    // jumping the table forward by minutes when it wakes.
    const rawDt = Math.min(0.25, (now - lastTime) / 1000);
    lastTime = now;
    const finalBall = objectBallsLeft() <= 1 && shotActive;
    const timeScale = finalBall && !reducedMotion ? 0.38 : 1;
    accumulator += rawDt * timeScale;

    let steps = 0;
    // Catch up after a slow frame. The step itself is cheap next to drawing.
    while (shotActive && accumulator >= PHYSICS_DT && steps < 240) {
      const events = stepFixed(table);
      absorbEvents(trace, events);
      for (const collision of events.collisions) {
        if (collision.impactSpeed < 0.05) continue;
        const kind = collision.kind === "ball" ? "ball" : collision.kind === "jaw" ? "jaw" : "cushion";
        sounds.click(collision.impactSpeed, kind);
      }
      for (let i = 0; i < events.pockets.length; i++) sounds.pocket();
      accumulator -= PHYSICS_DT;
      steps += 1;
    }
    if (!shotActive) accumulator = 0;

    if (shotActive && !anyBallMoving(table.balls)) finishShot();

    updatePrediction();
    scene.sync(
      table,
      {
        aimAngle,
        showCue: !shotActive && match.status === "playing" && !placing,
        showAim: !shotActive && match.status === "playing" && !placing,
        paths,
        ghost,
        finalBall,
        reducedMotion,
      },
      rawDt,
    );
    requestAnimationFrame(frame);
  };

  requestAnimationFrame(frame);
}

function ballName(id: number): string {
  if (id === 0) return "Cue";
  if (id === 8) return "8";
  return id < 8 ? `${id} solid` : `${id} stripe`;
}

function spinLabel(wx: number, wy: number, wz: number): string {
  const roll = Math.hypot(wx, wy);
  return `spin ${roll.toFixed(0)} rad/s, side ${wz.toFixed(0)} rad/s`;
}
