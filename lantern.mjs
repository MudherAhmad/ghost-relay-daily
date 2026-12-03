import {
  WIDTH, HEIGHT, START, EXIT, SECONDS, SEED, RIFTS, RUNES, startRun, traceSegment
} from './lantern-rules.mjs';

const canvas = document.querySelector('#board');
const ctx = canvas.getContext('2d');
const ui = Object.fromEntries(
  ['title', 'hint', 'source', 'fuel', 'time', 'status', 'primary', 'share', 'others', 'retry', 'choices']
    .map(id => [id, document.getElementById(id)])
);
const sound = connectGameSound(document.getElementById('sound'), {
  start: { notes: [222, 330], wave: 'triangle' },
  seal: { notes: [550, 740], decay: .16 },
  rift: { notes: [124, 81], wave: 'triangle' },
  reveal: { notes: [330, 494, 660], gap: .19, decay: .6 }
});
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let source = SEED;
let available = [];
let signedIn = false;
let phase = 'ready';
let path = [];
let run = startRun(source);
let pointer = null;
let endsAt = 0;
let revealAt = 0;
let frame = 0;
let attempt;
let posting = false;
let updating = false;

const KEY = [[-105,0],[-124,-25],[-112,-50],[-83,-60],[-55,-43],[-59,-14],
  [-80,0],[-105,0],[-68,0],[-30,0],[105,0],[105,27],[73,27],[73,10],[51,10],[51,31],[28,31],[28,0]];
const BIRD = [[-137,17],[-79,-12],[-36,-60],[-20,-31],[0,-7],[42,-35],[91,-53],[136,-41],
  [87,-14],[58,17],[24,34],[-12,34],[-57,61],[-48,34],[-106,37],[-137,17]];
const ARCH = [[-101,54],[-101,-6],[-83,-42],[-47,-66],[0,-74],[47,-66],[83,-42],
  [101,-6],[101,54],[-101,54]];
const glyphs = [{ name: 'The Key', contour: KEY }, { name: 'The Night Bird', contour: BIRD }];
const arch = { name: 'The Gate', contour: ARCH };

function line(points, color, width) {
  if (points.length < 2) return;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  points.forEach(({ x, y }, index) => index ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
  ctx.stroke();
}

function dot(x, y, radius, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
}

function ambient(time) {
  const wall = ctx.createLinearGradient(0, 40, WIDTH, HEIGHT);
  wall.addColorStop(0, '#241b2d');
  wall.addColorStop(.5, '#322133');
  wall.addColorStop(1, '#1c1422');
  ctx.fillStyle = wall;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  const lampX = phase === 'reveal' ? 130 + 480 * Math.min((time - revealAt) / 2300, 1) : 290;
  const glow = ctx.createRadialGradient(lampX, 215, 0, lampX, 215, 325);
  glow.addColorStop(0, '#e7a05e59');
  glow.addColorStop(1, '#e7a05e00');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  for (let i = 0; i < 22; i++) {
    const x = i * 37;
    const tip = 18 + (i * 97) % 84;
    ctx.fillStyle = i % 2 ? '#140f1c85' : '#17111fc0';
    ctx.beginPath();
    ctx.moveTo(x - 17, 0);
    ctx.lineTo(x + 11, tip);
    ctx.lineTo(x + 44, 0);
    ctx.moveTo(x - 9, HEIGHT);
    ctx.lineTo(x + 22, HEIGHT - tip * .65);
    ctx.lineTo(x + 53, HEIGHT);
    ctx.fill();
  }
  for (let i = 0; i < 28; i++) {
    const drift = reduced.matches ? 0 : time / (120 + i % 3 * 40);
    dot((i * 149 + drift) % WIDTH, 47 + (i * 61) % 327, i % 5 ? 1 : 2, '#f8cb8e43');
  }
}

function resample(points, size) {
  const distances = [0];
  for (let i = 1; i < points.length; i++) {
    distances[i] = distances[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  }
  const total = distances.at(-1);
  let end = 1;
  return Array.from({ length: size }, (_, index) => {
    const target = index * total / (size - 1);
    while (end < distances.length - 1 && distances[end] < target) end++;
    const span = distances[end] - distances[end - 1];
    const t = span ? (target - distances[end - 1]) / span : 0;
    return {
      x: points[end - 1].x + (points[end].x - points[end - 1].x) * t,
      y: points[end - 1].y + (points[end].y - points[end - 1].y) * t
    };
  });
}

function showShadow(time) {
  const progress = reduced.matches ? 1 : Math.max(0, Math.min((time - revealAt) / 2300, 1));
  const aligned = progress * progress * (3 - 2 * progress);
  const { contour } = glyphs[run.rune] ?? arch;
  const outlines = resample(contour.map(([x, y]) => ({ x: 380 + x * 1.8, y: 208 + y * 1.8 })), 72);
  const inherited = resample(source.points, 36);
  const current = resample(path, 36);
  const ink = inherited.concat(current).map((point, index) => ({
    x: 380 + (point.x - 380) * .69 * (1 - aligned) + (outlines[index].x - 380) * aligned,
    y: 210 + (point.y - 210) * .92 * (1 - aligned) + (outlines[index].y - 210) * aligned
  }));
  const lx = 130 + progress * 480;
  const beam = ctx.createRadialGradient(lx, 352, 3, 380, 209, 290);
  beam.addColorStop(0, '#ffd87e80');
  beam.addColorStop(1, '#ffd87e00');
  ctx.fillStyle = beam;
  ctx.fillRect(20, 25, 720, 365);
  line(ink, '#ffcf944d', 33);
  line(ink.slice(0, 37), '#3a263a', 15);
  line(ink.slice(35), '#1c1425', 15);
  dot(lx, 352, 22, '#f2a85747');
  dot(lx, 352, 7, '#ffe196');
  if (progress < 1) frame = requestAnimationFrame(draw);
}

function draw(time = performance.now()) {
  frame = 0;
  ambient(time);
  if (phase === 'reveal') {
    showShadow(time);
    return;
  }
  const entry = source.points.map(point => ({
    x: START.x + (point.x - EXIT.x) * .09,
    y: START.y + (point.y - EXIT.y) * .65
  }));
  line(entry, '#a494ef55', 18);
  line(entry, '#b9abff', 4);
  for (const [index, rift] of RIFTS.entries()) {
    const safe = run.inherited.has(index) || run.sealed.has(index);
    const tone = safe ? '#82eeb5' : '#ff9b91';
    dot(rift.x, rift.y, rift.radius + 19, tone + '19');
    dot(rift.x, rift.y, rift.radius, safe ? '#214338' : '#451d2b');
    ctx.strokeStyle = tone;
    ctx.lineWidth = 2;
    ctx.setLineDash(safe ? [] : [5, 5]);
    ctx.beginPath();
    ctx.arc(rift.x, rift.y, rift.radius + 19, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = tone;
    ctx.textAlign = 'center';
    ctx.font = '700 20px system-ui';
    ctx.fillText(safe ? '✓' : '×', rift.x, rift.y + 7);
  }
  for (const [index, rune] of RUNES.entries()) {
    dot(rune.x, rune.y, 17, run.rune === index ? '#ffd592' : '#784f42');
    ctx.fillStyle = run.rune === index ? '#261927' : '#fff0c9';
    ctx.textAlign = 'center';
    ctx.font = '700 16px system-ui';
    ctx.fillText(index === 0 ? 'Ⅰ' : 'Ⅱ', rune.x, rune.y + 5);
  }
  line(path, '#f6b05b40', 18);
  line(path, '#ffd494', 4);
  dot(EXIT.x, EXIT.y, 20, '#f6ba7440');
  dot(EXIT.x, EXIT.y, 12, '#ffd494');
  dot(EXIT.x, EXIT.y, 7, '#34232c');
  const tip = path.at(-1) ?? START;
  dot(tip.x, tip.y, 18, '#ffd49449');
  dot(tip.x, tip.y, 8, '#fff0bd');
}

function redraw() {
  if (!frame) frame = requestAnimationFrame(draw);
}

function meter() {
  ui.fuel.textContent = 'Fuel ' + run.fuel + ' / 3';
  ui.time.textContent = phase === 'play'
    ? Math.max(0, Math.ceil((endsAt - performance.now()) / 1000)) + 's'
    : '';
}

function show() {
  ui.source.textContent = source.id === 'seed' ? 'Starter trace · drawn for this stage' : 'Inherited trace · another player';
  const copy = {
    ready: ['The Lantern', 'Drag from the glowing start to the far gate. Skim a rift’s outer ring to seal it for the next player.', 'Start drawing'],
    play: ['Carry the light', 'Avoid the dark centers. A long path and each seal spend fuel. Touch a marked lens to change the final shadow.'],
    reveal: [(glyphs[run.rune] ?? arch).name + ' revealed', 'The lantern casts a shadow from both traces. Leave yours for the next player or follow someone else’s.'],
    expired: ['The lantern went out', 'Reach the far gate before the timer expires.', 'Try again']
  }[phase];
  [ui.title.textContent, ui.hint.textContent, ui.primary.textContent = ''] = copy;
  ui.primary.hidden = !copy[2];
  ui.share.hidden = phase !== 'reveal';
  ui.share.disabled = posting;
  ui.others.hidden = phase !== 'reveal' && phase !== 'ready';
  ui.retry.hidden = phase !== 'reveal';
  if (phase !== 'reveal' && phase !== 'ready') ui.choices.hidden = true;
  meter();
  redraw();
}

function setup(next = source) {
  source = next;
  phase = 'ready';
  pointer = null;
  path = [];
  run = startRun(source);
  attempt = undefined;
  ui.status.textContent = run.inherited.size ? run.inherited.size + ' rifts already sealed by the previous player.' : '';
  ui.choices.hidden = true;
  show();
}

function begin() {
  if (phase === 'play') return;
  phase = 'play';
  path = [START];
  run = startRun(source);
  attempt = crypto.randomUUID();
  endsAt = performance.now() + SECONDS * 1000;
  sound('start');
  ui.status.textContent = '';
  show();
}

function finish() {
  const sealed = run.inherited.size + run.sealed.size;
  phase = 'reveal';
  revealAt = performance.now();
  pointer = null;
  ui.status.textContent = sealed + ' / 3 sealed rifts and ' + run.fuel + ' fuel for the next player.';
  sound('reveal');
  show();
}

function point(event) {
  const box = canvas.getBoundingClientRect();
  return {
    x: Math.round((event.clientX - box.left - canvas.clientLeft) * WIDTH / canvas.clientWidth),
    y: Math.round((event.clientY - box.top - canvas.clientTop) * HEIGHT / canvas.clientHeight)
  };
}

canvas.addEventListener('pointerdown', event => {
  if (event.button !== 0 || pointer !== null) return;
  const pos = point(event);
  const tip = path.at(-1) ?? START;
  if (Math.hypot(pos.x - tip.x, pos.y - tip.y) > 43) return;
  if (phase === 'ready') begin();
  if (phase !== 'play') return;
  pointer = event.pointerId;
  canvas.setPointerCapture(pointer);
});

window.addEventListener('pointermove', event => {
  if (phase !== 'play' || pointer !== event.pointerId || performance.now() >= endsAt || path.length >= 1600) return;
  const pos = point(event);
  const from = path.at(-1);
  const atGate = Math.hypot(pos.x - EXIT.x, pos.y - EXIT.y) <= 28;
  const to = atGate ? EXIT : { x: Math.min(722, Math.max(38, pos.x)), y: Math.min(368, Math.max(52, pos.y)) };
  if (!atGate && Math.hypot(to.x - from.x, to.y - from.y) < 4) return;
  const seals = run.sealed.size;
  const touched = run.touched.size;
  traceSegment(run, from, to);
  path.push(to);
  if (run.sealed.size > seals) {
    ui.status.textContent = 'Rift sealed for the next player.';
    sound('seal');
  } else if (run.touched.size > touched) {
    ui.status.textContent = 'Rift crossed. Its center stays open.';
    sound('rift');
  }
  meter();
  if (atGate) finish();
  else redraw();
});
for (const kind of ['pointerup', 'pointercancel']) {
  window.addEventListener(kind, event => { if (event.pointerId === pointer) pointer = null; });
}

async function readTraces() {
  const response = await fetch('/api/lantern', { cache: 'no-store' });
  if (!response.ok) throw new Error('Could not load traces');
  ({ traces: available, signedIn } = await response.json());
}

ui.primary.onclick = begin;
ui.retry.onclick = () => setup();
ui.others.onclick = async () => {
  if (updating) return;
  updating = true;
  try {
    await readTraces();
    if (!['ready', 'reveal'].includes(phase)) return;
    ui.choices.replaceChildren();
    for (const [index, trace] of available.entries()) {
      const button = document.createElement('button');
      button.textContent = 'Trace ' + (index + 1) + ' · ' + trace.fuel + ' fuel · ' + trace.sealed.length + ' sealed';
      button.onclick = () => setup(trace);
      ui.choices.append(button);
    }
    ui.choices.hidden = !available.length;
    if (!available.length) ui.status.textContent = 'No player traces available yet. You can use the starter trace.';
  } catch {
    ui.status.textContent = 'Could not load player traces. The starter trace is available.';
  } finally {
    updating = false;
  }
};

ui.share.onclick = async () => {
  if (posting || phase !== 'reveal') return;
  posting = true;
  ui.share.disabled = true;
  const submission = { attempt, sourceId: source.id, points: path };
  try {
    if (!signedIn) await readTraces();
    if (!signedIn) {
      if (attempt !== submission.attempt) return;
      ui.status.textContent = 'Sign in to Reddit to leave a shared trace.';
      return;
    }
    const response = await fetch('/api/lantern', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(submission)
    });
    if (!response.ok) throw new Error('Could not save');
    if (attempt !== submission.attempt) return;
    ui.status.textContent = 'Trace saved. A later player can pick it up.';
    ui.share.hidden = true;
  } catch {
    if (attempt !== submission.attempt) return;
    ui.status.textContent = 'Share unconfirmed. Try leaving the same trace again.';
  } finally {
    posting = false;
    ui.share.disabled = false;
  }
};

setInterval(() => {
  if (phase !== 'play') return;
  meter();
  if (performance.now() >= endsAt) {
    pointer = null;
    phase = 'expired';
    show();
  } else if (!reduced.matches) redraw();
}, 100);
setup();
void readTraces().catch(() => {});
