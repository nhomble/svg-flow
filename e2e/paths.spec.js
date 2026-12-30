import { test, expect } from '@playwright/test';
import { fixture, loadSvg, listedNames } from './helpers.js';

test('paths can be built, forked, switched, trimmed, cleared and deleted', async ({ page }) => {
    const tabs = page.locator('.path-tab');
    const active = page.locator('.path-tab.active');
    const outlined = page.locator('#svg-container .selected');

    await page.goto('/');
    await loadSvg(page, fixture('flow-drawio.svg'));
    for (const name of ['Start', 'Process', 'Reject']) await page.getByText(name, { exact: true }).click();
    expect(await listedNames(page)).toEqual(['Start', 'Process', 'Reject']);

    await page.locator('#path-list .fork').nth(1).click();
    await expect(tabs).toHaveCount(2);
    await expect(active).toContainText('Path 2');
    expect(await listedNames(page)).toEqual(['Process']);

    await tabs.first().click();
    await expect(active).toContainText('Path 1');
    await page.locator('#path-list .remove').first().click();
    expect(await listedNames(page)).toEqual(['Process', 'Reject']);

    await page.locator('#clear-path').click();
    expect(await listedNames(page)).toEqual([]);
    await expect(outlined).toHaveCount(1); // still in path 2

    await active.locator('.delete-path').click();
    await expect(tabs).toHaveCount(1);
    await expect(active).toContainText('Path 2');
    expect(await listedNames(page)).toEqual(['Process']);

    await loadSvg(page, fixture('matching-ratio.svg'));
    await expect(active).toContainText('Path 1');
    expect(await listedNames(page)).toEqual([]);
});
