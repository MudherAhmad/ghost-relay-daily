export const LEFT = 54;
export const LANE = 324;
export const MIDDLE = 201;
export const STATIONS = 3;
export const secondsFor = lane => 50 - [0, 3, 5][lane];
export const MAX_POINTS = 4000;
export const laneLeft = index => LEFT + index * LANE;
export const startOf = index => ({ x: laneLeft(index), y: MIDDLE });
export const exitsOf = lane => [106, 296].map(y => ({ x: laneLeft(lane + 1), y }));
export const inheritedStart = (lane, previous) => previous?.points.at(-1) ?? startOf(lane);
export const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

const COURSES = [
  { name: "Switchback", heights: [92, 268, 92, 268, 92, 268] },
  { name: "Crescent", heights: [246, 176, 104, 104, 176, 246] },
  { name: "Afterglow", heights: [170, 105, 174, 246, 287, 195] }
];
const COAST_FIRST_EDITION = "2026-12-03";
const COAST_COURSES = [
  { name: "Glasswater", heights: [187, 131, 118, 130, 176, 229] },
  { name: "Crosswind Shoal", heights: [260, 137, 253, 119, 239, 110] },
  { name: "Moonwake", heights: [117, 153, 244, 256, 169, 102] },
  { name: "Cinder Coast", heights: [248, 273, 212, 133, 105, 166] },
  { name: "Quiet Strait", heights: [182, 232, 249, 218, 179, 125] },
  { name: "North Reach", heights: [103, 205, 279, 261, 174, 101] },
  { name: "Last Light", heights: [280, 200, 105, 117, 207, 284] }
];

export function courseFor(date) {
  const courses = date >= COAST_FIRST_EDITION ? COAST_COURSES : COURSES;
  const day = Math.floor(Date.parse(date + "T00:00:00Z") / 86400000);
  return courses[(day % courses.length + courses.length) % courses.length];
}

export const isSurge = previous => previous?.points.at(-1)?.y === 296;
export const earnsLink = (route, previous) => isSurge(previous) && route.score >= 5;

export function sparksFor(date, previous) {
  let seed = Number(date.replaceAll('-', ''));
  const { heights } = courseFor(date);
  return [60, 105, 150, 192, 234, 273].map((x, index) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const offset = ((seed >>> 16) % 33) - 16;
    const height = isSurge(previous) ? (index % 2 ? 104 : 290) : heights[index];
    return [x, height + offset];
  });
}

export const patternFrom = previous => previous?.order?.length >= 3 ? previous.order.slice(0, 3) : [];

export function echoesPattern(order, previous) {
  const pattern = patternFrom(previous);
  const heard = [...order].filter(spark => pattern.includes(spark));
  return pattern.length === 3 && pattern.every((spark, index) => heard[index] === spark);
}

export function collectSparks(collected, sparks, lane, from, to) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const span = dx * dx + dy * dy;
  if (span === 0) return;
  const hits = [];
  sparks.forEach(([x, y], index) => {
    x += laneLeft(lane);
    const projection = ((x - from.x) * dx + (y - from.y) * dy) / span;
    const weight = Math.max(0, Math.min(1, projection));
    if (Math.hypot(x - from.x - weight * dx, y - from.y - weight * dy) <= 17) {
      hits.push({ index, weight });
    }
  });
  hits.sort((a, b) => a.weight - b.weight);
  hits.forEach(({ index }) => collected.add(index));
}

export function riftsFor(lane, sparks = []) {
  return [
    { x: laneLeft(lane) + 82, y: 202, radius: 22 },
    { x: laneLeft(lane) + 175, y: 207, radius: 25 },
    { x: laneLeft(lane) + 253, y: 182, radius: 25 }
  ].slice(0, lane + 1).map(rift => {
    const clear = [0, -32, 32, -64, 64, -96, 96].find(offset => sparks.every(([x, y]) =>
      Math.hypot(rift.x - laneLeft(lane) - x, rift.y + offset - y) >= rift.radius + 16));
    return { ...rift, y: rift.y + (clear ?? 0) };
  });
}

export function touchRifts(touched, rifts, from, to) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const span = dx * dx + dy * dy;
  if (!span) return;
  rifts.forEach(({ x, y, radius }, index) => {
    const projection = ((x - from.x) * dx + (y - from.y) * dy) / span;
    const weight = Math.max(0, Math.min(1, projection));
    if (Math.hypot(x - from.x - weight * dx, y - from.y - weight * dy) <= radius) touched.add(index);
  });
}

export function inspectPath(points, lane, date, previous) {
  if (!Array.isArray(points) || points.length < 2 || points.length > MAX_POINTS) return null;
  const left = laneLeft(lane);
  if (!points.every(p => p && Number.isInteger(p.x) && Number.isInteger(p.y) &&
      p.x >= left && p.x <= left + LANE && p.y >= 58 && p.y <= 347)) return null;
  const start = inheritedStart(lane, previous);
  if (points[0].x !== start.x || points[0].y !== start.y) return null;
  if (!exitsOf(lane).some(exit => distance(exit, points.at(-1)) === 0)) return null;
  const collected = new Set();
  const sparks = sparksFor(date, previous);
  for (let i = 1; i < points.length; i++) collectSparks(collected, sparks, lane, points[i - 1], points[i]);
  const touched = new Set();
  const rifts = riftsFor(lane, sparks);
  for (let i = 1; i < points.length; i++) touchRifts(touched, rifts, points[i - 1], points[i]);
  return { points: points.map(({ x, y }) => ({ x, y })), score: collected.size, order: [...collected], riftHits: touched.size };
}
