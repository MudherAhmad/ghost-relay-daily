import {
  collectSparks, courseFor, distance, earnsLink, echoesPattern, exitsOf, inheritedStart, inspectPath, isSurge, laneLeft, LANE, MAX_POINTS, patternFrom, riftsFor, secondsFor, sparksFor, touchRifts
} from './geometry.mjs';
import { paintTerrain } from './terrain.mjs';

const WIDTH = 1080;
const HEIGHT = 390;
const COLORS = ["#79ebff", "#ffba76", "#b9a2ff"];
const board = document.querySelector("#board");
const ctx = board.getContext("2d");
const app = document.querySelector("main");
const phonePreview = app.hasAttribute("data-phone-preview");
const stations = [...document.querySelectorAll(".station")];
const terrain = document.createElement("canvas");
const coastIllustration = new Image();
terrain.width = WIDTH;
terrain.height = HEIGHT;
let terrainEdition;
const ui = Object.fromEntries(
  ["edition", "turn", "timer", "score", "heading", "hint", "result", "progress", "primary", "refresh", "practice", "replay", "rewind", "echo", "danger"]
    .map(id => [id, document.getElementById(id)])
);
const sound = connectGameSound(document.getElementById("sound"), {
  start: { notes: [392, 587], wave: "triangle" },
  spark: { notes: [880, 1175], gap: .045, decay: .18 },
  rift: { notes: [172, 118], wave: "triangle", gap: .07, decay: .25 },
  beacon: { notes: [659, 784, 1047], wave: "sine", gap: .07, decay: .35 },
  finish: { notes: [523, 659, 784, 1047], wave: "triangle" }
});
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
const compact = matchMedia("(max-width: 620px)");

let routes = [];
let sparks = [];
let pattern = [];
let activeRifts = [];
let edition;
let joined = false;
let signedIn = false;
let phase = "loading";
let message = "";
let syncing = false;
let viewLeft = 0;
let viewWidth = WIDTH;
let drawFrame = 0;
let path = [];
let lit = new Set();
let deadline = 0;
let pointer = null;
let attempt;
let clockFrame = 0;
let lastSample = -Infinity;
let practice = null;
let gate = null;
let replayProgress = null;
let replayFrame = 0;
let rewindPoints = [];
let touched = new Set();
let riftFeedbackUntil = 0;
let lastPaint = 0;
let beaconPulseAt = -Infinity;

function layoutBoard() {
  const closeUp = compact.matches && phase === "play";
  viewLeft = closeUp ? laneLeft(routes.length) - 25 : 0;
  viewWidth = closeUp ? LANE + 50 : WIDTH;
  const scale = Math.min(devicePixelRatio || 1, 2);
  board.width = viewWidth * scale;
  board.height = HEIGHT * scale;
  ctx.setTransform(scale, 0, 0, scale, -viewLeft * scale, 0);
  pointer = null;
  renderNow();
}

function renderNow() {
  cancelAnimationFrame(drawFrame);
  drawFrame = 0;
  draw();
  if (!reduceMotion.matches && performance.now() - beaconPulseAt < 950) queueDraw();
}

function queueDraw() {
  if (!drawFrame) drawFrame = requestAnimationFrame(renderNow);
}

function line(points, color, width) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  points.forEach(({ x, y }, i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
  ctx.stroke();
  ctx.restore();
}

function trace(points, color) {
  line(points, color + "35", 15);
  line(points, color, 4);
}

function dot({ x, y }, radius, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
}

function diamond(x, y, color, collected) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.PI / 4);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 2;
  if (collected) ctx.fillRect(-6, -6, 12, 12);
  else ctx.strokeRect(-6, -6, 12, 12);
  ctx.restore();
}

function drawBeacon(point, color, on, pulse = 0) {
  const { x, y } = point;
  ctx.save();
  if (on) {
    const light = ctx.createRadialGradient(x, y, 4, x, y, 50 + pulse * 17);
    light.addColorStop(0, "#fff3c9cf");
    light.addColorStop(.31, color + "65");
    light.addColorStop(1, color + "00");
    ctx.fillStyle = light;
    ctx.fillRect(x - 70, y - 70, 140, 140);
    const beam = ctx.createLinearGradient(x, y, x - 115, y - 62);
    beam.addColorStop(0, "#ffe7ad99");
    beam.addColorStop(1, "#ffdf9000");
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x - 115, y - 72 - pulse * 7);
    ctx.lineTo(x - 126, y - 25 - pulse * 7);
    ctx.closePath();
    ctx.fill();
    if (pulse > 0) {
      ctx.globalAlpha = pulse * .64;
      ctx.strokeStyle = "#fff3c1";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, 16 + (1 - pulse) * 43, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }
  ctx.fillStyle = on ? "#f8dea0" : "#101c2a";
  ctx.strokeStyle = on ? "#fff2bc" : color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x - 7, y + 15);
  ctx.lineTo(x - 4, y - 2);
  ctx.lineTo(x + 4, y - 2);
  ctx.lineTo(x + 7, y + 15);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  dot(point, 8, on ? "#fff8d3" : color);
  if (!on) dot(point, 4, "#152b35");
  ctx.restore();
}

function drawRift(rift, index, elapsed) {
  const pulse = reduceMotion.matches ? 0 : (1 + Math.sin(elapsed * 3 + index)) * 3;
  dot(rift, rift.radius + 5 + pulse, "#f04e7830");
  dot(rift, rift.radius, touched.has(index) ? "#64253e" : "#260e23");
  ctx.save();
  ctx.strokeStyle = "#ff91ac";
  ctx.lineWidth = 2;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.arc(rift.x, rift.y, rift.radius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
  line([{ x: rift.x - 6, y: rift.y - 6 }, { x: rift.x + 6, y: rift.y + 6 }], "#ff91ac", 2);
  line([{ x: rift.x + 6, y: rift.y - 6 }, { x: rift.x - 6, y: rift.y + 6 }], "#ff91ac", 2);
}

function showDanger() {
  const active = ["ready", "play", "empty"].includes(phase);
  ui.danger.hidden = !active && phase !== "final";
  if (active) {
    const count = routes.length + 1;
    ui.danger.textContent = count + (count === 1 ? " rift" : " rifts") +
      (phase === "play" && touched.size ? " · Rift touched. Rewind to recover a clean trace." : " · Avoid the marked rings for a clean trace.");
  } else if (phase === "final") {
    const clean = routes.filter(route => route.riftHits === 0).length;
    ui.danger.textContent = clean + " / 3 clean traces.";
  }
}

function draw() {
  if (terrainEdition !== (edition ?? null)) {
    terrainEdition = edition ?? null;
    paintTerrain(terrain, laneLeft, LANE, edition, coastIllustration);
  }
  ctx.drawImage(terrain, 0, 0);
  const index = routes.length;
  const now = performance.now();
  const elapsed = reduceMotion.matches ? 0 : now / 1000;
  const pulse = reduceMotion.matches ? 0 : Math.max(0, 1 - (now - beaconPulseAt) / 950);
  for (let lane = 0; lane < COLORS.length; lane++) {
    const x = laneLeft(lane);
    const color = COLORS[lane];
    ctx.font = "700 20px system-ui";
    ctx.textAlign = "center";
    ctx.fillStyle = lane <= index ? color : "#c1d0ca";
    const route = routes[lane];
    ctx.fillText(route ? `Station ${lane + 1}  /  ${route.score} sparks` : `Station ${lane + 1}`, x + LANE / 2, 36);
    if (lane === index && ["ready", "play", "empty"].includes(phase)) {
      activeRifts.forEach((rift, i) => drawRift(rift, i, elapsed));
      sparks.forEach(([sx, sy], spark) => {
        diamond(x + sx, sy, color, phase === "play" && lit.has(spark));
        const order = pattern.indexOf(spark);
        if (order === -1) return;
        ctx.font = "700 20px system-ui";
        ctx.textAlign = "center";
        ctx.fillStyle = "#eef4ff";
        ctx.fillText(String(order + 1), x + sx, sy - 15);
      });
    }
  }

  routes.forEach(({ points }, lane) => {
    const progress = replayProgress === null ? 1 : Math.min(1, replayProgress - lane);
    if (progress <= 0) return;
    const portion = progress === 1 ? points : points.slice(0, Math.max(1, Math.ceil(progress * points.length)));
    const tip = portion.at(-1);
    if (progress === 1) drawBeacon(tip, COLORS[lane], true, lane === index - 1 ? pulse : 0);
    trace(portion, COLORS[lane]);
    dot(tip, 4, COLORS[lane]);
  });

  if (edition && phase !== "final" && index < COLORS.length) {
    const tip = phase === "play" ? path.at(-1) : inheritedStart(index, routes.at(-1));
    exitsOf(index).forEach((exit, gateIndex) => {
      const litBeacon = phase === "play" && gate?.y === exit.y;
      drawBeacon(exit, COLORS[index], litBeacon, litBeacon ? pulse : 0);
      ctx.font = "800 14px system-ui";
      ctx.textAlign = "right";
      const label = index === COLORS.length - 1 ? "FINISH" : gateIndex ? "SURGE" : "STEADY";
      ctx.lineWidth = 4;
      ctx.strokeStyle = "#182325";
      ctx.strokeText(label, exit.x - 19, exit.y - 12);
      ctx.fillStyle = "#f7f5eb";
      ctx.fillText(label, exit.x - 19, exit.y - 12);
    });
    if (phase === "play") trace(path, COLORS[index]);
    const tipColor = phase === "play" && gate ? "#ffedb3" : COLORS[index];
    dot(tip, 17, tipColor + "39");
    dot(tip, 9, tipColor);
    dot(tip, 3, "#ffffff");
    if (phase === "ready" || (phase === "play" && path.length === 1)) {
      ctx.textAlign = "left";
      ctx.font = "800 14px system-ui";
      ctx.lineWidth = 4;
      ctx.strokeStyle = "#101c2a";
      const label = "START";
      ctx.strokeText(label, tip.x + 14, tip.y - 7);
      ctx.fillStyle = "#f8f2d5";
      ctx.fillText(label, tip.x + 14, tip.y - 7);
    }
  } else if (phase === "final" && replayProgress === null) {
    dot(routes.at(-1).points.at(-1), 7, "#eef4ff");
  }
}

function showEcho() {
  const previous = routes.at(-1);
  const active = ["ready", "play"].includes(phase) && pattern.length === 3;
  const finished = phase === "final";
  ui.echo.hidden = !active && !finished;
  if (active) {
    const heard = [...lit].filter(spark => pattern.includes(spark));
    if (phase === "ready" || heard.length === 0) {
      ui.echo.textContent = "The last player left an Echo. Match their numbered sparks to carry it on.";
    } else if (echoesPattern(lit, previous)) {
      ui.echo.textContent = "Echo carried. You matched the previous player's signal.";
    } else if (heard.every((spark, index) => spark === pattern[index])) {
      ui.echo.textContent = `Echo ${heard.length} / 3. Next is spark ${heard.length + 1}.`;
    } else {
      ui.echo.textContent = "Echo out of order. Continue to the beacon or rewind your last stroke.";
    }
  } else if (finished) {
    const matched = routes.filter((route, lane) => echoesPattern(route.order ?? [], routes[lane - 1])).length;
    const offered = routes.slice(0, -1).filter(route => patternFrom(route).length).length;
    ui.echo.textContent = matched + " / " + offered + " echoes matched.";
  }
}

function show() {
  cancelAnimationFrame(replayFrame);
  replayProgress = null;
  ui.replay.hidden = phase !== "final";
  if (phase !== "play") board.classList.remove("rift-hit");
  const turns = routes.length;
  const playing = phase === "play";
  app.dataset.phase = phase;
  app.toggleAttribute("data-gate-lit", playing && !!gate);
  stations.forEach((station, lane) => {
    const saved = routes[lane];
    const current = lane === turns && !!edition;
    station.dataset.state = saved ? "done" : current ? "current" : "pending";
    if (current) station.setAttribute("aria-current", "step");
    else station.removeAttribute("aria-current");
    station.querySelector(".station-status").textContent = saved ? saved.score + " / 6 sparks" :
      current ? (playing ? "Drawing" : "Ready to light") : "Unlit";
  });
  ui.edition.textContent = edition ? courseFor(edition).name + " · " + (practice ? "Solo practice" : edition + " UTC") : "";
  ui.turn.textContent = turns + " / 3 traces";
  ui.primary.hidden = !["ready", "empty", "play", "retry", "error"].includes(phase);
  ui.primary.disabled = playing && !gate;
  ui.rewind.hidden = !playing;
  ui.rewind.disabled = !playing || path.length < 2;
  ui.practice.hidden = phonePreview ? phase !== "final" : !edition || ["play", "saving", "retry"].includes(phase);
  ui.practice.textContent = phonePreview ? "Play again" : practice ? "Back to shared board" : "Try solo practice";
  ui.refresh.hidden = !!practice || !["waiting", "ready", "guest"].includes(phase);
  ui.timer.hidden = !playing;
  ui.progress.hidden = !playing;
  const links = routes.filter((route, lane) => earnsLink(route, routes[lane - 1])).length;
  const result = phase === "final" ? [message, links + " / 2 surge links earned."].filter(Boolean).join(" ") : message;
  ui.result.hidden = !result;
  ui.result.textContent = result;
  ui.score.textContent = playing
    ? lit.size + " / 6 sparks"
    : routes.reduce((sum, route) => sum + route.score, 0) + " / 18 sparks";

  const copy = {
    loading: ["Loading today’s relay", "Getting the shared board."],
    ready: turns
      ? ["Pick up the last player’s trace", "Start at their beacon. Leave a new light for the next person.", "Continue the trail"]
      : ["Leave the first trace", "Drag from the glowing point to light a beacon. Leave your light for the next player.", "Start drawing"],
    play: ["Draw your trace", "Collect sparks and light the final beacon.", "Reach a beacon"],
    waiting: ["Your trace is on the board", "Your beacon is lit. Come back to this post to see who carried it farther."],
    guest: ["See today’s shared trail", "Sign in to Reddit to add a trace."],
    saving: ["Saving your trace", "Checking the shared board."],
    retry: ["Couldn’t confirm the save", "Try again to send the same trace.", "Retry save"],
    empty: ["No gate reached", "Draw from the glowing dot to either gate on the right.", "Try again"],
    error: ["Couldn’t load the relay", "Check your connection and try again.", "Reload board"],
    final: ["Three traces. One trail.", "The coast is lit. Replay the three lights, then discover a different route tomorrow."]
  }[phase];
  [ui.heading.textContent, ui.hint.textContent, ui.primary.textContent = ""] = copy;
  if (playing && turns < COLORS.length - 1) ui.hint.textContent = "Steady passes a regular route. Surge adds a tougher route and a team bonus.";
  if (["ready", "play"].includes(phase) && isSurge(routes.at(-1))) {
    ui.hint.textContent = "You inherited Surge. Collect 5 sparks to earn a link. " + ui.hint.textContent;
  }
  sparks = edition ? sparksFor(edition, routes.at(-1)) : [];
  pattern = patternFrom(routes.at(-1));
  activeRifts = edition && turns < COLORS.length ? riftsFor(turns, sparks) : [];
  showEcho();
  showDanger();
  layoutBoard();
}

function applyState(state, notice = "") {
  edition = state.date;
  routes = state.routes;
  joined = state.joined;
  signedIn = state.signedIn;
  message = notice;
  phase = routes.length === COLORS.length ? "final" : joined ? "waiting" : signedIn ? "ready" : "guest";
  show();
}

async function refresh() {
  if (practice || syncing || !["loading", "ready", "guest", "waiting", "error", "empty"].includes(phase)) return;
  syncing = true;
  try {
    const response = await fetch("/api/relay", { cache: "no-store" });
    if (!response.ok) throw new Error("Board unavailable");
    const state = await response.json();
    if (practice || ["play", "saving", "retry"].includes(phase) || state.routes.length < routes.length) return;
    if (state.routes.length !== routes.length || state.signedIn !== signedIn || ["loading", "error"].includes(phase)) {
      applyState(state);
    }
  } catch {
    if (phase === "loading" || phase === "error") phase = "error";
    else if (!["play", "saving", "retry"].includes(phase)) message = "Couldn’t check for new traces.";
    if (!["play", "saving", "retry"].includes(phase)) show();
  } finally {
    syncing = false;
  }
}

async function submit() {
  cancelAnimationFrame(clockFrame);
  pointer = null;
  if (!gate) {
    phase = "empty";
    show();
    return;
  }
  if (practice) {
    const route = inspectPath(path, routes.length, edition, routes.at(-1));
    if (!route) return;
    routes.push(route);
    phase = routes.length === COLORS.length ? "final" : "ready";
    message = phase === "final" ? "All three beacons are lit." : "Beacon lit. The next trace starts where yours ended.";
    sound("finish");
    beaconPulseAt = performance.now();
    show();
    return;
  }
  phase = "saving";
  show();
  try {
    const response = await fetch("/api/relay", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lane: routes.length, attempt, points: path })
    });
    const result = await response.json();
    if (response.ok) {
      sound("finish");
      beaconPulseAt = performance.now();
      applyState(result.state, "Beacon lit. Your trace is saved.");
    } else if (response.status === 409) {
      applyState(result.state, "The board changed while you drew. Check the latest trail.");
    } else if (response.status === 422) {
      applyState(result.state, "Draw a longer trace from the glowing dot and try again.");
    } else if (response.status === 401) {
      phase = "guest";
      show();
    } else {
      throw new Error("Save not confirmed");
    }
  } catch {
    phase = "retry";
    show();
  }
}

function updateClock() {
  if (phase !== "play") return;
  const now = performance.now();
  if (!reduceMotion.matches && now - lastPaint > 40) {
    lastPaint = now;
    queueDraw();
  }
  board.classList.toggle("rift-hit", now < riftFeedbackUntil);
  const seconds = Math.max(0, Math.min(secondsFor(routes.length), Math.ceil((deadline - performance.now()) / 1000)));
  ui.timer.textContent = seconds + "s remaining";
  ui.timer.toggleAttribute("data-urgent", seconds <= 10);
  ui.progress.value = seconds;
  if (!seconds) void submit();
  else clockFrame = requestAnimationFrame(updateClock);
}

ui.primary.addEventListener("click", event => {
  if (phase === "play" || phase === "retry") {
    void submit();
    return;
  }
  if (phase === "error") {
    void refresh();
    return;
  }
  if (!["ready", "empty"].includes(phase)) return;
  path = [inheritedStart(routes.length, routes.at(-1))];
  gate = null;
  beaconPulseAt = -Infinity;
  rewindPoints = [];
  touched = new Set();
  riftFeedbackUntil = 0;
  lit = new Set();
  attempt = crypto.randomUUID();
  message = "";
  lastSample = -Infinity;
  ui.progress.max = secondsFor(routes.length);
  deadline = performance.now() + secondsFor(routes.length) * 1000;
  phase = "play";
  sound("start");
  show();
  if (event.detail === 0) board.focus({ preventScroll: true });
  updateClock();
});

function boardPoint(event) {
  const rect = board.getBoundingClientRect();
  return {
    x: Math.round(viewLeft + (event.clientX - rect.left - board.clientLeft) * viewWidth / board.clientWidth),
    y: Math.round((event.clientY - rect.top - board.clientTop) * HEIGHT / board.clientHeight)
  };
}

board.addEventListener("pointerdown", event => {
  if (phase !== "play" || pointer !== null || event.button !== 0 || performance.now() >= deadline) return;
  if (distance(boardPoint(event), path.at(-1)) > 32) return;
  pointer = event.pointerId;
  lastSample = -Infinity;
  rewindPoints.push(path.length);
  board.setPointerCapture(pointer);
});

function addPoint(candidate) {
  const lane = routes.length;
  const left = laneLeft(lane);
  const point = {
    x: Math.min(left + LANE, Math.max(left, candidate.x)),
    y: Math.min(347, Math.max(58, candidate.y))
  };
  const exit = exitsOf(lane).find(candidateExit => distance(candidateExit, point) <= 17);
  const next = exit ?? point;
  const previous = path.at(-1);
  if (distance(previous, next) < 4 && !exit) return false;
  path.push(next);
  gate = exit ?? null;
  const oldScore = lit.size;
  collectSparks(lit, sparks, routes.length, previous, next);
  const lastHit = touched.size;
  touchRifts(touched, activeRifts, previous, next);
  if (touched.size !== lastHit) {
    riftFeedbackUntil = performance.now() + 400;
    sound("rift");
    showDanger();
  }
  if (lit.size > oldScore) sound("spark");
  ui.score.textContent = lit.size + " / 6 sparks";
  if (pattern.length) showEcho();
  ui.primary.disabled = !gate;
  ui.rewind.disabled = false;
  if (gate) {
    beaconPulseAt = performance.now();
    sound("beacon");
    app.setAttribute("data-gate-lit", "");
    ui.primary.textContent = lane === COLORS.length - 1 ? "Light the coast" : "Pass the light";
    ui.result.hidden = false;
    ui.result.textContent = lane === COLORS.length - 1 ? "Final beacon lit. Reveal the coast." :
      isSurge({ points: path }) ? "Surge beacon lit. The next player can earn a team link." :
        "Steady beacon lit. The next player inherits this starting point.";
  }
  queueDraw();
  return true;
}

window.addEventListener("pointermove", event => {
  if (phase !== "play" || pointer !== event.pointerId || performance.now() >= deadline ||
      gate || path.length >= MAX_POINTS - 1 || event.timeStamp - lastSample < 13) return;
  if (addPoint(boardPoint(event))) lastSample = event.timeStamp;
});

const keyDirections = {
  ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]
};
board.addEventListener("keydown", event => {
  const direction = keyDirections[event.key];
  if (!direction || phase !== "play" || pointer !== null || performance.now() >= deadline ||
      gate || path.length >= MAX_POINTS - 1) return;
  event.preventDefault();
  const tip = path.at(-1);
  const checkpoint = path.length;
  const [dx, dy] = direction;
  if (addPoint({ x: tip.x + dx * 12, y: tip.y + dy * 12 }) && !event.repeat) rewindPoints.push(checkpoint);
});
for (const event of ["pointerup", "pointercancel"]) {
  window.addEventListener(event, value => {
    if (value.pointerId === pointer) pointer = null;
  });
}

compact.addEventListener("change", layoutBoard);
ui.refresh.addEventListener("click", refresh);
ui.rewind.addEventListener("click", () => {
  if (phase !== "play" || path.length < 2) return;
  pointer = null;
  const checkpoint = rewindPoints.pop() ?? 1;
  path.length = Math.max(1, Math.min(checkpoint, path.length - 1));
  gate = null;
  lit = new Set();
  touched = new Set();
  for (let i = 1; i < path.length; i++) {
    collectSparks(lit, sparks, routes.length, path[i - 1], path[i]);
    touchRifts(touched, activeRifts, path[i - 1], path[i]);
  }
  show();
});
ui.replay.addEventListener("click", () => {
  cancelAnimationFrame(replayFrame);
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const started = performance.now();
  function replay(now) {
    replayProgress = (now - started) / 620;
    if (replayProgress >= routes.length) replayProgress = null;
    renderNow();
    if (replayProgress !== null) replayFrame = requestAnimationFrame(replay);
  }
  replayFrame = requestAnimationFrame(replay);
});
ui.practice.addEventListener("click", () => {
  if (phonePreview) {
    applyState({ ...practice, routes: [] }, "Phone preview: play all three turns.");
    return;
  }
  if (practice) {
    const saved = practice;
    practice = null;
    applyState(saved);
    void refresh();
    return;
  }
  practice = { date: edition, routes, joined, signedIn };
  routes = [];
  phase = "ready";
  message = "Practice stays on this device.";
  show();
});
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) void refresh();
});
setInterval(() => {
  if (!document.hidden && ["ready", "guest", "waiting"].includes(phase)) void refresh();
}, 12000);
coastIllustration.addEventListener("load", () => {
  terrainEdition = undefined;
  queueDraw();
});
coastIllustration.src = "./coast-map.webp";
if (phonePreview) {
  practice = { date: new Date().toISOString().slice(0, 10), routes: [], joined: false, signedIn: true };
  applyState(practice, "Phone preview: play all three turns.");
} else {
  show();
  void refresh();
}
