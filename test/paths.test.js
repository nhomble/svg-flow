import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    createPaths, getActivePath, addPath, forkPath, deletePath,
    selectPath, toggleElement, removeElementAt, clearActivePath
} from '../lib/paths.js';
import { PATH_COLORS } from '../lib/colors.js';

const withElements = (...ids) => ids.reduce(toggleElement, createPaths());
const elements = (state) => getActivePath(state).elements;

test('starts with one empty, active path', () => {
    assert.deepEqual(createPaths(), {
        paths: [{ id: 1, color: PATH_COLORS[0], elements: [] }],
        activeId: 1,
        nextId: 2
    });
});

test('toggling appends an element, then removes it', () => {
    assert.deepEqual(elements(withElements('a', 'b', 'c')), ['a', 'b', 'c']);
    assert.deepEqual(elements(withElements('a', 'b', 'c', 'b')), ['a', 'c']);
});

test('removing and clearing affect only the active path', () => {
    const state = toggleElement(toggleElement(addPath(withElements('a')), 'x'), 'y');
    assert.deepEqual(removeElementAt(state, 0).paths.map((p) => p.elements), [['a'], ['y']]);
    assert.deepEqual(clearActivePath(state).paths.map((p) => p.elements), [['a'], []]);
});

test('forking starts a new active path from the chosen element', () => {
    const state = forkPath(withElements('a', 'b', 'c'), 1);
    assert.equal(state.activeId, 2);
    assert.deepEqual(elements(state), ['b']);
    assert.deepEqual(state.paths[0].elements, ['a', 'b', 'c']);
});

test('new paths cycle through the palette', () => {
    let state = createPaths();
    for (let i = 0; i < PATH_COLORS.length; i++) state = addPath(state);
    assert.equal(state.paths[1].color, PATH_COLORS[1]);
    assert.equal(getActivePath(state).color, PATH_COLORS[0]);
});

test('deleting the active path activates the first one left', () => {
    const state = deletePath(addPath(addPath(createPaths())), 3);
    assert.deepEqual(state.paths.map((p) => p.id), [1, 2]);
    assert.equal(state.activeId, 1);
});

test('deleting another path keeps the active one, and IDs are not reused', () => {
    const state = deletePath(addPath(addPath(createPaths())), 2);
    assert.equal(state.activeId, 3);
    assert.equal(addPath(state).activeId, 4);
});

test('the last path cannot be deleted', () => {
    const state = createPaths();
    assert.equal(deletePath(state, 1), state);
});

test('selecting switches path, and ignores an unknown one', () => {
    const state = addPath(createPaths());
    assert.equal(selectPath(state, 1).activeId, 1);
    assert.equal(selectPath(state, 99), state);
});

test('editing leaves the previous state untouched', () => {
    const before = withElements('a', 'b');
    const copy = structuredClone(before);
    for (const edit of [
        (s) => toggleElement(s, 'c'), (s) => removeElementAt(s, 0), clearActivePath, addPath, (s) => forkPath(s, 0)
    ]) edit(before);
    assert.deepEqual(before, copy);
});
