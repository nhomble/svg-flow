/**
 * Editing of animation paths. Every function takes a state and returns a new
 * one, leaving the original untouched, and knows nothing about the page.
 * @module lib/paths
 */

import { PATH_COLORS } from './colors.js';

/**
 * Animation path
 * @typedef {Object} AnimationPath
 * @property {number} id - Unique path identifier
 * @property {string} color - Hex color for this path
 * @property {string[]} elements - Element IDs in animation order
 * @property {Object.<string, number>} holds - Element ID to how many shares of the time it gets, if not 1
 * @property {number} repeat - How many times the path runs per loop
 */

/**
 * @typedef {Object} PathState
 * @property {AnimationPath[]} paths - All paths; there is always at least one
 * @property {number} activeId - ID of the path being edited
 * @property {number} nextId - ID the next new path will get; never reused
 * @property {number} totalMs - Length of the whole animation, which every path fills
 */

const DEFAULT_TOTAL_MS = 3000;
const MIN_TOTAL_MS = 500;
const MAX_TOTAL_MS = 60_000;
const MAX_HOLD = 20;
const MAX_REPEAT = 20;

const clamp = (value, min, max) => Math.min(max, Math.max(min, Math.round(value)));

/** @returns {PathState} A single empty path */
export function createPaths(totalMs = DEFAULT_TOTAL_MS) {
    return addPath({ paths: [], activeId: 0, nextId: 1, totalMs });
}

/** @returns {AnimationPath} The path being edited */
export function getActivePath({ paths, activeId }) {
    return paths.find((path) => path.id === activeId);
}

/** Add a path and make it the active one */
export function addPath(state, elements = []) {
    const { paths, nextId } = state;
    const color = PATH_COLORS[(nextId - 1) % PATH_COLORS.length];
    return {
        ...state,
        paths: [...paths, { id: nextId, color, elements, holds: {}, repeat: 1 }],
        activeId: nextId,
        nextId: nextId + 1
    };
}

/** Start a new path from the element at this index of the active path */
export function forkPath(state, index) {
    return addPath(state, [getActivePath(state).elements[index]]);
}

/** Delete a path, unless it is the only one */
export function deletePath(state, id) {
    if (state.paths.length <= 1) return state;
    const paths = state.paths.filter((path) => path.id !== id);
    return { ...state, paths, activeId: state.activeId === id ? paths[0].id : state.activeId };
}

/** Switch to editing another path */
export function selectPath(state, id) {
    return state.paths.some((path) => path.id === id) ? { ...state, activeId: id } : state;
}

/** Add an element to the end of the active path, or remove it if already there */
export function toggleElement(state, elementId) {
    return editActive(state, (elements) => (elements.includes(elementId)
        ? elements.filter((id) => id !== elementId)
        : [...elements, elementId]));
}

/** Remove the element at this index of the active path */
export function removeElementAt(state, index) {
    return editActive(state, (elements) => elements.filter((_, i) => i !== index));
}

/** Remove every element from the active path */
export function clearActivePath(state) {
    return editActive(state, () => []);
}

/** @returns {number} How many shares of the path's time an element gets */
export function getHold(path, elementId) {
    return path.holds[elementId] ?? 1;
}

/** Set how many shares of the time an element of the active path gets */
export function setHold(state, elementId, hold) {
    if (!Number.isFinite(hold)) return state;
    return changeActive(state, { holds: { ...getActivePath(state).holds, [elementId]: clamp(hold, 1, MAX_HOLD) } });
}

/** Set how many times the active path runs per loop */
export function setRepeat(state, repeat) {
    return Number.isFinite(repeat) ? changeActive(state, { repeat: clamp(repeat, 1, MAX_REPEAT) }) : state;
}

/** Set the length of the whole animation */
export function setTotalMs(state, totalMs) {
    return Number.isFinite(totalMs) ? { ...state, totalMs: clamp(totalMs, MIN_TOTAL_MS, MAX_TOTAL_MS) } : state;
}

function editActive(state, edit) {
    const path = getActivePath(state);
    const elements = edit(path.elements);
    // An element that is added again later starts without its old hold
    const holds = Object.fromEntries(Object.entries(path.holds).filter(([id]) => elements.includes(id)));
    return changeActive(state, { elements, holds });
}

function changeActive(state, changes) {
    return {
        ...state,
        paths: state.paths.map((path) => (path.id === state.activeId ? { ...path, ...changes } : path))
    };
}
