import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildTimeline } from '../lib/timeline.js';
import { blendColors } from '../lib/colors.js';

const RED = '#ff0000';
const BLUE = '#0000ff';
const ids = (timeline) => timeline.map((step) => step.map(({ id }) => id));

test('a single path lights up its elements in order', () => {
    assert.deepEqual(buildTimeline([{ color: RED, elements: ['a', 'b'] }]), [
        [{ id: 'a', color: RED }],
        [{ id: 'b', color: RED }]
    ]);
});

test('a shorter path starts over until the longest one ends', () => {
    const timeline = buildTimeline([
        { color: RED, elements: ['a', 'b'] },
        { color: BLUE, elements: ['x', 'y', 'z'] }
    ]);
    assert.deepEqual(ids(timeline), [['a', 'x'], ['b', 'y'], ['a', 'z']]);
});

test('a single-element path stays lit on every step', () => {
    const timeline = buildTimeline([
        { color: RED, elements: ['a'] },
        { color: BLUE, elements: ['x', 'y'] }
    ]);
    assert.deepEqual(ids(timeline), [['a', 'x'], ['a', 'y']]);
});

test('paths meeting on an element blend their colors into one highlight', () => {
    const timeline = buildTimeline([
        { color: RED, elements: ['a', 'b'] },
        { color: BLUE, elements: ['c', 'b'] }
    ]);
    assert.deepEqual(timeline[1], [{ id: 'b', color: blendColors([RED, BLUE]) }]);
});

test('empty paths are ignored', () => {
    assert.deepEqual(buildTimeline([]), []);
    assert.deepEqual(buildTimeline([{ color: RED, elements: [] }]), []);
});
