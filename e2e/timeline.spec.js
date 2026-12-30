import { test, expect } from '@playwright/test';
import { fixture, loadSvg, selectElements, exportLottie } from './helpers.js';

const total = (page) => page.locator('#total-time');
const repeat = (page) => page.locator('#path-repeat');
const holdLonger = (page, item) => page.getByTitle('Hold for longer').nth(item);

async function setNumber(field, value) {
    await field.fill(String(value));
    await field.press('Enter');
}

/** Two paths over the three circles: 2 elements, then 3 elements */
async function twoPaths(page) {
    const ids = await page.locator('#svg-container [data-svgflow-id^="shape-"]')
        .evaluateAll((els) => els.filter((el) => el.querySelector('ellipse')).map((el) => el.dataset.svgflowId));
    expect(ids).toHaveLength(3);
    await selectElements(page, ids.slice(0, 2));
    await page.locator('#add-path-btn').click();
    await selectElements(page, [ids[2], ids[0], ids[1]]);
}

test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await loadSvg(page, fixture('circles-in-boxes-drawio.svg'));
});

for (const [name, holds, repeats] of [
    ['paths of different lengths', 0, 1],
    ['a held element', 2, 1],
    ['a held element and a repeated path', 1, 3]
]) {
    test(`preview lights up exactly what the export does: ${name}`, async ({ page }) => {
        await twoPaths(page);
        for (let i = 0; i < holds; i++) await holdLonger(page, 1).click();
        await setNumber(repeat(page), repeats);
        await setNumber(total(page), 2.4);

        const lottie = await exportLottie(page);
        expect(lottie.op).toBe(72);
        const highlights = lottie.layers.filter((layer) => layer.ty === 4);
        // What the file shows in the middle of every 100ms, without repeats
        const exported = [];
        for (let frame = 1; frame < lottie.op; frame += 3) {
            const lit = highlights.filter(({ ks }) => {
                const before = ks.o.k.filter(({ t }) => t <= frame).at(-1);
                const after = ks.o.k.find(({ t }) => t > frame) ?? before;
                return before.s[0] === 100 && (after.s[0] === 100 || after.t - frame >= 1);
            });
            const names = [...new Set(lit.map(({ nm }) => nm))].sort().join();
            if (names !== exported.at(-1)) exported.push(names);
        }

        const count = exported.length + 2; // and on into the second loop
        const previewed = await page.evaluate((count) => new Promise((resolve) => {
            const steps = [];
            const container = document.getElementById('svg-container');
            const observer = new MutationObserver(() => {
                const lit = [...container.querySelectorAll('.animated-highlight')].map((el) => el.dataset.svgflowId).sort().join();
                if (lit !== steps.at(-1)) steps.push(lit);
                if (steps.length === count) { observer.disconnect(); resolve(steps); }
            });
            observer.observe(container, { subtree: true, attributes: true, attributeFilter: ['class'] });
            document.getElementById('preview-btn').click();
        }), count);
        expect(previewed).toEqual([...exported, ...exported.slice(0, 2)]);
    });
}

test('holding an element gives it more of the time', async ({ page }) => {
    await twoPaths(page);
    await expect(page.locator('#path-list .seconds')).toHaveText(['1s', '1s', '1s']);
    await holdLonger(page, 0).click();
    await expect(page.locator('#path-list .hold')).toHaveText(['×2', '×1', '×1']);
    await expect(page.locator('#path-list .seconds')).toHaveText(['1.5s', '0.75s', '0.75s']);
    await page.getByTitle('Hold for less time').first().click();
    await expect(page.locator('#path-list .hold')).toHaveText(['×1', '×1', '×1']);
    await expect(page.getByTitle('Hold for less time').first()).toBeDisabled();
});

test('repeat is kept per path, total time is shared', async ({ page }) => {
    await twoPaths(page);
    await setNumber(repeat(page), 5);
    await setNumber(total(page), 4.5);
    await page.locator('.path-tab').first().click();
    await expect(repeat(page)).toHaveValue('1');
    await expect(total(page)).toHaveValue('4.5');
    await expect(page.locator('.path-repeat')).toHaveText(['×5']);
});

test('numbers are kept as typed, limited only when out of range', async ({ page }) => {
    for (const [typed, kept] of [['3.33', '3.33'], ['0.1', '0.5'], ['999', '60'], ['', '60']]) {
        await setNumber(total(page), typed);
        await total(page).blur();
        await expect(total(page)).toHaveValue(kept);
    }
});

test('timing cannot change during a preview, and total time survives loading another diagram', async ({ page }) => {
    await twoPaths(page);
    await setNumber(total(page), 7);
    await page.locator('#preview-btn').click();
    await expect(total(page)).toBeDisabled();
    await expect(repeat(page)).toBeDisabled();
    await page.locator('#stop-btn').click();
    await expect(total(page)).toBeEnabled();
    await loadSvg(page, fixture('matching-ratio.svg'));
    await expect(total(page)).toHaveValue('7');
});
