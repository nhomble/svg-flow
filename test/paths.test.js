import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    createPaths, getActivePath, addPath, forkPath, deletePath,
    selectPath, toggleElement, removeElementAt, clearActivePath,
    getHold, setHold, setRepeat, setTotalMs
} from '../lib/paths.js';
import { PATH_COLORS } from '../lib/colors.js';

const withElements = (...ids) => ids.reduce(toggleElement, createPaths());
const elements = (state) => getActivePath(state).elements;

test('starts with one empty, active path', () => {
    assert.deepEqual(createPaths(), {
        paths: [{ id: 1, color: PATH_COLORS[0], elements: [], holds: {}, repeat: 1 }],
        activeId: 1,
        nextId: 2,
        totalMs: 3000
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
        (s) => toggleElement(s, 'c'), (s) => removeElementAt(s, 0), clearActivePath, addPath, (s) => setHold(s, 'a', 3), (s) => setRepeat(s, 2), (s) => setTotalMs(s, 900), (s) => forkPath(s, 0)
    ]) edit(before);
    assert.deepEqual(before, copy);
});

test('holds belong to one element of one path, and go when it is removed', () => {
    const held = setHold(withElements('a', 'b'), 'a', 3);
    const holds = (state) => elements(state).map((id) => getHold(getActivePath(state), id));
    assert.deepEqual(holds(held), [3, 1]);
    assert.deepEqual(holds(forkPath(held, 0)), [1]);
    assert.deepEqual(holds(toggleElement(toggleElement(held, 'a'), 'a')), [1, 1]);
    assert.deepEqual(getActivePath(clearActivePath(held)).holds, {});
});

test('repeat belongs to one path, total time to all of them', () => {
    const state = setTotalMs(setRepeat(addPath(setRepeat(createPaths(), 2)), 5), 4500);
    assert.deepEqual(state.paths.map((p) => p.repeat), [2, 5]);
    assert.equal(state.totalMs, 4500);
    assert.equal(addPath(state).totalMs, 4500);
});

test('timing stays within limits, and nonsense is ignored', () => {
    const state = withElements('a');
    assert.deepEqual([0, 2.4, 999, NaN].map((n) => getHold(getActivePath(setHold(state, 'a', n)), 'a')), [1, 2, 20, 1]);
    assert.deepEqual([0, 7, 999, NaN].map((n) => getActivePath(setRepeat(state, n)).repeat), [1, 7, 20, 1]);
    assert.deepEqual([1, 1234, 1e9, NaN].map((n) => setTotalMs(state, n).totalMs), [500, 1234, 60_000, 3000]);
});
