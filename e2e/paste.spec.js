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
    ['SVG that is cut off', '<svg><rect width="10"', 'invalid']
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

const boxes = '<rect x="10" y="10" width="60" height="40"/><rect x="130" y="5" width="60" height="30"/>';
for (const [name, text] of [
    ['HTML line breaks and entities', `<svg viewBox="0 0 200 100">${boxes}<foreignObject x="10" y="60" width="60" height="40"><div>a<br>b&nbsp;c</div></foreignObject></svg>`],
    ['HTML around it', `<div class="x"><svg viewBox="0 0 200 100">${boxes}</svg></div>`],
    ['capital letters', `<SVG viewBox="0 0 200 100">${boxes}</SVG>`],
    ['a Markdown code fence', '```svg\n<svg viewBox="0 0 200 100">' + boxes + '</svg>\n```']
]) {
    test(`pasted SVG with ${name} loads and exports`, async ({ page }) => {
        await pasteText(page, text);
        await expect.poll(() => detectedIds(page)).toContain('shape-2');
        for (const i of [0, 1]) await page.locator('#svg-container rect').nth(i).click({ position: { x: 3, y: 3 } });
        expect((await exportLottie(page)).layers).toHaveLength(3);
    });
}

test('a rejected paste does not stop the preview, a good one does', async ({ page }) => {
    await loadSvg(page, fixture('matching-ratio.svg'));
    await selectElements(page, ['shape-1', 'shape-2']);
    await page.locator('#preview-btn').click();
    page.on('dialog', (dialog) => dialog.accept());
    for (const text of ['hello', '<svg><rect width="10"']) await pasteText(page, text);
    await expect(page.locator('#svg-panel')).toHaveClass(/previewing/);
    await pasteText(page, await source('flow-drawio.svg'));
    await expect(page.locator('#svg-panel')).not.toHaveClass(/previewing/);
});

test('pasting into the duration field does not load a diagram', async ({ page }) => {
    await loadSvg(page, fixture('matching-ratio.svg'));
    const prevented = await page.locator('#step-duration').evaluate((input) => {
        const clipboardData = new DataTransfer();
        clipboardData.setData('text/plain', '<svg xmlns="http://www.w3.org/2000/svg"/>');
        return !input.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }));
    });
    expect(prevented).toBe(false);
    expect(await detectedIds(page)).toHaveLength(2);
});
