import { groupOf, type MatchState } from "../game/rules";
import type { Ball } from "../physics/types";

function groupLabel(group: MatchState["players"][number]["group"]): string {
  if (group === "solids") return "Solids";
  if (group === "stripes") return "Stripes";
  return "Open";
}

function ballIdsFor(match: MatchState, player: 0 | 1, balls: readonly Ball[]): number[] {
  const group = match.players[player].group;
  if (group === "open") {
    return balls.filter((ball) => ball.id !== 0 && ball.pocketed).map((ball) => ball.id);
  }
  const ids = balls
    .filter((ball) => groupOf(ball.id) === group)
    .map((ball) => ball.id)
    .sort((a, b) => a - b);
  const cleared = ids.every((id) => balls.find((ball) => ball.id === id)?.pocketed);
  if (cleared) ids.push(8);
  return ids;
}

function icon(ball: Ball): HTMLSpanElement {
  const node = document.createElement("span");
  const kind = groupOf(ball.id);
  node.className = "ball-icon";
  if (kind === "stripes") node.classList.add("stripe");
  if (kind === "eight") node.classList.add("eight");
  if (ball.pocketed) node.classList.add("down");
  node.textContent = String(ball.id);
  const state = ball.pocketed ? "potted" : "still on the table";
  const shape = kind === "stripes" ? "stripe" : kind === "solids" ? "solid" : "eight";
  node.setAttribute("aria-label", `${ball.id} ${shape}, ${state}`);
  node.title = `${ball.id} ${shape}, ${state}`;
  return node;
}

export function renderScoreboard(match: MatchState, balls: readonly Ball[]): void {
  const root = document.querySelector("#scoreboard");
  if (!root) return;
  for (const player of [0, 1] as const) {
    const side = root.querySelector(`[data-player="${player}"]`);
    if (!side) continue;
    const name = side.querySelector("[data-name]");
    const group = side.querySelector("[data-group]");
    const row = side.querySelector("[data-balls]");
    const count = side.querySelector("[data-count]");
    if (name) name.textContent = match.players[player].name;
    if (group) group.textContent = groupLabel(match.players[player].group);
    if (row) {
      row.replaceChildren();
      const ids = ballIdsFor(match, player, balls);
      if (ids.length === 0) {
        const empty = document.createElement("span");
        empty.className = "score-count ball-empty";
        empty.textContent = match.players[player].group === "open" ? "No balls down yet" : "";
        row.append(empty);
      }
      for (const id of ids) {
        const ball = balls.find((item) => item.id === id);
        if (ball) row.append(icon(ball));
      }
    }
    if (count) {
      const groupName = match.players[player].group;
      if (groupName === "open") {
        const down = balls.filter((ball) => ball.id !== 0 && ball.pocketed).length;
        count.textContent = `${down} down`;
      } else {
        const own = balls.filter((ball) => groupOf(ball.id) === groupName);
        const potted = own.filter((ball) => ball.pocketed).length;
        const eight = balls.find((ball) => ball.id === 8);
        const cleared = own.every((ball) => ball.pocketed);
        count.textContent = cleared
          ? eight?.pocketed
            ? "8 potted"
            : "On the 8"
          : `${potted} of 7 potted`;
      }
    }
  }

  const turn = document.querySelector("#turn-label");
  if (turn) {
    if (match.status !== "playing") turn.textContent = "Rack over";
    else if (match.breakShot) turn.textContent = `${match.players[match.current].name} to break`;
    else turn.textContent = `${match.players[match.current].name} to shoot`;
  }
  const racks = document.querySelector("#rack-score");
  if (racks) {
    racks.textContent = `Racks: ${match.players[0].name} ${match.racksWon[0]}, ${match.players[1].name} ${match.racksWon[1]}`;
  }
  root.setAttribute(
    "aria-label",
    `${match.players[0].name} ${groupLabel(match.players[0].group)}, ${match.players[1].name} ${groupLabel(match.players[1].group)}. ${turn?.textContent ?? ""}`,
  );
}
