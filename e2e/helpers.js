import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

export const fixture = (name) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));
export const example = (name) => fileURLToPath(new URL(`../examples/${name}`, import.meta.url));

/** Load an SVG that is expected to succeed, and wait until detection has run. */
export async function loadSvg(page, path) {
    await page.locator('#file-input').setInputFiles(path);
    await page.locator('#svg-container [data-svgflow-id]').first().waitFor({ state: 'attached' });
}

/** Load an SVG that is expected to be rejected; resolves with the alert text. */
export async function loadRejectedSvg(page, path) {
    const alertText = new Promise((resolve) => {
        page.once('dialog', async (dialog) => {
            const message = dialog.message();
            await dialog.accept();
            resolve(message);
        });
    });
    await page.locator('#file-input').setInputFiles(path);
    return alertText;
}

export function detectedIds(page) {
    return page.locator('#svg-container [data-svgflow-id]')
        .evaluateAll((els) => els.map((el) => el.dataset.svgflowId));
}

/** Names shown in the path list, in order. */
export function listedNames(page) {
    return page.locator('#path-list .name').allTextContents();
}

export async function selectElements(page, ids) {
    for (const id of ids) {
        await page.locator(`[data-svgflow-id="${id}"]`).click();
    }
}

/** Click Download and return the parsed Lottie JSON. */
export async function exportLottie(page) {
    const [download] = await Promise.all([
        page.waitForEvent('download', { timeout: 5000 }),
        page.locator('#download-btn').click()
    ]);
    return JSON.parse(await readFile(await download.path(), 'utf8'));
}

/** Highlight centers rounded to whole units, in animation order. */
export function highlightCenters(lottie) {
    return lottie.layers
        .filter((layer) => layer.ty === 4)
        .map((layer) => layer.ks.p.k.slice(0, 2).map(Math.round));
}

/** [r, g, b] of the exported background image at each [x, y] point. */
export function backgroundColors(page, lottie, points) {
    return page.evaluate(async ({ src, points }) => {
        const img = new Image();
        img.src = src;
        await img.decode();
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);
        return points.map(([x, y]) => Array.from(ctx.getImageData(x, y, 1, 1).data.slice(0, 3)));
    }, { src: lottie.assets[0].p, points });
}

/** Paste text on the page the way a user would, with the text on the clipboard. */
export function pasteText(page, text) {
    return page.evaluate((text) => {
        const clipboardData = new DataTransfer();
        clipboardData.setData('text/plain', text);
        document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }));
    }, text);
}
