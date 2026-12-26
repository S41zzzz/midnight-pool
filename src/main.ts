import "./style.css";
import { TableSounds } from "./audio/sounds";
import {
  choosePlacement,
  fallbackShot,
  planShotSteps,
  shotWhenTimeRunsOut,
  type PlannedShot,
} from "./game/ai";
import {
  COMPUTER_LINE_MS,
  advanceComputerTurn,
  computerTurnExpired,
  finishPlacement,
  idleComputerTurn,
  startComputerTurn,
  storePlan,
  type ComputerTurn,
} from "./game/computerTurn";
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
import { predictAim } from "./game/aimGuide";
import { legalTargets } from "./game/rules";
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
const musicBtn = document.querySelector<HTMLButtonElement>("#music-toggle");
const barBtn = document.querySelector<HTMLButtonElement>("#bar-toggle");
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
const startScreen = document.querySelector<HTMLElement>("#start-screen");
const playBtn = document.querySelector<HTMLButtonElement>("#play");
const menuToggle = document.querySelector<HTMLButtonElement>("#menu-toggle");
const menuPanel = document.querySelector<HTMLElement>("#menu-panel");
const menuClose = document.querySelector<HTMLButtonElement>("#menu-close");
const spinToggle = document.querySelector<HTMLButtonElement>("#spin-toggle");
const spinBlock = document.querySelector<HTMLElement>("#spin-block");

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
const musicNode = required(musicBtn, "music");
const barNode = required(barBtn, "bar noise");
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
const startScreenNode = required(startScreen, "start screen");
const playNode = required(playBtn, "play");
const menuToggleNode = required(menuToggle, "menu");
const menuPanelNode = required(menuPanel, "menu panel");
const menuCloseNode = required(menuClose, "menu close");
const spinToggleNode = required(spinToggle, "strike point");
const spinBlockNode = required(spinBlock, "strike point panel");

if (!webglAvailable()) {
  appNode.hidden = true;
  startScreenNode.hidden = true;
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
  if (saved === "behind" || saved === "top") return saved;
  if (saved === "dynamic") return "behind";
  if (saved === "steady") return "top";
  return reducedMotion ? "top" : "behind";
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
  let cuePull = 0;
  let lastAnnouncement = "";

  let cpuTurn: ComputerTurn = idleComputerTurn();
  let cpuFromAngle = 0;
  let cpuSteps: Generator<PlannedShot | null, PlannedShot> | null = null;
  let cpuBest: PlannedShot | null = null;
  let shotStartedAt = 0;
  let cpuPump = 0;
  const cpuBusy = () => cpuTurn.phase !== "idle";

  const humanTurn = () => match.mode === "solo" || match.current === 0;

  let statusTimer = 0;
  const setStatus = (text: string) => {
    if (statusNode.textContent === text) return;
    statusNode.textContent = text;
    statusNode.classList.remove("faded");
    window.clearTimeout(statusTimer);
    statusTimer = window.setTimeout(() => statusNode.classList.add("faded"), 2200);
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
    const locked = !humanTurn() || cpuBusy() || match.status !== "playing";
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
    cameraNode.setAttribute("aria-pressed", String(cameraMode === "top"));
    cameraNode.textContent = cameraMode === "behind" ? "Top view" : "Behind ball";
    cameraNode.setAttribute(
      "aria-label",
      cameraMode === "behind" ? "Switch to top view" : "Switch to behind ball view",
    );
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
    if (!humanTurn() || cpuBusy()) return;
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

  const cuePreviewLine = () => `Cue ${formatFixed(powerSpeed(), 2)} m/s, ${cueSpinLabel()}`;

  /** Fill the panel immediately so it has height before the next physics preview. */
  const showPhysicsReadout = () => {
    if (!physicsOn) {
      paths = [];
      physicsPanelNode.textContent = "";
      return;
    }
    if (shotActive) return;
    if (match.ballInHand !== "none") {
      paths = [];
      writeReadout(["Place the cue ball to preview the shot"]);
      return;
    }
    if (!physicsPanelNode.textContent) writeReadout([cuePreviewLine()]);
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
    // Keep a cue line on screen while the path preview is still computing.
    if (!physicsPanelNode.textContent) writeReadout([cuePreviewLine()]);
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
    shotStartedAt = performance.now();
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
    }
    // Ball in hand is a placement even when the cue ball stayed on the cloth.
    placing = match.ballInHand !== "none" && match.status === "playing" && humanTurn();
    if (placing) {
      match = {
        ...match,
        message: `${match.message} Tap the cloth to place the cue ball.`,
        announcement: `${match.announcement} Tap the cloth to place the cue ball.`,
      };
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
    cpuTurn = idleComputerTurn();
    cpuSteps = null;
    cpuBest = null;
    cuePull = 0;
    scene.resetOrientations();
    drawSpinPad();
    refreshControls();
    maybeStartComputer();
  };

  const maybeStartComputer = () => {
    if (match.mode !== "computer" || match.status !== "playing" || match.current !== 1) return;
    if (shotActive || cpuBusy()) return;
    cpuTurn = startComputerTurn(performance.now(), match.ballInHand !== "none");
    cpuSteps = null;
    cpuBest = null;
    match = {
      ...match,
      message: "Computer is thinking.",
      announcement: "Computer's turn. Computer is thinking.",
    };
    refreshControls();
    scheduleComputerPump();
  };

  /** Advance the computer on the clock, even when a slow frame delays the next draw. */
  const scheduleComputerPump = () => {
    if (cpuPump) return;
    const step = () => {
      cpuPump = 0;
      if (!cpuBusy() || shotActive) return;
      try {
        tickComputer(performance.now());
      } finally {
        if (cpuBusy() && !shotActive) cpuPump = window.setTimeout(step, 32);
      }
    };
    cpuPump = window.setTimeout(step, 32);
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

  const ensureComputerPlan = () => {
    if (cpuTurn.plan) return;
    cpuTurn = storePlan(
      cpuTurn,
      shotWhenTimeRunsOut(null, cpuBest, fallbackShot(table, match, level)),
    );
    cpuSteps = null;
  };

  const notePlanProgress = (plan: PlannedShot | null | undefined) => {
    if (plan) cpuBest = plan;
  };

  const tickComputer = (now: number) => {
    if (!cpuBusy() || shotActive) return;

    if (cpuTurn.phase === "place") {
      if (now < cpuTurn.thinkUntil && !computerTurnExpired(cpuTurn, now)) return;
      applyComputerPlacement();
      cpuTurn = finishPlacement(cpuTurn, now);
    }

    if ((cpuTurn.phase === "think" || cpuTurn.phase === "place") && !cpuTurn.plan) {
      if (!cpuSteps) cpuSteps = planShotSteps(table, match, level, rng);
      const sliceUntil = performance.now() + 7;
      try {
        let step = cpuSteps.next();
        notePlanProgress(step.value);
        while (!step.done && performance.now() < sliceUntil) {
          step = cpuSteps.next();
          notePlanProgress(step.value);
        }
        if (step.done) {
          // Keep the plan even when it arrives before the think pause ends.
          cpuTurn = storePlan(
            cpuTurn,
            shotWhenTimeRunsOut(step.value, cpuBest, fallbackShot(table, match, level)),
          );
          cpuSteps = null;
        }
      } catch {
        cpuSteps = null;
        ensureComputerPlan();
      }
    }

    if (computerTurnExpired(cpuTurn, now)) ensureComputerPlan();
    if (cpuTurn.phase === "line" && !cpuTurn.plan) ensureComputerPlan();

    const before = cpuTurn.phase;
    cpuTurn = advanceComputerTurn(cpuTurn, now);

    if (cpuTurn.phase === "line" && cpuTurn.plan) {
      if (before !== "line") {
        cpuFromAngle = aimAngle;
        match = {
          ...match,
          message: "Computer is lining up the shot.",
          announcement: "Computer is lining up the shot.",
        };
        refreshControls();
      }
      const t = Math.min(1, 1 - (cpuTurn.lineUntil - now) / COMPUTER_LINE_MS);
      aimAngle = cpuFromAngle + shortestAngle(cpuTurn.plan.shot.angle - cpuFromAngle) * ease(t);
      tipX = cpuTurn.plan.shot.tipX * ease(t);
      tipY = cpuTurn.plan.shot.tipY * ease(t);
      powerNode.value = String(Math.round((cpuTurn.plan.shot.speed / MAX_CUE_SPEED) * 100));
      drawSpinPad();
      predictionDirty = true;
    }

    if (cpuTurn.phase === "practice" && cpuTurn.plan) {
      if (before !== "practice") {
        match = {
          ...match,
          message: "Computer takes a practice stroke.",
          announcement: "Computer takes a practice stroke.",
        };
        refreshControls();
      }
      const cycle = 240;
      const elapsed = Math.max(0, now - cpuTurn.practiceAt);
      const local = (elapsed % cycle) / cycle;
      cuePull = local < 0.5 ? local * 2 : (1 - local) * 2;
    }

    if (cpuTurn.phase === "strike") {
      ensureComputerPlan();
      const shot = cpuTurn.plan?.shot ?? fallbackShot(table, match, level).shot;
      cpuTurn = idleComputerTurn();
      cpuSteps = null;
      cpuBest = null;
      cuePull = 0;
      match = {
        ...match,
        message: "Balls are moving.",
        announcement: "Computer shot. Balls are moving.",
      };
      beginShot(shot);
    }
  };

  const aimAt = (clientX: number, clientY: number) => {
    if (!humanTurn() || cpuBusy()) return;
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
      aimLocked = cameraMode === "behind";
      aimAt(event.clientX, event.clientY);
    }
  });
  canvasNode.addEventListener("pointermove", (event) => {
    const previous = pointers.get(event.pointerId);
    if (previous) pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size !== 1) return;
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
    if (!humanTurn() || cpuBusy()) return;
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
    showPhysicsReadout();
  });

  cameraNode.addEventListener("click", () => {
    cameraMode = cameraMode === "behind" ? "top" : "behind";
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

  const savedOn = (key: string) => window.localStorage.getItem(key) !== "off";
  const paintSoundButtons = () => {
    muteNode.setAttribute("aria-pressed", String(!sounds.muted));
    muteNode.textContent = sounds.muted ? "Game sounds off" : "Game sounds";
    musicNode.setAttribute("aria-pressed", String(sounds.ambience.musicOn));
    musicNode.textContent = sounds.ambience.musicOn ? "Music" : "Music off";
    barNode.setAttribute("aria-pressed", String(sounds.ambience.barOn));
    barNode.textContent = sounds.ambience.barOn ? "Bar noise" : "Bar noise off";
  };
  sounds.setMuted(!savedOn("midnight-pool-game"));
  sounds.ambience.musicOn = savedOn("midnight-pool-music");
  sounds.ambience.barOn = savedOn("midnight-pool-bar");
  paintSoundButtons();

  muteNode.addEventListener("click", () => {
    sounds.setMuted(!sounds.muted);
    window.localStorage.setItem("midnight-pool-game", sounds.muted ? "off" : "on");
    paintSoundButtons();
  });
  musicNode.addEventListener("click", () => {
    sounds.ambience.setMusic(!sounds.ambience.musicOn);
    window.localStorage.setItem("midnight-pool-music", sounds.ambience.musicOn ? "off" : "on");
    paintSoundButtons();
  });
  barNode.addEventListener("click", () => {
    sounds.ambience.setBar(!sounds.ambience.barOn);
    window.localStorage.setItem("midnight-pool-bar", sounds.ambience.barOn ? "off" : "on");
    paintSoundButtons();
  });

  const setMenuOpen = (open: boolean) => {
    menuPanelNode.hidden = !open;
    menuToggleNode.setAttribute("aria-expanded", String(open));
  };
  const setRulesOpen = (open: boolean) => {
    rulesPanelNode.hidden = !open;
    rulesNode.setAttribute("aria-expanded", String(open));
  };
  const setSpinOpen = (open: boolean) => {
    spinBlockNode.hidden = !open;
    spinToggleNode.setAttribute("aria-expanded", String(open));
  };
  menuToggleNode.addEventListener("click", () => setMenuOpen(menuPanelNode.hasAttribute("hidden")));
  menuCloseNode.addEventListener("click", () => setMenuOpen(false));
  spinToggleNode.addEventListener("click", () => setSpinOpen(spinBlockNode.hasAttribute("hidden")));
  playNode.addEventListener("click", () => {
    startScreenNode.hidden = true;
    void sounds.unlock();
  });
  rulesNode.addEventListener("click", () => {
    setMenuOpen(false);
    setRulesOpen(rulesPanelNode.hasAttribute("hidden"));
  });
  rulesCloseNode.addEventListener("click", () => setRulesOpen(false));
  restartNode.addEventListener("click", () => setMenuOpen(false));

  window.addEventListener("keydown", (event) => {
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLCanvasElement || event.target instanceof HTMLSelectElement) return;
    if (!humanTurn() || cpuBusy()) {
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
    statusStackNode.style.top = `${Math.ceil(topBox.bottom + 4)}px`;
    const stackBox = statusStackNode.getBoundingClientRect();
    const controlsBox = controlsNode.getBoundingClientRect();
    scene.setPlayfield({
      top: Math.max(topBox.bottom, stackBox.bottom) - canvasBox.top,
      right: 6,
      bottom: canvasBox.bottom - controlsBox.top,
      left: 6,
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
        cpuTurn = idleComputerTurn();
        cpuSteps = null;
        cpuBest = null;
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
      seatCue(x: number, y: number, aim: number) {
        const cue = cueBall(table);
        cue.pocketed = false;
        cue.x = x;
        cue.y = y;
        cue.vx = 0;
        cue.vy = 0;
        cue.wx = 0;
        cue.wy = 0;
        cue.wz = 0;
        placing = false;
        ghost = null;
        aimAngle = aim;
        match = {
          ...match,
          ballInHand: "none",
          breakShot: false,
          message: "Cue ball placed. Your shot.",
          announcement: "Cue ball placed. Your shot.",
        };
        predictionDirty = true;
        refreshControls();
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
    tickComputer(performance.now());
    if (cpuBusy() && !shotActive) scheduleComputerPump();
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
    // Spin follows the physics time actually stepped, including final-ball slow motion.
    const spinDt = steps * PHYSICS_DT;
    if (!shotActive) accumulator = 0;

    if (shotActive && !anyBallMoving(table.balls)) finishShot();
    else if (shotActive && performance.now() - shotStartedAt > 20000) {
      for (const ball of table.balls) {
        ball.vx = 0;
        ball.vy = 0;
        ball.wx = 0;
        ball.wy = 0;
        ball.wz = 0;
      }
      finishShot();
    }

    updatePrediction();
    syncPlayfield();
    const showCue = !shotActive && match.status === "playing" && !placing && (humanTurn() || cpuTurn.phase === "line" || cpuTurn.phase === "practice" || cpuTurn.phase === "strike");
    const guideAngle =
      cpuTurn.plan && (cpuTurn.phase === "line" || cpuTurn.phase === "practice" || cpuTurn.phase === "strike")
        ? cpuTurn.plan.shot.angle
        : aimAngle;
    const legalIds = legalTargets(match, table.balls);
    const guide = showCue ? predictAim(table, guideAngle, legalIds) : null;
    const groupsSet = match.players[0].group !== "open";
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
        cuePull,
        guide,
        legalIds,
        markLegal: groupsSet && humanTurn() && !shotActive && !placing,
      },
      rawDt,
      spinDt,
    );
    requestAnimationFrame(frame);
  };

  document.addEventListener("visibilitychange", () => {
    sounds.ambience.setHidden(document.hidden);
    if (document.hidden) {
      void sounds.audio?.suspend();
      return;
    }
    void sounds.audio?.resume();
    // A background tab pauses animation frames. Catch the computer up on return.
    lastTime = performance.now();
    tickComputer(lastTime);
  });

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
