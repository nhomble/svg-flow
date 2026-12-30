import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    generateLottie,
    fitHighlight,
    generateHighlightShapes,
    generateOpacityKeyframes,
    createHighlightLayer,
    createBackgroundLayer
} from '../lib/lottie.js';

test('generateHighlightShapes sizes the rect with padding and returns a stroke group', () => {
    const [group] = generateHighlightShapes(100, 50, '#ff0000');
    const rect = group.it.find(i => i.ty === 'rc');
    const stroke = group.it.find(i => i.ty === 'st');
    assert.deepEqual(rect.s.k, [108, 58]);
    assert.deepEqual(stroke.c.k, [1, 0, 0, 1]);
});

const opacity = (keyframes) => keyframes.map(({ t, s: [value] }) => [t, value]);

test('a highlight lit first is visible at once, then stays dark until the loop ends', () => {
    assert.deepEqual(opacity(generateOpacityKeyframes([{ start: 0, end: 10 }], 30)),
        [[0, 100], [7, 100], [10, 0], [30, 0]]);
});

test('a later highlight fades in just before it starts', () => {
    assert.deepEqual(opacity(generateOpacityKeyframes([{ start: 10, end: 20 }], 30)),
        [[0, 0], [7, 0], [10, 100], [17, 100], [20, 0], [30, 0]]);
});

test('a highlight can light up several times, with keyframes strictly in order', () => {
    const pulses = [{ start: 3, end: 6 }, { start: 9, end: 30 }, { start: 33, end: 36 }];
    const keyframes = opacity(generateOpacityKeyframes(pulses, 36));
    for (let i = 1; i < keyframes.length; i++) assert.ok(keyframes[i][0] > keyframes[i - 1][0], JSON.stringify(keyframes));
    for (const { start, end } of pulses) {
        assert.ok(keyframes.some(([t, v]) => t === start && v === 100));
        assert.ok(keyframes.some(([t, v]) => t === end && v === 0));
    }
});

test('pulses of any length and spacing give keyframes in order that reach full brightness', () => {
    for (const length of [1, 2, 3, 5]) for (const gap of [1, 2, 3, 5]) {
        const pulses = [0, 1, 2].map((i) => ({ start: 1 + i * (length + gap), end: 1 + i * (length + gap) + length }));
        const keyframes = opacity(generateOpacityKeyframes(pulses, 40));
        for (let i = 1; i < keyframes.length; i++) assert.ok(keyframes[i][0] > keyframes[i - 1][0], JSON.stringify(keyframes));
        for (const { start, end } of pulses) {
            assert.deepEqual(keyframes.find(([t]) => t === start), [start, 100]);
            assert.deepEqual(keyframes.find(([t]) => t === end), [end, 0]);
        }
    }
});

test('a highlight lit across the loop point does not blink there', () => {
    assert.deepEqual(opacity(generateOpacityKeyframes([{ start: 0, end: 30 }], 30)), [[0, 100], [30, 100]]);
});

test('createHighlightLayer is named after its element and spans the animation', () => {
    const element = { id: 'node-a', cx: 5, cy: 5, width: 10, height: 10 };
    const layer = createHighlightLayer(element, [{ start: 0, end: 15 }], '#00ff00', 30, 2);
    assert.deepEqual([layer.nm, layer.ind, layer.op], ['node-a', 2, 30]);
});

test('createBackgroundLayer references the svg background asset', () => {
    const layer = createBackgroundLayer(30);
    assert.equal(layer.refId, 'svg_bg');
    assert.equal(layer.op, 30);
});

const CONFIG = {
    fps: 30,
    width: 400.4,
    height: 200,
    background: 'data:image/png;base64,AAAA',
    paths: [{ id: 1, color: '#ff0000', holds: {}, repeat: 1, elements: ['a', 'b'] }],
    totalMs: 1000,
    elements: {
        a: { id: 'a', label: 'Start', cx: 100, cy: 100, width: 50, height: 40 },
        b: { id: 'b', cx: 300, cy: 100, width: 50, height: 40 }
    }
};

test('generateLottie builds one highlight per element above the background', () => {
    const lottie = generateLottie(CONFIG);
    assert.deepEqual(lottie.layers.map((l) => l.nm), ['Start', 'b', 'SVG Background']);
    assert.deepEqual([lottie.w, lottie.h, lottie.fr, lottie.op], [400, 200, 30, 30]);
    assert.equal(lottie.assets[0].p, CONFIG.background);
});

test('generateLottie skips elements that are not in the diagram', () => {
    const paths = [{ id: 1, color: '#ff0000', holds: {}, repeat: 1, elements: ['a', 'gone'] }];
    assert.deepEqual(generateLottie({ ...CONFIG, paths }).layers.map((l) => l.nm), ['Start', 'SVG Background']);
});

test('fitHighlight leaves room for the outline at the edge, and nothing else changes', () => {
    const canvas = { width: 400, height: 200 };
    assert.deepEqual(fitHighlight(CONFIG.elements.a, canvas), CONFIG.elements.a);

    const { cx, width, cy, height } = fitHighlight({ id: 'c', cx: 50, cy: 100, width: 100, height: 40 }, canvas);
    assert.equal(cx - width / 2, 5.5);
    assert.equal(cx + width / 2, 100);
    assert.deepEqual([cy, height], [100, 40]);
});

test('generateLottie runs repeated paths several times without adding layers', () => {
    const paths = [
        { id: 1, color: '#ff0000', holds: { b: 2 }, repeat: 1, elements: ['a', 'b'] },
        { id: 2, color: '#0000ff', holds: {}, repeat: 5, elements: ['x', 'y', 'z'] }
    ];
    const elements = { ...CONFIG.elements };
    for (const id of ['x', 'y', 'z']) elements[id] = { ...elements.a, id, label: id };
    const lottie = generateLottie({ ...CONFIG, paths, elements, totalMs: 3000 });
    assert.equal(lottie.op, 90);
    assert.equal(lottie.layers.length, 6);
    const darkens = (name) => lottie.layers.find((l) => l.nm === name).ks.o.k
        .filter((k, i, all) => k.s[0] === 0 && all[i - 1]?.s[0] === 100).map((k) => k.t);
    assert.deepEqual(darkens('Start'), [30]);
    assert.deepEqual(darkens('x'), [6, 24, 42, 60, 78]);
});
