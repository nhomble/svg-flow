import { test, expect } from '@playwright/test';
import { pasteText, listedNames } from './helpers.js';

const XHTML = 'xmlns="http://www.w3.org/1999/xhtml"';
const AWAY = '/index.html?navigated';
const box = '<rect x="5" y="5" width="190" height="90" fill="white" stroke="black"/>';
const svg = (content, attrs = '') =>
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:s="http://www.w3.org/2000/svg" width="400" height="200" viewBox="0 0 400 200" ${attrs}>${content}</svg>`;

const LOADERS = {
    file: (page, source) => page.locator('#file-input')
        .setInputFiles({ name: 'a.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(source) }),
    paste: pasteText
};

test.beforeEach(({ page }) => page.goto('/'));

for (const [how, load] of Object.entries(LOADERS)) {
    test(`active content is removed from a diagram (${how})`, async ({ page }) => {
        await load(page, svg(`${box}
            <script>1</script><s:script>1</s:script>
            <a href=" javascript:void 0"><circle cx="300" cy="50" r="30" onclick="void 0"/></a>
            <foreignObject width="50" height="50"><div ${XHTML}>
                <base href="https://example.invalid/"/><iframe/><embed/><object/><link/>
                <form action="${AWAY}"><button>go</button></form><b onclick="void 0">kept</b>
            </div></foreignObject>`, 'onload="void 0"'));
        await page.locator('#svg-container [data-svgflow-id]').first().waitFor({ state: 'attached' });

        const left = await page.locator('#svg-container').evaluate((container) => {
            const all = [...container.querySelectorAll('*')];
            return {
                elements: all.map((el) => el.localName)
                    .filter((name) => ['script', 'base', 'iframe', 'embed', 'object', 'link', 'form', 'meta'].includes(name)),
                attributes: all.flatMap((el) => [...el.attributes])
                    .filter(({ name, value }) => name.startsWith('on') || /javascript:/i.test(value)).map(({ name }) => name)
            };
        });
        expect(left).toEqual({ elements: [], attributes: [] });
        await expect(page.locator('#svg-container b')).toHaveText('kept');
    });

    test(`a diagram cannot redirect the page (${how})`, async ({ page }) => {
        const start = page.url();
        await load(page, svg(`${box}<foreignObject width="50" height="50">
            <meta ${XHTML} http-equiv="refresh" content="0;url=${AWAY}"/></foreignObject>`));
        await page.waitForTimeout(500);
        expect(page.url()).toBe(start);
    });
}

test('clicking a linked shape selects it instead of following the link', async ({ page }) => {
    const start = page.url();
    await pasteText(page, svg(`<a href="${AWAY}">${box}</a>`));
    await page.locator('#svg-container rect').click();
    await page.waitForTimeout(300);
    expect(page.url()).toBe(start);
    expect(await listedNames(page)).toEqual(['shape-1']);
});

test('diagram text is shown as text, never as HTML', async ({ page }) => {
    await pasteText(page, svg(`${box}<text x="20" y="50">&lt;img src=x&gt;"'&lt;b&gt;</text>`));
    await page.locator('#svg-container text').click();
    expect(await listedNames(page)).toEqual(['<img src=x>"\'<b>']);
    await expect(page.locator('#path-list img, #path-list b')).toHaveCount(0);
});

test('styles inside a diagram do not restyle the page', async ({ page }) => {
    const color = () => page.locator('h1').evaluate((el) => getComputedStyle(el).color);
    const before = await color();
    await pasteText(page, svg(`<style>h1, rect { color: rgb(1, 2, 3) }</style>${box}`));
    await expect(page.locator('#svg-container rect')).toHaveCSS('color', 'rgb(1, 2, 3)');
    expect(await color()).toBe(before);
});
