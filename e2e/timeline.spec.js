import { test, expect } from '@playwright/test';
import { fixture, loadSvg, selectElements, exportLottie } from './helpers.js';

test('preview loops exactly like the export when paths have different lengths', async ({ page }) => {
    await page.goto('/');
    await loadSvg(page, fixture('circles-in-boxes-drawio.svg'));
    await page.getByRole('spinbutton').fill('200');

    const ids = await page.locator('#svg-container [data-svgflow-id^="shape-"]')
        .evaluateAll((els) => els.filter((el) => el.querySelector('ellipse') || el.matches('ellipse')).map((el) => el.dataset.svgflowId));
    expect(ids).toHaveLength(3);
    await selectElements(page, ids.slice(0, 2));
    await page.getByRole('button', { name: '+', exact: true }).click();
    await selectElements(page, [ids[2], ids[0], ids[1]]);

    const lottie = await exportLottie(page);
    const exported = [[], [], []];
    for (const { nm } of lottie.layers.filter((layer) => layer.ty === 4)) {
        const [, id, step] = nm.match(/^(.*) \(step (\d+)\)$/);
        exported[step - 1].push(id);
    }

    // Record what is lit each time the preview redraws
    const previewed = await page.evaluate(() => new Promise((resolve) => {
        const steps = [];
        const container = document.getElementById('svg-container');
        const record = () => {
            steps.push([...container.querySelectorAll('.animated-highlight')].map((el) => el.dataset.svgflowId).sort());
            if (steps.length === 6) { observer.disconnect(); resolve(steps); }
        };
        const observer = new MutationObserver(record);
        observer.observe(container, { subtree: true, attributes: true, attributeFilter: ['class'] });
        document.getElementById('preview-btn').click();
    }));

    const loop = exported.map((step) => step.sort());
    expect(previewed).toEqual([...loop, ...loop]);
});
