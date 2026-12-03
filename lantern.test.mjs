import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createLantern } from './lantern-service.mjs';
import { EXIT, inspectLanternPath, SEED, START } from './lantern-rules.mjs';

const calm = [START, EXIT];
const seal = [START, { x: 185, y: 180 }, { x: 247, y: 180 }, { x: 425, y: 98 }, { x: 610, y: 180 }, EXIT];
const id = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');

test('a detour spends fuel and passes a seal, while the lens selects the shadow', () => {
  const safe = inspectLanternPath(calm, SEED);
  const outside = inspectLanternPath(seal, SEED);
  assert.ok(outside.fuel < safe.fuel);
  assert.ok(outside.sealed.includes(0));
  assert.equal(outside.rune, 0);
  const future = inspectLanternPath([START, { x: 247, y: 138 }, EXIT], outside);
  assert.equal(future.touches, 0);
  assert.ok(future.sealed.includes(0));
  assert.equal(inspectLanternPath([{ x: 500, y: 210 }, EXIT], SEED), null);
});

test('sharing is opt-in, repeat-safe, account-associated and scoped to a post', async () => {
  const map = new Map();
  const sorted = new Map();
  const redis = {
    get: async key => map.get(key),
    mGet: async keys => keys.map(key => map.get(key)),
    set: async (key, value) => {
      if (map.has(key)) return undefined;
      map.set(key, value);
      return 'OK';
    },
    zAdd: async (key, { member, score }) => {
      if (!sorted.has(key)) sorted.set(key, new Map());
      sorted.get(key).set(member, score);
    },
    zRange: async key => [...(sorted.get(key) || [])].map(([member, score]) => ({ member, score }))
  };
  const relay = (userId, postId = 'one') => createLantern({ redis, postId, userId });
  assert.deepEqual((await relay('b').state()).traces, []);
  const body = { attempt: id(1), sourceId: 'seed', points: seal };
  assert.equal((await relay().submit(body)).status, 401);
  const outcomes = await Promise.all([relay('a').submit(body), relay('a').submit(body)]);
  assert.deepEqual(outcomes.map(result => result.status), [200, 200]);
  assert.equal((await relay('a').state()).traces.length, 0);
  const [incoming] = (await relay('b').state()).traces;
  assert.ok(incoming.sealed.includes(0));
  assert.equal(incoming.fuel, inspectLanternPath(seal, SEED).fuel);
  assert.equal(Object.hasOwn(incoming, 'owner'), false);
  assert.equal((await relay('b').submit({ ...body, attempt: id(2), sourceId: incoming.id })).status, 200);
  assert.equal((await relay('b', 'two').state()).traces.length, 0);
  assert.equal((await relay('b', 'two').submit({ ...body, attempt: id(3), sourceId: incoming.id })).status, 409);
});
