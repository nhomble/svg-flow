import { test, expect } from '@playwright/test';

const rect = (name, x, y, width, height, attrs) =>
    `<rect data-name="${name}" x="${x}" y="${y}" width="${width}" height="${height}" stroke="black" ${attrs}/>`;
const small = rect('small', 100, 80, 60, 40, 'fill="red"');
const big = rect('big', 50, 50, 200, 120, 'fill="white"');
const frame = rect('frame', 50, 50, 200, 120, 'fill="none" pointer-events="all"');

// Later shapes are drawn on top of earlier ones
const CASES = [
    ['small box in front of a big one', big + small, [130, 100], 'small'],
    ['big box around a small one', big + small, [70, 150], 'big'],
    ['big box hiding a small one', small + big, [130, 100], 'big'],
    ['big box partly covering a small one', rect('small', 30, 80, 80, 40, 'fill="red"') + big, [95, 100], 'big'],
    ['small box seen through an unfilled frame', small + frame, [130, 100], 'small'],
    ['empty inside of an unfilled frame', frame, [70, 150], 'frame'],
    ['box under an invisible overlay',
        small + '<rect data-name="overlay" x="50" y="50" width="200" height="120" fill="transparent" pointer-events="all"/>',
        [130, 100], 'small'],
    ['box seen through a translucent one', small + rect('tint', 50, 50, 200, 120, 'fill="blue" fill-opacity="0.2"'), [130, 100], 'small'],
    ['unfilled box inside a filled one', big + rect('inner', 100, 80, 60, 40, 'fill="none"'), [130, 100], 'inner'],
    ...[1, 2, 3, 4].map((miss) => [`thin line missed by ${miss}px`,
        big + '<line data-name="line" x1="280" y1="100" x2="380" y2="100" stroke="black"/>', [330, 100 + miss], 'line']),
    ...[1, 4].map((miss) => [`thin line inside a box, missed by ${miss}px`,
        big + '<line data-name="line" x1="80" y1="100" x2="220" y2="100" stroke="black"/>', [150, 100 + miss], 'line']),
    ['edge of a box, next to the tip of an arrow',
        big + '<line data-name="line" x1="250" y1="100" x2="380" y2="100" stroke="black"/>', [247, 100], 'big'],
    ['label drawn below its shape',
        '<g data-name="group"><rect x="50" y="20" width="100" height="100" fill="white" stroke="black"/><text x="70" y="132">Caption</text></g>'
        + rect('other', 250, 20, 100, 100, 'fill="white"'), [90, 128], 'group'],
    ['label of an arrow', '<rect data-name="back" x="5" y="5" width="390" height="210" fill="white" stroke="black"/>'
        + '<line data-name="line" x1="60" y1="100" x2="340" y2="100" stroke="black"/><text x="185" y="106" font-size="24">Yes</text>',
        [200, 92], 'line']
];

for (const [name, shapes, point, expected] of CASES) {
    test(`click picks what is visible: ${name}`, async ({ page }) => {
        await page.goto('/');
        await page.locator('#file-input').setInputFiles({
            name: 'case.svg',
            mimeType: 'image/svg+xml',
            buffer: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="400" height="220" viewBox="0 0 400 220">${shapes}</svg>`)
        });
        await page.locator('#svg-container [data-svgflow-id]').first().waitFor({ state: 'attached' });
        const [x, y] = await page.evaluate(([x, y]) => {
            const p = new DOMPoint(x, y).matrixTransform(document.querySelector('#svg-container svg').getScreenCTM());
            return [p.x, p.y];
        }, point);
        await page.mouse.click(x, y);
        expect(await page.locator('#svg-container .selected').evaluateAll((els) => els.map((el) => el.dataset.name)))
            .toEqual([expected]);
    });
}
