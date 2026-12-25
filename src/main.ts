import "./style.css";
import { TableSounds } from "./audio/sounds";
import { choosePlacement, planShotSteps, type PlannedShot } from "./game/ai";
import { createRng } from "./game/rng";
import {
  canPlaceCue,
  createMatch,
  otherPlayer,
  respotBall,
  ruleShot,
  type AiLevel,
  type MatchMode,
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
  simulateUntilRest,
  stepFixed,
  type ShotTrace,
} from "./physics";
import { PoolScene, webglAvailable, type CameraMode, type PathLine } from "./render/scene";
import { renderScoreboard } from "./ui/scoreboard";

const statusEl = document.querySelector<HTMLParagraphElement>("#status");
const announceEl = document.querySelector<HTMLParagraphElement>("#live-announce");
const shootBtn = document.querySelector<HTMLButtonElement>("#shoot");
const powerInput = document.querySelector<HTMLInputElement>("#power");
const physicsBtn = document.querySelector<HTMLButtonElement>("#physics-toggle");
const muteBtn = document.querySelector<HTMLButtonElement>("#mute-toggle");
const cameraBtn = document.querySelector<HTMLButtonElement>("#camera-toggle");
const modeSelect = document.querySelector<HTMLSelectElement>("#mode-select");
const levelSelect = document.querySelector<HTMLSelectElement>("#level-select");
const levelChoice = document.querySelector<HTMLElement>("#level-choice");
const rulesBtn = document.querySelector<HTMLButtonElement>("#rules-toggle");
const rulesClose = document.querySelector<HTMLButtonElement>("#rules-close");
const rulesPanel = document.querySelector<HTMLElement>("#rules-panel");
const restartBtn = document.querySelector<HTMLButtonElement>("#restart");
const rematchBtn = document.querySelector<HTMLButtonElement>("#rematch");
const resultPanel = document.querySelector<HTMLElement>("#result-panel");
const resultText = document.querySelector<HTMLElement>("#result-text");
const physicsPanel = document.querySelector<HTMLElement>("#physics-panel");
const statusStack = document.querySelector<HTMLElement>("#status-stack");
const topbar = document.querySelector<HTMLElement>(".topbar");
const controls = document.querySelector<HTMLElement>(".controls");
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
const announceNode = required(announceEl, "announcement");
const shootNode = required(shootBtn, "shoot");
const powerNode = required(powerInput, "power");
const physicsNode = required(physicsBtn, "physics toggle");
const muteNode = required(muteBtn, "mute");
const cameraNode = required(cameraBtn, "camera toggle");
const modeNode = required(modeSelect, "mode");
const levelNode = required(levelSelect, "level");
const levelChoiceNode = required(levelChoice, "level choice");
const rulesNode = required(rulesBtn, "rules");
const rulesCloseNode = required(rulesClose, "rules close");
const rulesPanelNode = required(rulesPanel, "rules panel");
const restartNode = required(restartBtn, "restart");
const rematchNode = required(rematchBtn, "rematch");
const resultPanelNode = required(resultPanel, "result panel");
const resultTextNode = required(resultText, "result text");
const physicsPanelNode = required(physicsPanel, "physics panel");
const statusStackNode = required(statusStack, "status stack");
const topbarNode = required(topbar, "top bar");
const controlsNode = required(controls, "controls");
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

function readSeed(): number {
  const raw = new URLSearchParams(window.location.search).get("seed");
  const parsed = raw ? Number(raw) : NaN;
  return Number.isFinite(parsed) ? parsed >>> 0 : (Date.now() >>> 0);
}

function savedCamera(reducedMotion: boolean): CameraMode {
  const saved = window.localStorage.getItem("midnight-pool-camera");
  if (saved === "steady" || saved === "dynamic") return saved;
  return reducedMotion ? "steady" : "dynamic";
}

function startGame(): void {
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const coarse = window.matchMedia("(pointer: coarse)").matches || window.innerWidth < 720;
  const scene = new PoolScene(canvasNode, coarse ? "low" : "high");
  const sounds = new TableSounds();
  const params = new URLSearchParams(window.location.search);

  let mode: MatchMode = "computer";
  let level: AiLevel = "medium";
  let rng = createRng(readSeed());
  let table: TableState = createRack();
  let match: MatchState = createMatch({ mode });
  let aimAngle = 0;
  let tipX = 0;
  let tipY = 0;
  let physicsOn = false;
  let shotActive = false;
  let shotBalls = table.balls.map((ball) => ({ ...ball }));
  let trace: ShotTrace = emptyTrace();
  let paths: PathLine[] = [];
  let predictionDirty = true;
  let placing = false;
  let ghost: { x: number; y: number } | null = null;
  let lastTime = performance.now();
  let accumulator = 0;
  let cameraMode: CameraMode = savedCamera(reducedMotion);
  let aimLocked = false;
  let orbitYaw = 0;
  let orbitPitch = 0;
  let zoom = 1;
  let cuePull = 0;
  let lastAnnouncement = "";

  type CpuPhase = "idle" | "think" | "place" | "line" | "practice" | "strike";
  let cpuPhase: CpuPhase = "idle";
  let cpuUntil = 0;
  let cpuPlan: PlannedShot | null = null;
  let cpuFromAngle = 0;
  let cpuSteps: Generator<void, PlannedShot> | null = null;

  const humanTurn = () => match.mode === "solo" || match.current === 0;

  const setStatus = (text: string) => {
    statusNode.textContent = text;
  };

  const announce = (text: string) => {
    if (!text || text === lastAnnouncement) return;
    lastAnnouncement = text;
    announceNode.textContent = text;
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
    const locked = !humanTurn() || cpuPhase !== "idle" || match.status !== "playing";
    const canShoot = !locked && !moving && match.ballInHand === "none" && !placing;
    shootNode.disabled = !canShoot;
    powerNode.disabled = locked;
    spinNode.tabIndex = locked ? -1 : 0;
    setStatus(match.message);
    announce(match.announcement);
    renderScoreboard(match, table.balls);
    resultPanelNode.hidden = match.status === "playing";
    if (match.status !== "playing") {
      resultTextNode.textContent = match.message;
    }
    levelChoiceNode.hidden = match.mode !== "computer";
    cameraNode.setAttribute("aria-pressed", String(cameraMode === "dynamic"));
    cameraNode.textContent = cameraMode === "dynamic" ? "Dynamic camera" : "Steady camera";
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
    if (!humanTurn() || cpuPhase !== "idle") return;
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

  const pathTravel = (points: { x: number; y: number }[]) => {
    let travel = 0;
    for (let i = 1; i < points.length; i++) {
      const prev = points[i - 1];
      const next = points[i];
      if (!prev || !next) continue;
      travel += Math.hypot(next.x - prev.x, next.y - prev.y);
    }
    return travel;
  };

  const writeReadout = (lines: string[]) => {
    physicsPanelNode.textContent = lines.join("  ·  ");
  };

  const updatePrediction = () => {
    if (!physicsOn) {
      paths = [];
      physicsPanelNode.textContent = "";
      return;
    }
    if (shotActive) {
      const moving = table.balls
        .filter((ball) => !ball.pocketed && speedOf(ball) >= 0.02)
        .sort((a, b) => speedOf(b) - speedOf(a))
        .slice(0, 4);
      const lines = moving.map(
        (ball) => `${ballName(ball.id)} ${formatFixed(speedOf(ball), 2)} m/s, ${spinLabel(ball.wx, ball.wy, ball.wz)}`,
      );
      writeReadout(lines.length > 0 ? lines : ["Balls at rest"]);
      return;
    }
    if (match.ballInHand !== "none") {
      paths = [];
      writeReadout(["Place the cue ball to preview the shot"]);
      return;
    }
    if (!predictionDirty) return;
    predictionDirty = false;
    const copy = cloneState(table);
    applyStrike(cueBall(copy), currentShot());
    const predicted = predictPaths(copy, 6);
    paths = predicted.filter((path) => path.id === 0 || pathTravel(path.points) > 0.02);
    const preview = cloneState(table);
    applyStrike(cueBall(preview), currentShot());
    const peaks = new Map<number, { speed: number; wx: number; wy: number; wz: number }>();
    simulateUntilRest(preview, 6, (state) => {
      for (const ball of state.balls) {
        if (ball.pocketed) continue;
        const speed = speedOf(ball);
        const previous = peaks.get(ball.id);
        if (!previous || speed > previous.speed) {
          peaks.set(ball.id, { speed, wx: ball.wx, wy: ball.wy, wz: ball.wz });
        }
      }
    });
    const ranked = paths
      .filter((path) => path.id !== 0)
      .map((path) => ({ id: path.id, peak: peaks.get(path.id) }))
      .filter((item) => item.peak && item.peak.speed >= 0.08)
      .sort((a, b) => (b.peak?.speed ?? 0) - (a.peak?.speed ?? 0))
      .slice(0, 4);
    const lines = [`Cue ${formatFixed(powerSpeed(), 2)} m/s, ${cueSpinLabel()}`];
    for (const item of ranked) {
      const peak = item.peak;
      if (!peak) continue;
      lines.push(`${ballName(item.id)} ${formatFixed(peak.speed, 2)} m/s, ${spinLabel(peak.wx, peak.wy, peak.wz)}`);
    }
    writeReadout(lines);
  };

  const cueSpinLabel = () => {
    const shot = currentShot();
    const vertical = (2.5 * shot.tipY * shot.speed) / BALL_RADIUS;
    const side = (2.5 * shot.tipX * shot.speed) / BALL_RADIUS;
    return `follow ${formatFixed(vertical, 0)}, side ${formatFixed(side, 0)}`;
  };

  const beginShot = (shot: Shot) => {
    shotBalls = table.balls.map((ball) => ({ ...ball }));
    applyStrike(cueBall(table), shot);
    shotActive = true;
    trace = emptyTrace();
    paths = [];
    cuePull = 0;
    refreshControls();
  };

  const finishShot = () => {
    shotActive = false;
    if (match.status !== "playing") {
      refreshControls();
      return;
    }
    const ruling = ruleShot(match, shotBalls, trace);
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
      placing = match.ballInHand !== "none" && match.status === "playing" && humanTurn();
      if (placing) {
        match = {
          ...match,
          message: `${match.message} Tap the cloth to place the cue ball.`,
          announcement: `${match.announcement} Tap the cloth to place the cue ball.`,
        };
      }
    } else {
      placing = false;
    }
    predictionDirty = true;
    refreshControls();
    maybeStartComputer();
  };

  const shoot = async () => {
    if (shootNode.disabled) return;
    await sounds.unlock();
    match = { ...match, message: "Balls are moving.", announcement: match.announcement };
    beginShot(currentShot());
  };

  const startRack = (nextBreaker: 0 | 1, racks: [number, number], resetScore: boolean) => {
    rng = createRng((readSeed() + racks[0] * 17 + racks[1] * 31 + nextBreaker) >>> 0);
    table = createRack();
    match = createMatch({
      mode,
      breaker: mode === "solo" ? 0 : nextBreaker,
      racksWon: resetScore ? [0, 0] : racks,
    });
    aimAngle = 0;
    tipX = 0;
    tipY = 0;
    shotActive = false;
    placing = false;
    ghost = null;
    trace = emptyTrace();
    predictionDirty = true;
    cpuPhase = "idle";
    cpuPlan = null;
    cpuSteps = null;
    cuePull = 0;
    scene.resetOrientations();
    drawSpinPad();
    refreshControls();
    maybeStartComputer();
  };

  const maybeStartComputer = () => {
    if (match.mode !== "computer" || match.status !== "playing" || match.current !== 1) return;
    if (shotActive || cpuPhase !== "idle") return;
    cpuPhase = match.ballInHand !== "none" ? "place" : "think";
    cpuUntil = performance.now() + 420;
    cpuSteps = null;
    cpuPlan = null;
    match = {
      ...match,
      message: "Computer is looking at the table.",
      announcement: "Computer's turn. Computer is looking at the table.",
    };
    refreshControls();
  };

  const applyComputerPlacement = () => {
    const spot = choosePlacement(table, match, level, rng);
    const cue = cueBall(table);
    cue.x = spot.x;
    cue.y = spot.y;
    cue.pocketed = false;
    match = {
      ...match,
      ballInHand: "none",
      message: "Computer placed the cue ball.",
      announcement: "Computer placed the cue ball.",
    };
    placing = false;
    ghost = null;
  };

  const tickComputer = (now: number) => {
    if (cpuPhase === "idle" || shotActive) return;
    if (cpuPhase === "think" || cpuPhase === "place") {
      if (cpuPhase === "place" || match.ballInHand !== "none") {
        if (now < cpuUntil) return;
        applyComputerPlacement();
        cpuPhase = "think";
      }
      if (!cpuSteps) cpuSteps = planShotSteps(table, match, level, rng);
      const sliceUntil = performance.now() + 7;
      let step = cpuSteps.next();
      while (!step.done && performance.now() < sliceUntil) step = cpuSteps.next();
      if (!step.done || now < cpuUntil) return;
      cpuPlan = step.value;
      cpuSteps = null;
      cpuFromAngle = aimAngle;
      cpuPhase = "line";
      cpuUntil = now + 480;
      match = {
        ...match,
        message: "Computer is lining up the shot.",
        announcement: "Computer is lining up the shot.",
      };
      refreshControls();
      return;
    }
    if (cpuPhase === "line" && cpuPlan) {
      const t = Math.min(1, 1 - (cpuUntil - now) / 480);
      aimAngle = cpuFromAngle + shortestAngle(cpuPlan.shot.angle - cpuFromAngle) * ease(t);
      tipX = cpuPlan.shot.tipX * ease(t);
      tipY = cpuPlan.shot.tipY * ease(t);
      powerNode.value = String(Math.round((cpuPlan.shot.speed / MAX_CUE_SPEED) * 100));
      drawSpinPad();
      predictionDirty = true;
      if (now < cpuUntil) return;
      aimAngle = cpuPlan.shot.angle;
      cpuPhase = "practice";
      cpuUntil = now;
      match = {
        ...match,
        message: "Computer takes a practice stroke.",
        announcement: "Computer takes a practice stroke.",
      };
      refreshControls();
      return;
    }
    if (cpuPhase === "practice") {
      const cycle = 280;
      if (cpuUntil === 0) cpuUntil = now;
      const elapsed = now - cpuUntil;
      const stroke = Math.floor(elapsed / cycle);
      const local = (elapsed % cycle) / cycle;
      cuePull = local < 0.5 ? local * 2 : (1 - local) * 2;
      if (stroke < 2) return;
      cuePull = 0;
      cpuPhase = "strike";
      return;
    }
    if (cpuPhase === "strike" && cpuPlan) {
      const shot = cpuPlan.shot;
      cpuPlan = null;
      cpuPhase = "idle";
      match = {
        ...match,
        message: "Balls are moving.",
        announcement: "Computer shot. Balls are moving.",
      };
      beginShot(shot);
    }
  };

  const aimAt = (clientX: number, clientY: number) => {
    if (!humanTurn() || cpuPhase !== "idle") return;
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
    if (!placing || !humanTurn()) return;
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
    match = { ...match, ballInHand: "none", message: "Cue ball placed. Your shot.", announcement: "Cue ball placed. Your shot." };
    predictionDirty = true;
    refreshControls();
  };

  const pointers = new Map<number, { x: number; y: number }>();

  canvasNode.addEventListener("pointerdown", (event) => {
    canvasNode.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    void sounds.unlock();
    if (pointers.size === 1) {
      aimLocked = true;
      aimAt(event.clientX, event.clientY);
    } else {
      aimLocked = false;
    }
  });
  canvasNode.addEventListener("pointermove", (event) => {
    const previous = pointers.get(event.pointerId);
    if (pointers.size >= 2 && previous) {
      const before = [...pointers.values()];
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      const after = [...pointers.values()];
      const a = before[0];
      const b = before[1];
      const c = after[0];
      const d = after[1];
      if (a && b && c && d) {
        const prevDist = Math.hypot(a.x - b.x, a.y - b.y);
        const nextDist = Math.hypot(c.x - d.x, c.y - d.y);
        if (prevDist > 8) zoom = Math.min(1.6, Math.max(0.7, zoom * (prevDist / nextDist)));
        orbitYaw += ((c.x + d.x) / 2 - (a.x + b.x) / 2) * 0.004;
        orbitPitch += ((c.y + d.y) / 2 - (a.y + b.y) / 2) * 0.003;
      }
      return;
    }
    if (previous) pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (event.buttons === 0 && !placing) return;
    aimAt(event.clientX, event.clientY);
  });
  canvasNode.addEventListener("pointerup", (event) => {
    pointers.delete(event.pointerId);
    if (pointers.size === 0) aimLocked = false;
    if (placing) placeCue(event.clientX, event.clientY);
  });
  canvasNode.addEventListener("pointercancel", (event) => {
    pointers.delete(event.pointerId);
    if (pointers.size === 0) aimLocked = false;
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
    if (!humanTurn() || cpuPhase !== "idle") return;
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
  restartNode.addEventListener("click", () => startRack(0, [0, 0], true));
  rematchNode.addEventListener("click", () => {
    const nextBreaker = otherPlayer(match.breaker);
    startRack(nextBreaker, match.racksWon, false);
  });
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

  cameraNode.addEventListener("click", () => {
    cameraMode = cameraMode === "dynamic" ? "steady" : "dynamic";
    window.localStorage.setItem("midnight-pool-camera", cameraMode);
    refreshControls();
  });

  modeNode.addEventListener("change", () => {
    mode = modeNode.value === "solo" ? "solo" : "computer";
    startRack(0, [0, 0], true);
  });
  levelNode.addEventListener("change", () => {
    const value = levelNode.value;
    level = value === "easy" || value === "hard" ? value : "medium";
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
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLCanvasElement || event.target instanceof HTMLSelectElement) return;
    if (!humanTurn() || cpuPhase !== "idle") {
      if (event.key === "p" || event.key === "P") physicsNode.click();
      else if (event.key === "m" || event.key === "M") muteNode.click();
      else return;
      event.preventDefault();
      return;
    }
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

  const syncPlayfield = () => {
    const canvasBox = canvasNode.getBoundingClientRect();
    const topBox = topbarNode.getBoundingClientRect();
    const landscape = window.innerHeight < 520 && window.innerWidth > window.innerHeight;
    statusStackNode.style.top = `${Math.ceil(topBox.bottom + 4)}px`;
    const stackBox = statusStackNode.getBoundingClientRect();
    const controlsBox = controlsNode.getBoundingClientRect();
    let left = 6;
    let right = 6;
    let top = Math.max(topBox.bottom, stackBox.bottom) - canvasBox.top;
    if (landscape) {
      const you = document.querySelector<HTMLElement>('[data-player="0"]')?.getBoundingClientRect();
      const computer = document.querySelector<HTMLElement>('[data-player="1"]')?.getBoundingClientRect();
      const statusBox = statusNode.getBoundingClientRect();
      if (you) left = Math.max(left, you.right - canvasBox.left + 6);
      if (computer) right = Math.max(right, canvasBox.right - computer.left + 6);
      // Side scores sit in the margins. The cloth can rise beside them.
      top = Math.max(topBox.bottom, statusBox.bottom) - canvasBox.top + 2;
    }
    scene.setPlayfield({
      top,
      right,
      bottom: canvasBox.bottom - controlsBox.top,
      left,
    });
  };

  window.addEventListener("resize", () => {
    scene.resize();
    syncPlayfield();
  });

  if (params.get("e2e") === "1") {
    const api = {
      forceResult(winner: 0 | 1) {
        shotActive = false;
        cpuPhase = "idle";
        cpuPlan = null;
        cpuSteps = null;
        match = {
          ...match,
          status: winner === 0 ? "won" : "lost",
          winner,
          message: winner === 0 ? "You won the rack." : "Computer won the rack.",
          announcement: winner === 0 ? "You won the rack." : "Computer won the rack.",
          racksWon: winner === 0 ? [match.racksWon[0] + 1, match.racksWon[1]] : [match.racksWon[0], match.racksWon[1] + 1],
        };
        refreshControls();
      },
      snapshot() {
        return {
          current: match.current,
          mode: match.mode,
          status: match.status,
          group0: match.players[0].group,
          group1: match.players[1].group,
          message: match.message,
        };
      },
      assignGroups() {
        for (const ball of table.balls) {
          if (ball.id === 1 || ball.id === 2) ball.pocketed = true;
        }
        match = {
          ...match,
          breakShot: false,
          players: [
            { name: "You", group: "solids" },
            { name: match.players[1].name, group: "stripes" },
          ],
          message: "You are solids. Computer is stripes.",
          announcement: "You are solids. Computer is stripes.",
        };
        refreshControls();
      },
    };
    (window as unknown as { __midnightPool: typeof api }).__midnightPool = api;
  }

  drawSpinPad();
  refreshControls();
  syncPlayfield();
  maybeStartComputer();

  const frame = (now: number) => {
    const rawDt = Math.min(0.25, (now - lastTime) / 1000);
    lastTime = now;
    tickComputer(now);
    const finalBall = objectBallsLeft() <= 1 && shotActive;
    const timeScale = finalBall && !reducedMotion ? 0.38 : 1;
    accumulator += rawDt * timeScale;

    let steps = 0;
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
    syncPlayfield();
    const showCue = !shotActive && match.status === "playing" && !placing && (humanTurn() || cpuPhase === "line" || cpuPhase === "practice" || cpuPhase === "strike");
    scene.sync(
      table,
      {
        aimAngle,
        showCue,
        showAim: showCue,
        paths,
        ghost,
        finalBall,
        reducedMotion,
        cameraMode,
        aimLocked,
        computerTurn: match.mode === "computer" && match.current === 1 && match.status === "playing",
        shotActive,
        rackOver: match.status !== "playing",
        cuePull,
        orbitYaw,
        orbitPitch,
        zoom,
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

function formatFixed(value: number, digits: number): string {
  const rounded = Number(value.toFixed(digits));
  const safe = !Number.isFinite(rounded) || Object.is(rounded, -0) ? 0 : rounded;
  return safe.toFixed(digits);
}

function spinLabel(wx: number, wy: number, wz: number): string {
  const roll = Math.hypot(wx, wy);
  return `spin ${formatFixed(roll, 0)}, side ${formatFixed(wz, 0)}`;
}

function shortestAngle(delta: number): number {
  let value = delta;
  while (value > Math.PI) value -= Math.PI * 2;
  while (value < -Math.PI) value += Math.PI * 2;
  return value;
}

function ease(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}
