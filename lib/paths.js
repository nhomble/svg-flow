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
 */

/**
 * @typedef {Object} PathState
 * @property {AnimationPath[]} paths - All paths; there is always at least one
 * @property {number} activeId - ID of the path being edited
 * @property {number} nextId - ID the next new path will get; never reused
 */

/** @returns {PathState} A single empty path */
export function createPaths() {
    return addPath({ paths: [], activeId: 0, nextId: 1 });
}

/** @returns {AnimationPath} The path being edited */
export function getActivePath({ paths, activeId }) {
    return paths.find((path) => path.id === activeId);
}

/** Add a path and make it the active one */
export function addPath({ paths, nextId }, elements = []) {
    const color = PATH_COLORS[(nextId - 1) % PATH_COLORS.length];
    return {
        paths: [...paths, { id: nextId, color, elements }],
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

function editActive(state, edit) {
    return {
        ...state,
        paths: state.paths.map((path) => (path.id === state.activeId
            ? { ...path, elements: edit(path.elements) }
            : path))
    };
}
