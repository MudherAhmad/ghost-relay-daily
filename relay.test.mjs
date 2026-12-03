import assert from "node:assert/strict";
import { test } from "node:test";
import { createRelay } from "./relay.mjs";
import { courseFor, earnsLink, echoesPattern, exitsOf, inheritedStart, inspectPath, laneLeft, riftsFor, sparksFor, touchRifts } from "./geometry.mjs";

const date = "2026-11-28";
const id = number => "00000000-0000-4000-8000-" + String(number).padStart(12, "0");

function redisForTest() {
  const values = new Map();
  return {
    mGet: async keys => keys.map(key => values.get(key)),
    async set(key, value, { nx } = {}) {
      if (nx && values.has(key)) return undefined;
      values.set(key, value);
      return "OK";
    }
  };
}

function entry(lane, number, previous, gate = 0) {
  return {
    lane,
    attempt: id(number),
    points: [inheritedStart(lane, previous), ...sparksFor(date, previous).map(([x, y]) => ({ x: laneLeft(lane) + x, y })), exitsOf(lane)[gate]]
  };
}

test("competing accounts get one winner and lost save responses can be retried", async () => {
  const redis = redisForTest();
  const relay = (userId, postId = "t3_daily") => createRelay({ redis, postId, date, userId });
  const routeA = { ...entry(0, 1), signal: "echo" };
  const routeB = { ...entry(0, 2), signal: "surge" };
  const [a, b] = await Promise.all([relay("a").submit(routeA), relay("b").submit(routeB)]);
  assert.deepEqual([a.status, b.status].sort(), [201, 409]);
  const [winner, loser, winningEntry] = a.status === 201 ? ["a", "b", routeA] : ["b", "a", routeB];
  const retry = await relay(winner).submit({ ...winningEntry, signal: "steady" });
  assert.equal(retry.status, 200);
  assert.equal(retry.state.routes[0].signal, winningEntry.signal);
  const refreshed = await relay(loser).state();
  assert.equal(refreshed.joined, false);
  assert.deepEqual(refreshed.routes, [{ ...inspectPath(winningEntry.points, 0, date), signal: winningEntry.signal }]);
  assert.equal((await relay(winner).submit(entry(1, 3))).status, 409);
  assert.equal((await relay(loser).submit(entry(1, 4))).status, 422);
  const second = entry(1, 4, winningEntry, 1);
  assert.equal((await relay(loser).submit(second)).status, 201);
  assert.equal((await relay("c").submit({ ...entry(2, 5, second), signal: "echo" })).status, 422);
  assert.equal((await relay("c").submit(entry(2, 5, second))).status, 201);
  assert.equal((await relay("d").submit(entry(2, 6))).status, 409);
  const publicState = await relay(undefined).state();
  assert.equal(publicState.routes.length, 3);
  assert.equal(publicState.signedIn, false);
  assert.equal(publicState.routes.reduce((sum, route) => sum + route.score, 0), 18);
  assert.equal(earnsLink(publicState.routes[2], publicState.routes[1]), true);
  assert.notDeepEqual(sparksFor(date, second), sparksFor(date));
  assert.equal(earnsLink({ score: 4 }, second), false);
  assert.equal(echoesPattern([0, 1, 2], publicState.routes[0]), true);
  assert.equal(echoesPattern([1, 0, 2], publicState.routes[0]), false);
  assert.equal(echoesPattern([0, 1, 2], { order: [0, 1] }), false);
  assert.equal(Object.hasOwn(publicState.routes[0], "userId"), false);
  assert.deepEqual((await relay(winner, "t3_other").state()).routes, []);
});

test("the coast has seven distinct reachable daily courses", () => {
  const days = Array.from({ length: 7 }, (_, index) => "2026-12-0" + (index + 3));
  assert.equal(new Set(days.map(day => courseFor(day).name)).size, 7);
  for (const day of days) {
    const points = [inheritedStart(0), ...sparksFor(day).map(([x, y]) => ({ x: laneLeft(0) + x, y })), exitsOf(0)[0]];
    assert.equal(inspectPath(points, 0, day).score, 6);
  }
  assert.equal(courseFor("2026-11-28").name, "Crescent");
});

test("guest and invalid routes cannot modify a post", async () => {
  const redis = redisForTest();
  const relay = (userId) => createRelay({ redis, postId: "t3_daily", date, userId });
  assert.equal((await relay().submit(entry(0, 1))).status, 401);
  assert.equal((await relay("a").submit(entry(1, 2))).status, 409);
  assert.equal((await relay("a").submit({ ...entry(0, 2), signal: "arbitrary text" })).status, 422);
  assert.equal((await relay("a").submit({ ...entry(0, 3), points: [] })).status, 422);
  assert.equal((await relay("a").submit({ ...entry(0, 3), points: [inheritedStart(1), { x: 150, y: 120 }] })).status, 422);
  assert.deepEqual((await relay().state()).routes, []);
  assert.equal(inspectPath(entry(2, 4).points, 2, date).score, 6);
  assert.notDeepEqual(sparksFor(date), sparksFor("2026-11-29"));
  assert.notEqual(courseFor(date).name, courseFor("2026-11-29").name);
  assert.deepEqual([0, 1, 2].map(lane => riftsFor(lane).length), [1, 2, 3]);
  const hits = new Set();
  const rifts = riftsFor(2);
  touchRifts(hits, rifts, { x: rifts[0].x - 30, y: rifts[0].y }, { x: rifts[0].x + 30, y: rifts[0].y });
  assert.deepEqual([...hits], [0]);
  const clean = inspectPath([inheritedStart(0), { x: 64, y: 75 }, { x: 350, y: 75 }, exitsOf(0)[0]], 0, date);
  assert.equal(clean.riftHits, 0);
  const rift = riftsFor(0, sparksFor(date))[0];
  const hit = inspectPath([inheritedStart(0), { x: rift.x, y: rift.y }, exitsOf(0)[0]], 0, date);
  assert.equal(hit.riftHits, 1);
});
