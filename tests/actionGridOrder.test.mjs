import assert from 'node:assert/strict';
import { test } from 'node:test';

import { actionDropIndex, moveActionSlot } from '../src/components/actionGridOrder.ts';

test('finds the drop index across columns and clamps to the last action in an incomplete row', () => {
  assert.equal(actionDropIndex(0, 5, 2, 150, 66, 100, 0), 1);
  assert.equal(actionDropIndex(0, 5, 2, 150, 66, 100, 66), 3);
  assert.equal(actionDropIndex(1, 5, 2, 150, 66, 0, 220), 4);
  assert.equal(actionDropIndex(2, 5, 1, 300, 66, 200, -66), 1);
});

test('moves a visible action to its drop index while preserving hidden entries', () => {
  const actions = [
    { id: 'a', hidden: false }, { id: 'hidden', hidden: true },
    { id: 'b', hidden: false }, { id: 'c', hidden: false }
  ];
  assert.deepEqual(moveActionSlot(actions, 0, 2).map(({ id }) => id), ['b', 'hidden', 'c', 'a']);
  assert.equal(moveActionSlot(actions, -1, 0), actions);
  assert.equal(moveActionSlot(actions, 0, 3), actions);
});

test('moves gaps, preserves them when sorting buttons, and leaves an old slot empty when filling a gap', () => {
  const a = { id: 'a', hidden: false };
  const b = { id: 'b', hidden: false };
  const c = { id: 'c', hidden: false };
  assert.deepEqual(moveActionSlot([a, b, null, c], 2, 0), [null, a, b, c]);
  assert.deepEqual(moveActionSlot([a, null, b, c], 0, 3), [b, null, c, a]);
  assert.deepEqual(moveActionSlot([a, null, b], 2, 1), [a, b, null]);
});
