/**
 * Golden tests: everything detected in a real export must match the reviewed
 * record in e2e/golden/. After an intended change, run
 *
 *     npm run test:e2e:update-golden
 *
 * and review the diff of e2e/golden/ before committing it. To see what a record
 * describes, open the test in `npm run test:e2e:watch` and look at its attachment.
 */
import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { test, expect } from '@playwright/test';
import { example, fixture, loadSvg } from './helpers.js';

const FILES = {
    'flow-mermaid-11': example('mmd.svg'),
    ...Object.fromEntries([
        'flow-mermaid-12', 'flow-mermaid-13', 'flow-beautiful-mermaid', 'flow-excalidraw',
        'flow-d2', 'flow-drawio', 'flow-graphviz', 'flow-plantuml',
        'nested-mermaid-12', 'nested-mermaid-13',
        'nested-d2', 'nested-drawio', 'nested-graphviz', 'nested-plantuml',
        'sequence-mermaid-13',
        'deep-drawio', 'layers-drawio', 'tiers-drawio'
    ].map((name) => [name, fixture(`${name}.svg`)]))
};

const goldenPath = (name) => fileURLToPath(new URL(`./golden/${name}.json`, import.meta.url));

/** One item per line, so that a diff reads as "this item changed" */
const serialize = ({ size, items }) =>
    `{\n  "size": ${JSON.stringify(size)},\n  "items": [\n${items.map((i) => `    ${JSON.stringify(i)}`).join(',\n')}\n  ]\n}\n`;

function detect(page) {
    return page.evaluate(async () => {
        const { detectElements, parseViewBox } = await import('/detectors/index.js');
        const svg = document.querySelector('#svg-container svg');
        const rect = svg.getBoundingClientRect();
        const { width, height } = parseViewBox(svg, rect);
        const items = Object.values(detectElements(svg, rect));
        for (const { element, type } of items) {
            element.style.outline = `2px solid ${type === 'arrow' ? 'red' : 'green'}`;
        }
        return {
            size: [width, height].map(Math.round),
            items: items.map((i) => ({
                id: i.id, label: i.label, box: [i.x, i.y, i.width, i.height].map(Math.round)
            }))
        };
    });
}

// Diagrams shrink to fit the window, which must not change what is found in them
const WINDOWS = { '': { width: 1280, height: 720 }, ' in a small window': { width: 480, height: 700 } };

for (const [window, viewport] of Object.entries(WINDOWS)) for (const [name, file] of Object.entries(FILES)) {
    test(`golden: ${name}${window}`, async ({ page }, testInfo) => {
        await page.setViewportSize(viewport);
        await page.goto('/');
        await loadSvg(page, file);
        const actual = await detect(page);
        await testInfo.attach('detected', {
            body: await page.locator('#svg-container').screenshot(),
            contentType: 'image/png'
        });

        if (process.env.UPDATE_GOLDEN) {
            if (window) return;
            await writeFile(goldenPath(name), serialize(actual));
            return;
        }
        expect(existsSync(goldenPath(name)), 'No golden file; see the top of golden.spec.js').toBe(true);
        const golden = JSON.parse(await readFile(goldenPath(name), 'utf8'));

        const names = ({ items }) => items.map((i) => `${i.id}: ${i.label}`);
        expect(names(actual)).toEqual(names(golden));
        expect(actual.size).toEqual(golden.size);

        // Fonts differ between machines, which moves boxes that include text slightly
        const tolerance = Math.max(3, Math.max(...golden.size) * 0.015);
        const moved = actual.items.filter((item, i) =>
            item.box.some((v, k) => Math.abs(v - golden.items[i].box[k]) > tolerance));
        expect(moved, `Boxes further than ${tolerance.toFixed(1)} from the golden file`).toEqual([]);
    });
}
