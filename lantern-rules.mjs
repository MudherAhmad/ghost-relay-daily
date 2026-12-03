export const WIDTH = 760;
export const HEIGHT = 420;
export const START = { x: 76, y: 210 };
export const EXIT = { x: 700, y: 210 };
export const SECONDS = 42;
export const RIFTS = [
  { x: 247, y: 138, radius: 29 },
  { x: 396, y: 272, radius: 31 },
  { x: 535, y: 133, radius: 29 }
];
export const RUNES = [{ x: 425, y: 98 }, { x: 495, y: 320 }];
export const SEED = {
  id: 'seed', fuel: 3, sealed: [],
  points: [{x: 56, y: 210}, {x: 148, y: 260}, {x: 210, y: 194},
    {x: 310, y: 245}, {x: 407, y: 158}, {x: 545, y: 253}, EXIT]
};

export function clearance(target, from, to) {
  const x = to.x - from.x;
  const y = to.y - from.y;
  const span = x * x + y * y;
  const t = span ? Math.max(0, Math.min(1, ((target.x - from.x) * x + (target.y - from.y) * y) / span)) : 0;
  return Math.hypot(target.x - from.x - t * x, target.y - from.y - t * y);
}

export function startRun(source) {
  return {
    fuel: source.fuel, inherited: new Set(source.sealed), sealed: new Set(),
    touched: new Set(), rune: null, length: 0, nextDrain: 520
  };
}

export function traceSegment(run, from, to) {
  run.length += Math.hypot(to.x - from.x, to.y - from.y);
  while (run.length >= run.nextDrain) {
    run.fuel = Math.max(0, run.fuel - 1);
    run.nextDrain += 280;
  }
  RIFTS.forEach((rift, index) => {
    if (run.inherited.has(index) || run.sealed.has(index) || run.touched.has(index)) return;
    const distance = clearance(rift, from, to);
    if (distance <= rift.radius) run.touched.add(index);
    else if (distance <= rift.radius + 19 && run.fuel) {
      run.fuel--;
      run.sealed.add(index);
    }
  });
  if (run.rune === null) {
    const rune = RUNES.findIndex(point => clearance(point, from, to) <= 24);
    if (rune >= 0) run.rune = rune;
  }
}

export function inspectLanternPath(points, source) {
  if (!Array.isArray(points) || points.length < 2 || points.length > 1600) return null;
  if (!points.every(p => p && Number.isInteger(p.x) && Number.isInteger(p.y) && p.x >= 38 &&
      p.x <= 722 && p.y >= 52 && p.y <= 368)) return null;
  const exact = (a, b) => a.x === b.x && a.y === b.y;
  if (!exact(points[0], START) || !exact(points.at(-1), EXIT)) return null;
  const run = startRun(source);
  for (let i = 1; i < points.length; i++) traceSegment(run, points[i - 1], points[i]);
  return {
    points: points.map(({ x, y }) => ({ x, y })),
    fuel: run.fuel,
    sealed: [...new Set([...run.inherited, ...run.sealed])].sort(),
    rune: run.rune,
    touches: run.touched.size
  };
}
