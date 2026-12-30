/**
 * Decides which elements light up at each step, and in what color.
 * Shared by the preview and the Lottie export so that they always agree.
 * @module lib/timeline
 */

import { blendColors } from './colors.js';

/**
 * @typedef {Object} Highlight
 * @property {string} id - Element ID
 * @property {string} color - Hex color, blended if several paths share the element
 */

/**
 * Build one full loop of the animation. It is as long as the longest path;
 * shorter paths start over until it ends.
 * @param {{color: string, elements: string[]}[]} paths
 * @returns {Highlight[][]} Highlights for each step
 */
export function buildTimeline(paths) {
    const active = paths.filter((path) => path.elements.length > 0);
    const steps = Math.max(0, ...active.map((path) => path.elements.length));

    return Array.from({ length: steps }, (_, step) => {
        const colorsById = new Map();
        for (const { color, elements } of active) {
            const id = elements[step % elements.length];
            colorsById.set(id, [...(colorsById.get(id) ?? []), color]);
        }
        return [...colorsById].map(([id, colors]) => ({ id, color: blendColors(colors) }));
    });
}
