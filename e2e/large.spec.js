import { test, expect } from '@playwright/test';
import { detectedIds } from './helpers.js';

const each = (n, draw) => Array.from({ length: n }, (_, i) => draw(i)).join('');

// Limits are several times what is normal, to catch only quadratic slowdowns
const CASES = {
    'boxes joined by lines': {
        limit: 1500, expected: 4000,
        content: each(2000, (i) => {
            const x = (i % 50) * 40;
            const y = Math.floor(i / 50) * 20;
            return `<rect x="${x}" y="${y}" width="20" height="12" fill="white" stroke="black"/>`
                + `<path d="M${x + 20} ${y + 6} H${x + 40}" fill="none" stroke="black"/>`;
        })
    },
    'boxes with text drawn as outlines': {
        limit: 1500, expected: 20,
        content: each(20, (i) => `<rect x="${(i % 5) * 380}" y="${Math.floor(i / 5) * 180}" width="300" height="120" fill="white" stroke="black"/>`)
            + each(4000, (i) => `<path d="M${(i % 100) * 19} ${Math.floor(i / 100) * 18} h6 v9 h-6 z"/>`)
    },
    'labelled boxes in one group': {
        limit: 1500, expected: 1000,
        content: `<g>${each(1000, (i) => {
            const at = `x="${(i % 40) * 50}" y="${Math.floor(i / 40) * 30}" width="40" height="20"`;
            return `<g><rect ${at} fill="white" stroke="black"/><foreignObject ${at}><div xmlns="http://www.w3.org/1999/xhtml">n${i}</div></foreignObject></g>`;
        })}</g>`
    }
};

for (const [name, { content, limit, expected }] of Object.entries(CASES)) {
    test(`large diagram: ${name}`, async ({ page }) => {
        test.setTimeout(30_000);
        await page.goto('/');
        await page.locator('#file-input').setInputFiles({
            name: 'large.svg',
            mimeType: 'image/svg+xml',
            buffer: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="2000" height="800" viewBox="0 0 2000 800">${content}</svg>`)
        });
        await page.locator('#svg-container [data-svgflow-id]').first().waitFor({ state: 'attached', timeout: 25_000 });
        expect(await detectedIds(page)).toHaveLength(expected);

        const ms = await page.evaluate(async () => {
            const { detectElements } = await import('/detectors/index.js');
            const svg = document.querySelector('#svg-container svg');
            const start = performance.now();
            detectElements(svg, svg.getBoundingClientRect());
            return performance.now() - start;
        });
        console.log(`${name}: ${Math.round(ms)}ms`);
        expect(ms).toBeLessThan(limit);
    });
}
