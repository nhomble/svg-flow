import { Buffer } from 'node:buffer';
import { test, expect } from '@playwright/test';
import { detectedIds, example, exportLottie, fixture, listedNames, loadSvg } from './helpers.js';

const NODES = ['Start', 'Receive Request', 'Valid?', 'Process', 'Reject', 'Send Response', 'End'];

// The same flowchart, drawn by different tools. `extra` counts edge-label boxes.
const FLOWS = [
    { tool: 'Mermaid 11', file: example('mmd.svg'), extra: 0 },
    { tool: 'Mermaid 12', file: fixture('flow-mermaid-12.svg'), extra: 0 },
    { tool: 'Mermaid 13', file: fixture('flow-mermaid-13.svg'), extra: 0 },
    { tool: 'beautiful-mermaid', file: fixture('flow-beautiful-mermaid.svg'), extra: 2 },
    { tool: 'Excalidraw', file: fixture('flow-excalidraw.svg'), extra: 0 },
    { tool: 'D2', file: fixture('flow-d2.svg'), extra: 0 },
    { tool: 'draw.io', file: fixture('flow-drawio.svg'), extra: 0 },
    { tool: 'Graphviz', file: fixture('flow-graphviz.svg'), extra: 0 },
    { tool: 'PlantUML', file: fixture('flow-plantuml.svg'), extra: 0 }
];

/** Click the middle of the first visible text that starts with `text`, as a user would. */
async function clickText(page, text) {
    const point = await page.evaluate((text) => {
        const el = [...document.querySelectorAll('#svg-container text, #svg-container foreignObject')]
            .find((e) => e.textContent.replace(/\u00a0/g, ' ').trim().startsWith(text) && e.getBoundingClientRect().width > 0);
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        while (walker.nextNode() && !walker.currentNode.data.trim());
        const letters = document.createRange();
        letters.selectNodeContents(walker.currentNode);
        walker.currentNode.parentElement.scrollIntoView({ block: 'center', inline: 'center' });
        const r = letters.getBoundingClientRect();
        return [r.left + r.width / 2, r.top + r.height / 2];
    }, text);
    await page.mouse.click(...point);
}

async function clickSvgPoint(page, x, y) {
    await page.mouse.click(...await toScreen(page, x, y));
}

function toScreen(page, x, y) {
    return page.evaluate(([x, y]) => {
        const p = new DOMPoint(x, y).matrixTransform(document.querySelector('#svg-container svg').getScreenCTM());
        return [p.x, p.y];
    }, [x, y]);
}

test.beforeEach(async ({ page }) => {
    await page.goto('/');
});

for (const { tool, file, extra } of FLOWS) {
    test(`${tool}: finds 7 nodes and 7 arrows, and clicking a label selects its node`, async ({ page }) => {
        await loadSvg(page, file);
        const ids = await detectedIds(page);
        expect(ids.filter((id) => id.startsWith('arrow-'))).toHaveLength(7);
        expect(ids.filter((id) => id.startsWith('shape-'))).toHaveLength(7 + extra);

        for (const name of NODES) await clickText(page, name.split(/[ ?]/)[0]);
        expect((await listedNames(page)).map((n) => n.replace(' ?', '?'))).toEqual(NODES);

        const lottie = await exportLottie(page);
        expect(lottie.layers.filter((l) => l.ty === 4)).toHaveLength(7);
    });
}

for (const tool of ['mermaid-12', 'mermaid-13', 'd2', 'drawio', 'graphviz', 'plantuml']) {
    test(`nested, ${tool}: finds 2 containers, 4 nodes and 4 arrows; inner nodes win`, async ({ page }) => {
        await loadSvg(page, fixture(`nested-${tool}.svg`));
        const ids = await detectedIds(page);
        expect(ids.filter((id) => id.startsWith('arrow-'))).toHaveLength(4);
        expect(ids.filter((id) => id.startsWith('shape-'))).toHaveLength(6);

        const names = ['Web UI', 'Job Queue', 'Front End', 'Back End'];
        for (const text of names) await clickText(page, text);
        expect(await listedNames(page)).toEqual(names);
    });
}

// Larger draw.io diagrams: every name must be selectable by clicking its text
const DRAWIO = [
    {
        file: 'deep-drawio.svg', what: 'boxes nested five levels deep', arrows: 6,
        names: ['Cloud', 'Region East', 'Main Network', 'Public Subnet', 'Private Subnet', 'Web Gateway',
            'Login Service', 'Orders API', 'Orders Store', 'Monitoring', 'Metrics', 'Log Search', 'Alerts']
    },
    {
        file: 'layers-drawio.svg', what: 'shapes, arrows and notes on separate layers', arrows: 6,
        names: ['Browser', 'Edge Cache', 'Load Balancer', 'App One', 'App Two', 'Session Cache', 'Database',
            'Autoscaling', 'Check expiry time'],
        hidden: 'Retired Server'
    },
    {
        file: 'tiers-drawio.svg', what: 'stacked tiers with sideways titles', arrows: 9,
        names: ['Interface', 'Web Page', 'Phone App', 'Admin Panel', 'Services', 'Accounts', 'Billing',
            'Shipping', 'Events', 'Event Bus', 'Storage', 'User Data', 'Invoices', 'File Archive']
    }
];

for (const { file, what, arrows, names, hidden } of DRAWIO) {
    test(`draw.io: ${what}`, async ({ page }) => {
        await loadSvg(page, fixture(file));
        const ids = await detectedIds(page);
        expect(ids.filter((id) => id.startsWith('arrow-'))).toHaveLength(arrows);
        expect(ids.filter((id) => id.startsWith('shape-'))).toHaveLength(names.length);

        for (const name of names) await clickText(page, name);
        expect(await listedNames(page)).toEqual(names);
        if (hidden) await expect(page.locator('#svg-container')).not.toContainText(hidden);
    });
}

test('sequence diagram: each message is separate', async ({ page }) => {
    await loadSvg(page, fixture('sequence-mermaid-13.svg'));
    const ids = await detectedIds(page);
    // 2 messages + 2 lifelines; both participants are drawn at the top and the bottom
    expect(ids.filter((id) => id.startsWith('arrow-'))).toHaveLength(4);
    expect(ids.filter((id) => id.startsWith('shape-'))).toHaveLength(4);
});

test.describe('nested boxes', () => {
    test.beforeEach(({ page }) => loadSvg(page, fixture('nested-boxes.svg')));

    test('tiny shapes are ignored', async ({ page }) => {
        expect(await detectedIds(page)).toEqual(['shape-1', 'shape-2', 'arrow-1']);
    });

    test('an unfilled inner box, the outer box and a line are each clickable', async ({ page }) => {
        await clickSvgPoint(page, 70, 70);
        await clickSvgPoint(page, 200, 30);
        await clickSvgPoint(page, 250, 200);
        expect(await listedNames(page)).toEqual(['constructor', 'shape-1', 'arrow-1']);
    });

    test('dragging to pan does not select anything', async ({ page }) => {
        await page.locator('#actual-btn').click();
        const [x, y] = await toScreen(page, 120, 100);
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x + 30, y + 10, { steps: 3 });
        await page.mouse.up();
        expect(await listedNames(page)).toEqual([]);
    });
});

test('nodes in a very large diagram are not mistaken for tiny details', async ({ page }) => {
    let nodes = '';
    for (let i = 0; i < 500; i++) {
        nodes += `<rect x="${(i % 50) * 200}" y="${Math.floor(i / 50) * 200}" width="100" height="50"/>`;
    }
    await loadSvg(page, {
        name: 'large.svg',
        mimeType: 'image/svg+xml',
        buffer: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10000 2000">${nodes}</svg>`)
    });
    expect(await detectedIds(page)).toHaveLength(500);
});
