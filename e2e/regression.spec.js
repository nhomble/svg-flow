import { test, expect } from '@playwright/test';
import {
    backgroundColors, detectedIds, example, exportLottie, fixture, highlightCenters,
    listedNames, loadRejectedSvg, loadSvg, selectElements
} from './helpers.js';

test.beforeEach(async ({ page }) => {
    await page.goto('/');
});

test.describe('guards', () => {
    test('highlights line up when the SVG and viewBox ratios match', async ({ page }) => {
        await loadSvg(page, fixture('matching-ratio.svg'));
        await selectElements(page, ['shape-1', 'shape-2']);
        expect(highlightCenters(await exportLottie(page))).toEqual([[60, 45], [140, 125]]);
    });
});

test.describe('viewBox origin', () => {
    test('highlights and background agree when the viewBox does not start at 0,0', async ({ page }) => {
        await loadSvg(page, fixture('offset-viewbox.svg'));
        await selectElements(page, ['shape-1', 'shape-2']);
        const lottie = await exportLottie(page);
        const centers = highlightCenters(lottie);
        expect(centers).toEqual([[110, 95], [190, 175]]);
        expect(await backgroundColors(page, lottie, centers)).toEqual([[74, 144, 217], [217, 74, 74]]);
    });
});

test.describe('regressions', () => {
    test('highlights line up when the SVG and viewBox ratios differ', async ({ page }) => {
        await loadSvg(page, fixture('letterboxed.svg'));
        await selectElements(page, ['shape-1', 'shape-2']);
        expect(highlightCenters(await exportLottie(page))).toEqual([[60, 45], [140, 125]]);
    });

    test('exported background is not distorted when the ratios differ', async ({ page }) => {
        await loadSvg(page, fixture('letterboxed.svg'));
        await selectElements(page, ['shape-1', 'shape-2']);
        const lottie = await exportLottie(page);
        // Centers of the blue and red rects, in viewBox coordinates
        expect(await backgroundColors(page, lottie, [[60, 45], [140, 125]]))
            .toEqual([[74, 144, 217], [217, 74, 74]]);
    });

    test('a rejected file does not break export of the loaded diagram', async ({ page }) => {
        await loadSvg(page, fixture('matching-ratio.svg'));
        await selectElements(page, ['shape-1', 'shape-2']);
        const before = await exportLottie(page);

        expect(await loadRejectedSvg(page, fixture('broken.svg'))).toContain('invalid');

        expect(await exportLottie(page)).toEqual(before);
    });

    test('Excalidraw horizontal and vertical arrows are detected', async ({ page }) => {
        await loadSvg(page, fixture('excalidraw-arrows.svg'));
        expect((await detectedIds(page)).filter((id) => id.startsWith('arrow-'))).toHaveLength(3);
    });
});

test.describe('shapes touching the edge of the diagram', () => {
    test.beforeEach(async ({ page }) => {
        await page.goto('/');
        await loadSvg(page, fixture('circles-in-boxes-drawio.svg'));
        // Empty space in each rectangle, away from the circles inside
        for (const [x, y] of [[15, 100], [450, 60]]) {
            const point = await page.evaluate(([x, y]) => {
                const svg = document.querySelector('#svg-container svg');
                const p = new DOMPoint(x, y).matrixTransform(svg.getScreenCTM());
                return [p.x, p.y];
            }, [x, y]);
            await page.mouse.click(...point);
        }
    });

    test('rectangles around circles are selected with a visible outline', async ({ page }) => {
        expect(await page.locator('#path-list .name').allTextContents()).toEqual(['shape-1', 'shape-2']);

        const box = await page.locator('[data-svgflow-id="shape-1"]').boundingBox();
        const shot = (await page.screenshot()).toString('base64');
        const colors = await page.evaluate(async ({ shot, points }) => {
            const img = new Image();
            img.src = `data:image/png;base64,${shot}`;
            await img.decode();
            const ctx = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height }).getContext('2d');
            ctx.drawImage(img, 0, 0);
            return points.map(([x, y]) => [...ctx.getImageData(Math.round(x), Math.round(y), 1, 1).data.slice(0, 3)]);
        }, {
            shot,
            // Middle of the outline on the left, top and bottom
            points: [[box.x - 3.5, box.y + 60], [box.x + 80, box.y - 3.5], [box.x + 80, box.y + box.height + 3]]
        });
        for (const [r, g, b] of colors) {
            expect(r).toBeGreaterThan(200);
            expect(Math.max(g, b)).toBeLessThan(180);
        }
    });

    test('exported highlights stay on the canvas', async ({ page }) => {
        const lottie = await exportLottie(page);
        const highlights = lottie.layers.filter((layer) => layer.ty === 4);
        expect(highlights).toHaveLength(2);
        for (const { ks, shapes } of highlights) {
            const [w, h] = shapes[0].it[0].s.k;
            const [x, y] = ks.p.k;
            expect(x - w / 2).toBeGreaterThanOrEqual(1.5);
            expect(y - h / 2).toBeGreaterThanOrEqual(1.5);
            expect(x + w / 2).toBeLessThanOrEqual(lottie.w - 1.5);
            expect(y + h / 2).toBeLessThanOrEqual(lottie.h - 1.5);
            expect(w).toBeGreaterThan(150);
        }
    });
});
