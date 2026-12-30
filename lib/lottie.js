/**
 * Builds the Lottie animation as plain data. Nothing here touches the page.
 * @module lib/lottie
 */

import { hexToLottieColor } from './colors.js';
import { buildTimeline } from './timeline.js';

/**
 * Element position and dimensions in viewBox coordinates
 * @typedef {Object} ElementBounds
 * @property {string} id - Element identifier
 * @property {string} [label] - Display name, used to name the layer
 * @property {number} cx - Center X coordinate
 * @property {number} cy - Center Y coordinate
 * @property {number} width - Element width
 * @property {number} height - Element height
 */

/**
 * Animation path configuration
 * @typedef {Object} AnimationPath
 * @property {number} id - Path identifier
 * @property {string} color - Hex color for this path
 * @property {string[]} elements - Array of element IDs in animation order
 * @property {Object.<string, number>} holds - Element ID to its share of the time, if not 1
 * @property {number} repeat - How many times the path runs per loop
 */

/**
 * Configuration for Lottie generation
 * @typedef {Object} LottieConfig
 * @property {number} fps - Frames per second (default: 30)
 * @property {number} width - Canvas width in pixels
 * @property {number} height - Canvas height in pixels
 * @property {string} background - Data URI of the diagram's picture, width x height
 * @property {AnimationPath[]} paths - Animation paths to render
 * @property {number} totalMs - Length of the animation
 * @property {Object.<string, ElementBounds>} elements - Map of element ID to bounds
 */

/**
 * Lottie animation JSON structure
 * @typedef {Object} LottieAnimation
 * @property {string} v - Lottie version
 * @property {number} fr - Frame rate
 * @property {number} ip - In point (start frame)
 * @property {number} op - Out point (end frame)
 * @property {number} w - Width
 * @property {number} h - Height
 * @property {string} nm - Name
 * @property {number} ddd - 3D flag
 * @property {Array} assets - Asset definitions
 * @property {Array} layers - Layer definitions
 */

const HIGHLIGHT_PADDING = 8;
const HIGHLIGHT_STROKE = 3;

/**
 * Shrink an element's bounds where needed so its highlight stays on the canvas.
 * Highlights are drawn outside the element, so one at the edge would be cut off.
 * @param {ElementBounds} element - Element position and dimensions
 * @param {{width: number, height: number}} canvas - Canvas size
 * @returns {ElementBounds} Bounds to highlight
 */
export function fitHighlight(element, canvas) {
    const inset = (HIGHLIGHT_PADDING + HIGHLIGHT_STROKE) / 2;
    const fit = (center, size, canvasSize) => {
        const start = Math.max(center - size / 2, inset);
        const end = Math.min(center + size / 2, canvasSize - inset);
        // Too close to the edge, or off the canvas, to leave any room
        return end < start ? [center, size] : [(start + end) / 2, end - start];
    };
    const [cx, width] = fit(element.cx, element.width, canvas.width);
    const [cy, height] = fit(element.cy, element.height, canvas.height);
    return { ...element, cx, cy, width, height };
}

/**
 * Generate Lottie shape layers for a highlight effect
 * Creates a rounded rectangle stroke around an element
 * @param {number} w - Element width
 * @param {number} h - Element height
 * @param {string} colorHex - Highlight color in hex format
 * @returns {Array} Lottie shape group array
 */
export function generateHighlightShapes(w, h, colorHex) {
    const color = hexToLottieColor(colorHex);
    const radius = Math.min(w, h) / 4;

    return [{
        ty: "gr",
        it: [
            {
                ty: "rc",
                d: 1,
                s: { a: 0, k: [w + HIGHLIGHT_PADDING, h + HIGHLIGHT_PADDING] },
                p: { a: 0, k: [0, 0] },
                r: { a: 0, k: radius }
            },
            {
                ty: "st",
                c: { a: 0, k: color },
                o: { a: 0, k: 100 },
                w: { a: 0, k: HIGHLIGHT_STROKE },
                lc: 2,
                lj: 2
            },
            {
                ty: "tr",
                p: { a: 0, k: [0, 0] },
                a: { a: 0, k: [0, 0] },
                s: { a: 0, k: [100, 100] },
                r: { a: 0, k: 0 },
                o: { a: 0, k: 100 }
            }
        ],
        nm: "Highlight"
    }];
}

const FADE_FRAMES = 3;

/**
 * Generate opacity keyframes for a highlight that is lit one or more times.
 * It fades in just before each start and out just before each end.
 * @param {{start: number, end: number}[]} pulses - In frames, in order
 * @param {number} totalFrames - Total animation duration in frames
 * @returns {Array} Lottie opacity keyframe array
 */
export function generateOpacityKeyframes(pulses, totalFrames) {
    const ease = { i: { x: [0.4], y: [1] }, o: { x: [0.6], y: [0] } };
    const keyframes = [];
    const add = (t, opacity) => {
        if (keyframes.at(-1)?.t !== t) keyframes.push({ t, s: [opacity], ...ease });
    };
    // Lit at the end of one loop and the start of the next: do not blink in between
    const wraps = pulses[0].start === 0 && pulses.at(-1).end === totalFrames;

    for (const { start, end } of pulses) {
        const fade = Math.min(FADE_FRAMES, Math.floor((end - start) / 2));
        const darkFor = start - (keyframes.at(-1)?.t ?? 0);
        if (start > 0 && darkFor === 0 && keyframes.length > 0) {
            keyframes.pop(); // rounded to the very frame it went dark: stay lit
        } else if (start > 0) {
            if (keyframes.length === 0) add(0, 0);
            add(start - Math.min(Math.max(fade, 1), darkFor), 0);
        }
        add(start, 100);
        if (wraps && end === totalFrames) {
            add(end, 100);
        } else {
            if (fade > 0) add(end - fade, 100);
            add(end, 0);
        }
    }
    add(totalFrames, 0);
    return keyframes;
}

/**
 * Create a Lottie layer that highlights an element whenever it is lit in one color
 * @param {ElementBounds} element - Element position and dimensions
 * @param {{start: number, end: number}[]} pulses - When it is lit, in frames
 * @param {string} color - Highlight color in hex format
 * @param {number} totalFrames - Total animation duration in frames
 * @param {number} layerIndex - Layer index for z-ordering
 * @returns {Object} Lottie layer object
 */
export function createHighlightLayer(element, pulses, color, totalFrames, layerIndex) {
    return {
        ddd: 0,
        ind: layerIndex,
        ty: 4,
        nm: element.label ?? element.id,
        sr: 1,
        ks: {
            o: { a: 1, k: generateOpacityKeyframes(pulses, totalFrames) },
            r: { a: 0, k: 0 },
            p: { a: 0, k: [element.cx, element.cy, 0] },
            a: { a: 0, k: [0, 0, 0] },
            s: { a: 0, k: [100, 100, 100] }
        },
        ao: 0,
        shapes: generateHighlightShapes(element.width, element.height, color),
        ip: 0,
        op: totalFrames,
        st: 0,
        bm: 0
    };
}

/**
 * Create the SVG background image layer for Lottie
 * @param {number} totalFrames - Total animation duration in frames
 * @returns {Object} Lottie image layer object
 */
export function createBackgroundLayer(totalFrames) {
    return {
        ddd: 0,
        ind: 1,
        ty: 2,
        nm: "SVG Background",
        refId: "svg_bg",
        sr: 1,
        ks: {
            o: { a: 0, k: 100 },
            r: { a: 0, k: 0 },
            p: { a: 0, k: [0, 0, 0] },
            a: { a: 0, k: [0, 0, 0] },
            s: { a: 0, k: [100, 100, 100] }
        },
        ao: 0,
        ip: 0,
        op: totalFrames,
        st: 0,
        bm: 0
    };
}

/**
 * Generate a complete Lottie animation from configuration
 * Supports multiple parallel paths with color blending for overlapping elements
 * @param {LottieConfig} config - Animation configuration
 * @returns {LottieAnimation} Complete Lottie JSON structure
 */
export function generateLottie(config) {
    const {
        fps = 30,
        width,
        height,
        background,
        paths,
        totalMs,
        elements
    } = config;

    const timeline = buildTimeline(paths, totalMs);
    const toFrame = (ms) => Math.round((ms / 1000) * fps);
    const totalFrames = toFrame(timeline.durationMs);

    // One layer per element and color, however often it lights up, keeps long loops small
    const layersByLook = new Map();
    for (const { id, color, startMs, endMs } of timeline.highlights) {
        if (!elements[id]) continue;
        const look = `${color} ${id}`;
        if (!layersByLook.has(look)) layersByLook.set(look, { id, color, pulses: [] });
        const pulse = { start: toFrame(startMs), end: toFrame(endMs) };
        if (pulse.end > pulse.start) layersByLook.get(look).pulses.push(pulse);
    }
    const highlightLayers = [...layersByLook.values()].filter(({ pulses }) => pulses.length > 0).map(({ id, color, pulses }, i) =>
        createHighlightLayer(fitHighlight(elements[id], { width, height }), pulses, color, totalFrames, i + 2));

    // Assemble layers (highlights on top, background at bottom)
    const layers = [...highlightLayers, createBackgroundLayer(totalFrames)];

    return {
        v: "5.7.0",
        fr: fps,
        ip: 0,
        op: totalFrames,
        w: Math.round(width),
        h: Math.round(height),
        nm: "svg-flow animation",
        ddd: 0,
        assets: [{
            id: "svg_bg",
            w: Math.round(width),
            h: Math.round(height),
            u: "",
            p: background,
            e: 1
        }],
        layers
    };
}
