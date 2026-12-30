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

test('generateOpacityKeyframes starts visible immediately at frame 0', () => {
    const kfs = generateOpacityKeyframes(0, 10, 30);
    assert.equal(kfs[0].t, 0);
    assert.deepEqual(kfs[0].s, [100]);
});

test('generateOpacityKeyframes fades in for later steps', () => {
    const kfs = generateOpacityKeyframes(10, 20, 30);
    assert.deepEqual(kfs[0].s, [0]);
    const fadeIn = kfs.find(k => k.t === 10);
    assert.deepEqual(fadeIn.s, [100]);
});

test('generateOpacityKeyframes holds at 0 after fade out when before totalFrames', () => {
    const kfs = generateOpacityKeyframes(0, 10, 30);
    const last = kfs[kfs.length - 1];
    assert.equal(last.t, 30);
    assert.deepEqual(last.s, [0]);
});

test('createHighlightLayer names the layer with 1-indexed step', () => {
    const element = { id: 'node-a', cx: 5, cy: 5, width: 10, height: 10 };
    const layer = createHighlightLayer(element, 0, '#00ff00', 15, 30, 2);
    assert.equal(layer.nm, 'node-a (step 1)');
    assert.equal(layer.ind, 2);
    assert.equal(layer.op, 30);
});

test('createBackgroundLayer references the svg background asset', () => {
    const layer = createBackgroundLayer(30);
    assert.equal(layer.refId, 'svg_bg');
    assert.equal(layer.op, 30);
});

test('createHighlightLayer keeps opacity keyframes non-negative and non-decreasing with a tiny framesPerStep', () => {
    const element = { id: 'node-a', cx: 5, cy: 5, width: 10, height: 10 };
    const framesPerStep = 3;
    const step = 1;
    const totalFrames = framesPerStep * 3;
    const layer = createHighlightLayer(element, step, '#00ff00', framesPerStep, totalFrames, 2);
    const kfs = layer.ks.o.k;

    for (const kf of kfs) {
        assert.ok(kf.t >= 0, `keyframe t should be non-negative, got ${kf.t}`);
    }
    for (let i = 1; i < kfs.length; i++) {
        assert.ok(kfs[i].t >= kfs[i - 1].t, `keyframes should be non-decreasing: ${kfs[i - 1].t} -> ${kfs[i].t}`);
    }
});

const CONFIG = {
    stepMs: 500,
    fps: 30,
    width: 400.4,
    height: 200,
    background: 'data:image/png;base64,AAAA',
    paths: [{ id: 1, color: '#ff0000', elements: ['a', 'b'] }],
    elements: {
        a: { id: 'a', label: 'Start', cx: 100, cy: 100, width: 50, height: 40 },
        b: { id: 'b', cx: 300, cy: 100, width: 50, height: 40 }
    }
};

test('generateLottie builds one highlight per step above the background', () => {
    const lottie = generateLottie(CONFIG);
    assert.deepEqual(lottie.layers.map((l) => l.nm), ['Start (step 1)', 'b (step 2)', 'SVG Background']);
    assert.deepEqual([lottie.w, lottie.h, lottie.fr, lottie.op], [400, 200, 30, 30]);
    assert.equal(lottie.assets[0].p, CONFIG.background);
});

test('generateLottie skips elements that are not in the diagram', () => {
    const paths = [{ id: 1, color: '#ff0000', elements: ['a', 'gone'] }];
    assert.deepEqual(generateLottie({ ...CONFIG, paths }).layers.map((l) => l.nm), ['Start (step 1)', 'SVG Background']);
});

test('fitHighlight leaves room for the outline at the edge, and nothing else changes', () => {
    const canvas = { width: 400, height: 200 };
    assert.deepEqual(fitHighlight(CONFIG.elements.a, canvas), CONFIG.elements.a);

    const { cx, width, cy, height } = fitHighlight({ id: 'c', cx: 50, cy: 100, width: 100, height: 40 }, canvas);
    assert.equal(cx - width / 2, 5.5);
    assert.equal(cx + width / 2, 100);
    assert.deepEqual([cy, height], [100, 40]);
});
