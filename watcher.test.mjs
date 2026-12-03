import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const html = await readFile(new URL('./watcher.html', import.meta.url), 'utf8');
const script = html.match(/<script id="room-model">([\s\S]*?)<\/script>/)[1];
const room = runInNewContext(script + ';Watcher');

test('the room fits both key parts and covers the eye in a reachable area', () => {
  const { x, y } = room.alignment;
  const decision = room.evaluate(room.at(x, y));
  assert.equal(decision.solved, true);
  assert.equal(decision.cover, 1);
  for (const [dx, dy] of [[-3, 0], [3, 0], [0, -3], [0, 3]]) {
    assert.equal(room.evaluate(room.at(x + dx, y + dy)).solved, true);
  }
  assert.equal(room.evaluate(room.start).solved, false);
});

test('eye cover and key placement can fail independently', () => {
  let keyOnly;
  let coverOnly;
  let partialKey;
  for (let x = 420; x <= 480; x += 2) {
    for (let y = 360; y <= 440; y += 2) {
      const state = room.evaluate(room.at(x, y));
      if (state.matched.every(Boolean) && !state.hidden) keyOnly ??= state;
      if (state.hidden && !state.matched.every(Boolean)) coverOnly ??= state;
      if (state.matched.filter(Boolean).length === 1) partialKey ??= state;
    }
  }
  for (const state of [keyOnly, coverOnly, partialKey]) {
    assert.ok(state);
    assert.equal(state.solved, false);
  }
});
