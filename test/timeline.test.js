import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildTimeline, litMs, timelineAt } from '../lib/timeline.js';
import { blendColors } from '../lib/colors.js';

const RED = '#ff0000';
const BLUE = '#0000ff';
const path = (color) => (elements, { holds = {}, repeat = 1 } = {}) => ({ color, elements: [...elements], holds, repeat });
const red = path(RED);
const blue = path(BLUE);
const of = (timeline, ids) => timeline.highlights
    .filter(({ id }) => ids.includes(id)).map(({ id, startMs, endMs }) => [id, startMs, endMs]);

test('elements share the total time equally, in order', () => {
    assert.deepEqual(buildTimeline([red('ab')], 1000), {
        durationMs: 1000,
        highlights: [
            { id: 'a', color: RED, startMs: 0, endMs: 500 },
            { id: 'b', color: RED, startMs: 500, endMs: 1000 }
        ]
    });
});

test('a held element gets more shares of the time', () => {
    const held = red('abc', { holds: { b: 4 } });
    assert.deepEqual(of(buildTimeline([held], 3000), 'abc'), [['a', 0, 500], ['b', 500, 2500], ['c', 2500, 3000]]);
    assert.deepEqual(['a', 'b'].map((id) => litMs(held, id, 3000)), [500, 2000]);
});

test('a repeated path runs several times, and all paths end together', () => {
    const timeline = buildTimeline([red('ab'), blue('xyz', { repeat: 2 })], 3000);
    assert.deepEqual(of(timeline, 'ab'), [['a', 0, 1500], ['b', 1500, 3000]]);
    assert.deepEqual(of(timeline, 'xyz').map(([id]) => id).join(''), 'xyzxyz');
    assert.deepEqual(of(timeline, 'x'), [['x', 0, 500], ['x', 1500, 2000]]);
});

test('a single-element path stays lit throughout', () => {
    assert.deepEqual(of(buildTimeline([red('a', { repeat: 3 }), blue('xy')], 1000), 'a'), [['a', 0, 1000]]);
});

test('colors blend only while paths are on the same element', () => {
    const timeline = buildTimeline([red('ab'), blue('acde')], 800);
    assert.deepEqual(timeline.highlights.filter(({ id }) => id === 'a'), [
        { id: 'a', color: blendColors([RED, BLUE]), startMs: 0, endMs: 200 },
        { id: 'a', color: RED, startMs: 200, endMs: 400 }
    ]);
});

test('any mix of timing fills the whole animation without gaps or skipped elements', () => {
    for (let i = 0; i < 300; i++) {
        const totalMs = 500 + (i * 211) % 9000;
        const paths = [
            red('ab', { holds: { a: 1 + i % 7 }, repeat: 1 + i % 5 }),
            blue('xyz', { holds: { y: 1 + i % 11, z: 1 + i % 3 }, repeat: 1 + i % 13 })
        ];
        const timeline = buildTimeline(paths, totalMs);
        for (const { elements, repeat } of paths) {
            const lit = of(timeline, elements);
            assert.equal(lit.length, elements.length * repeat);
            assert.deepEqual([lit[0][1], lit.at(-1)[2]], [0, totalMs]);
            lit.forEach(([id, start], n) => {
                assert.equal(id, elements[n % elements.length]);
                if (n > 0) assert.equal(start, lit[n - 1][2]);
            });
        }
    }
});

test('empty paths are ignored', () => {
    const nothing = { durationMs: 0, highlights: [] };
    assert.deepEqual(buildTimeline([], 1000), nothing);
    assert.deepEqual(buildTimeline([red('')], 1000), nothing);
});

test('timelineAt finds what is lit and the next change, in any loop', () => {
    const timeline = buildTimeline([red('ab', { repeat: 3 }), blue('xyz', { repeat: 5 })], 3000);
    const at = (ms) => {
        const { highlights, nextChangeMs } = timelineAt(timeline, ms);
        return [highlights.map(({ id }) => id).sort().join(), nextChangeMs];
    };
    assert.deepEqual(at(0), ['a,x', 200]);
    assert.deepEqual(at(450), ['a,z', 500]);
    assert.deepEqual(at(500), ['b,z', 600]);
    assert.deepEqual(at(2950), ['b,z', 3000]);
    assert.deepEqual(at(3000), ['a,x', 3200]);
    assert.deepEqual(at(9450), ['a,z', 9500]);
});
