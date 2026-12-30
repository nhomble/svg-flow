import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { fixture, loadSvg, detectedIds, selectElements, exportLottie, pasteText } from './helpers.js';

const source = (name) => readFile(fixture(name), 'utf8');

test.beforeEach(({ page }) => page.goto('/'));

test('pasted code gives the same diagram and export as the file', async ({ page }) => {
    await loadSvg(page, fixture('matching-ratio.svg'));
    await selectElements(page, ['shape-1', 'shape-2']);
    const fromFile = await exportLottie(page);

    await page.reload();
    await pasteText(page, await source('matching-ratio.svg'));
    await selectElements(page, ['shape-1', 'shape-2']);
    const fromPaste = await exportLottie(page);

    expect(fromPaste.layers).toEqual(fromFile.layers);
});

test('real Cmd/Ctrl+V works', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.evaluate((text) => navigator.clipboard.writeText(text), await source('flow-drawio.svg'));
    await page.keyboard.press('ControlOrMeta+V');
    await expect(page.locator('#svg-container [data-svgflow-id]').first()).toBeAttached();
});

test('inline SVG without namespaces, with leading blank lines, loads and exports', async ({ page }) => {
    await pasteText(page, `

        <svg viewBox="0 0 200 100" width="200" height="100">
            <defs><rect id="r" width="60" height="40"/></defs>
            <use xlink:href="#r" x="130" y="50"/>
            <rect x="10" y="10" width="60" height="40"/>
            <rect x="130" y="5" width="60" height="30"/>
        </svg>`);
    await expect.poll(() => detectedIds(page)).toContain('shape-2');
    await selectElements(page, ['shape-1', 'shape-2']);
    expect((await exportLottie(page)).layers.length).toBeGreaterThan(1);
});

test('pasting replaces the diagram on screen', async ({ page }) => {
    await loadSvg(page, fixture('flow-drawio.svg'));
    await page.getByText('Receive Request').click();
    await expect(page.locator('#path-list .name')).toHaveCount(1);
    await pasteText(page, await source('matching-ratio.svg'));
    await expect.poll(async () => (await detectedIds(page)).length).toBe(2);
    await expect(page.locator('#path-list .name')).toHaveCount(0);
});

for (const [name, text, message] of [
    ['ordinary text', 'hello', 'does not contain SVG'],
    ['broken SVG', '<svg><rect></svg>', 'invalid']
]) {
    test(`pasting ${name} explains why and keeps the diagram`, async ({ page }) => {
        await loadSvg(page, fixture('matching-ratio.svg'));
        const before = await detectedIds(page);
        let alertText;
        page.once('dialog', (dialog) => { alertText = dialog.message(); return dialog.accept(); });
        await pasteText(page, text);
        expect(alertText).toContain(message);
        expect(await detectedIds(page)).toEqual(before);
    });
}
