/**
 * Decides which elements light up when, and in what color. Every path fills the whole
 * animation, so all of them end together. Shared by the preview and the Lottie export
 * so that they always agree.
 * @module lib/timeline
 */

import { blendColors } from './colors.js';
import { getHold } from './paths.js';

/**
 * @typedef {Object} Highlight
 * @property {string} id - Element ID
 * @property {string} color - Hex color, blended while several paths share the element
 * @property {number} startMs
 * @property {number} endMs
 */

/**
 * @typedef {Object} Timeline
 * @property {number} durationMs - Length of one loop; 0 if there is nothing to animate
 * @property {Highlight[]} highlights - Ordered by start
 */

/**
 * How long an element of a path is lit each time
 * @param {import('./paths.js').AnimationPath} path
 * @param {string} elementId
 * @param {number} totalMs
 * @returns {number}
 */
export function litMs(path, elementId, totalMs) {
    const shares = path.elements.reduce((sum, id) => sum + getHold(path, id), 0);
    return (totalMs * getHold(path, elementId)) / (shares * path.repeat);
}

/** When each step of a path starts, in whole milliseconds */
function stepStarts(path, totalMs) {
    const starts = [];
    let at = 0;
    for (let run = 0; run < path.repeat; run++) {
        for (const id of path.elements) {
            starts.push(Math.round(at));
            at += litMs(path, id, totalMs);
        }
    }
    return starts;
}

/**
 * Build one full loop of the animation
 * @param {import('./paths.js').AnimationPath[]} paths
 * @param {number} totalMs - Length of the animation
 * @returns {Timeline}
 */
export function buildTimeline(paths, totalMs) {
    const active = paths
        .filter((path) => path.elements.length > 0)
        .map((path) => ({ ...path, starts: stepStarts(path, totalMs), step: 0 }));
    const durationMs = active.length > 0 ? totalMs : 0;

    const times = [...new Set([...active.flatMap((path) => path.starts), durationMs])].sort((a, b) => a - b);

    const highlights = [];
    let lit = new Map();
    for (let i = 0; i < times.length - 1; i++) {
        const [startMs, endMs] = [times[i], times[i + 1]];
        const colorsById = new Map();
        for (const path of active) {
            const { color, elements, starts } = path;
            while (starts[path.step + 1] <= startMs) path.step++;
            const id = elements[path.step % elements.length];
            colorsById.set(id, [...(colorsById.get(id) ?? []), color]);
        }

        const nowLit = new Map();
        for (const [id, colors] of colorsById) {
            const color = blendColors(colors);
            let highlight = lit.get(id);
            if (highlight?.color === color) {
                highlight.endMs = endMs; // still lit, only another path moved on
            } else {
                highlight = { id, color, startMs, endMs };
                highlights.push(highlight);
            }
            nowLit.set(id, highlight);
        }
        lit = nowLit;
    }

    return { durationMs, highlights };
}

/**
 * What is lit at a moment, and when that next changes
 * @param {Timeline} timeline
 * @param {number} elapsedMs - Time since the animation started, over any number of loops
 * @returns {{highlights: Highlight[], nextChangeMs: number}} nextChangeMs counts from the start too
 */
export function timelineAt({ durationMs, highlights }, elapsedMs) {
    const loopStart = Math.floor(elapsedMs / durationMs) * durationMs;
    const ms = elapsedMs - loopStart;
    const upcoming = highlights.flatMap(({ startMs, endMs }) => [startMs, endMs]).filter((change) => change > ms);
    return {
        highlights: highlights.filter(({ startMs, endMs }) => startMs <= ms && ms < endMs),
        nextChangeMs: loopStart + Math.min(durationMs, ...upcoming)
    };
}
