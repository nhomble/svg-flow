/**
 * svg-flow - SVG Flow Animator
 * Main application module
 * @module app
 */

import { detectElements, elementAtClick, parseViewBox } from './detectors/index.js';
import { blendColors } from './lib/colors.js';
import { svgToPng, downloadLottie } from './browser/export.js';
import { generateLottie } from './lib/lottie.js';
import {
    createPaths, getActivePath, addPath, forkPath, deletePath,
    selectPath, toggleElement, removeElementAt, clearActivePath,
    getHold, setHold, setRepeat, setTotalMs
} from './lib/paths.js';
import { buildTimeline, litMs, timelineAt } from './lib/timeline.js';

// =============================================================================
// State
// =============================================================================

/** @type {string|null} Original SVG source, for export */
let svgSource = null;

/** @type {Object.<string, ElementInfo>} Map of element ID to element info */
let svgElements = {};

/** @type {boolean} Whether animation preview is running */
let isAnimating = false;

/** @type {number|null} Currently scheduled animation timer ID */
let animationTimer = null;

/** @type {import('./lib/paths.js').PathState} Animation paths; change only through setPaths */
let pathState = createPaths();

// Pan state
let isPanning = false;
let dragged = false; // the current press moved, so its click ends a pan
let panStart = { x: 0, y: 0 };
let scrollStart = { x: 0, y: 0 };

// =============================================================================
// DOM References
// =============================================================================

const dropzone = document.getElementById('dropzone');
const fileInput = document.getElementById('file-input');
const workspace = document.getElementById('workspace');
const svgContainer = document.getElementById('svg-container');
const svgPanel = document.getElementById('svg-panel');
const pathTabs = document.getElementById('path-tabs');
const pathList = document.getElementById('path-list');
const previewOverlay = document.getElementById('preview-overlay');
const previewBtn = document.getElementById('preview-btn');
const downloadBtn = document.getElementById('download-btn');
const stopBtn = document.getElementById('stop-btn');
const clearPathBtn = document.getElementById('clear-path');
const repeatInput = document.getElementById('path-repeat');
const totalTimeInput = document.getElementById('total-time');
const elementInfo = document.getElementById('element-info');
const fitBtn = document.getElementById('fit-btn');
const actualBtn = document.getElementById('actual-btn');
const loadNewBtn = document.getElementById('load-new-btn');

// =============================================================================
// Path Management
// =============================================================================

/**
 * Replace the animation paths and redraw everything that shows them
 * @param {import('./lib/paths.js').PathState} next
 */
function setPaths(next) {
    pathState = next;
    renderPathTabs();
    updatePath();
}

// =============================================================================
// UI Updates
// =============================================================================

/**
 * Update the path list UI and SVG highlights
 */
function updatePath() {
    const { paths, totalMs } = pathState;
    const activePath = getActivePath(pathState);
    const { elements, color: pathColor } = activePath;
    repeatInput.value = activePath.repeat;
    totalTimeInput.value = totalMs / 1000;

    // Update list with fork buttons
    pathList.innerHTML = '';
    elements.forEach((id, i) => {
        const li = document.createElement('li');

        const num = document.createElement('span');
        num.className = 'num';
        num.style.background = pathColor;
        num.textContent = i + 1;
        li.appendChild(num);

        const name = document.createElement('span');
        name.className = 'name';
        const label = svgElements[id]?.label ?? id;
        name.setAttribute('title', label);
        name.textContent = label;
        li.appendChild(name);

        const forkBtn = document.createElement('button');
        forkBtn.className = 'fork';
        forkBtn.title = 'Fork new path from here';
        forkBtn.textContent = 'fork';
        forkBtn.addEventListener('click', () => {
            if (isAnimating) return;
            setPaths(forkPath(pathState, i));
        });
        const removeBtn = document.createElement('button');
        removeBtn.className = 'remove';
        removeBtn.textContent = '×';
        removeBtn.addEventListener('click', () => {
            if (isAnimating) return;
            setPaths(removeElementAt(pathState, i));
        });
        li.appendChild(removeBtn);

        const timing = document.createElement('div');
        timing.className = 'timing';
        const hold = getHold(activePath, id);
        const holdButton = (text, title, change) => {
            const button = document.createElement('button');
            button.textContent = text;
            button.title = title;
            button.setAttribute('aria-label', `${title}: ${label}`);
            button.disabled = hold + change < 1;
            button.addEventListener('click', () => {
                if (isAnimating) return;
                setPaths(setHold(pathState, id, hold + change));
            });
            return button;
        };
        const holdText = document.createElement('span');
        holdText.className = 'hold';
        holdText.textContent = `×${hold}`;
        const seconds = document.createElement('span');
        seconds.className = 'seconds';
        seconds.textContent = `${Number((litMs(activePath, id, totalMs) / 1000).toFixed(2))}s`;
        timing.append(
            holdButton('−', 'Hold for less time', -1), holdText, holdButton('+', 'Hold for longer', 1), seconds, forkBtn
        );
        li.appendChild(timing);

        pathList.appendChild(li);
    });

    // Clear existing highlights
    svgContainer.querySelectorAll('.selected').forEach(el => {
        el.classList.remove('selected');
        el.style.outline = '';
    });

    // Collect all elements across all paths and their colors
    const elementColors = {};
    paths.forEach(p => {
        p.elements.forEach(id => {
            if (!elementColors[id]) elementColors[id] = [];
            elementColors[id].push(p.color);
        });
    });

    // Apply blended colors to elements
    Object.entries(elementColors).forEach(([id, colors]) => {
        const elInfo = svgElements[id];
        if (elInfo) {
            const blendedColor = blendColors(colors);
            const isInActivePath = elements.includes(id);

            elInfo.element.classList.add('selected');
            const width = isInActivePath ? '3px' : '2px';
            elInfo.element.style.outline = `${width} solid ${blendedColor}`;
            elInfo.element.style.outlineOffset = '2px';
        }
    });

    // Enable/disable buttons
    const canAnimate = paths.some(p => p.elements.length >= 2);
    previewBtn.disabled = !canAnimate;
    downloadBtn.disabled = !canAnimate;
}

/**
 * Render the path tabs UI
 */
function renderPathTabs() {
    const { paths, activeId } = pathState;
    pathTabs.innerHTML = paths.map(p => `
        <div class="path-tab ${p.id === activeId ? 'active' : ''}" data-path-id="${p.id}">
            <span class="color-dot" style="background: ${p.color}"></span>
            <span>Path ${p.id}</span>
            ${p.repeat > 1 ? `<span class="path-repeat">×${p.repeat}</span>` : ''}
            ${paths.length > 1 ? `<button class="delete-path" data-path-id="${p.id}">×</button>` : ''}
        </div>
    `).join('') + `<button id="add-path-btn">+</button>`;

    // Tab click handlers
    pathTabs.querySelectorAll('.path-tab').forEach(tab => {
        tab.addEventListener('click', (e) => {
            if (isAnimating) return;
            if (e.target.classList.contains('delete-path')) return;
            setPaths(selectPath(pathState, parseInt(tab.dataset.pathId)));
        });
    });

    // Delete button handlers
    pathTabs.querySelectorAll('.delete-path').forEach(btn => {
        btn.addEventListener('click', (e) => {
            if (isAnimating) return;
            e.stopPropagation();
            setPaths(deletePath(pathState, parseInt(btn.dataset.pathId)));
        });
    });

    // Add path button handler
    const addBtn = pathTabs.querySelector('#add-path-btn');
    if (addBtn) {
        addBtn.addEventListener('click', () => {
            if (isAnimating) return;
            setPaths(addPath(pathState));
        });
    }
}

/**
 * Update the element info display
 */
function updateInfo() {
    const count = Object.keys(svgElements).length;
    elementInfo.innerHTML = `Found <strong>${count}</strong> clickable elements`;
}

// =============================================================================
// SVG Loading
// =============================================================================

/** Elements that run code, load other pages or navigate away from this one */
const ACTIVE_ELEMENTS = new Set([
    'script', 'meta', 'base', 'link', 'iframe', 'frame', 'object', 'embed', 'form'
]);

/**
 * Recursively strip script elements, event-handler attributes, and
 * javascript: URIs from a parsed SVG document before it is inserted into the DOM.
 * @param {Element} node - Root element to sanitize
 */
function sanitizeSvgNode(node) {
    for (const attr of Array.from(node.attributes || [])) {
        const name = attr.name.toLowerCase();
        if (name.startsWith('on')) {
            node.removeAttribute(attr.name);
        } else if ((name === 'href' || name === 'xlink:href') && /^\s*javascript:/i.test(attr.value)) {
            node.removeAttribute(attr.name);
        }
    }

    const children = Array.from(node.children || []);
    for (const child of children) {
        if (ACTIVE_ELEMENTS.has(child.localName.toLowerCase())) {
            child.remove();
            continue;
        }
        sanitizeSvgNode(child);
    }
}

/**
 * Scope embedded <style> selectors to #svg-container so uploaded SVG CSS
 * (e.g. Mermaid's own styling) can't leak out and affect the rest of the page.
 * Stripping <style> entirely isn't viable since Mermaid relies on it for rendering.
 * @param {Element} root - Element to search for <style> tags within (must already be attached to the document so .sheet is populated)
 */
function scopeEmbeddedStyles(root) {
    const styleEls = root.querySelectorAll('style');
    for (const styleEl of styleEls) {
        let sheet;
        try {
            sheet = styleEl.sheet;
        } catch (e) {
            continue;
        }
        if (!sheet || !sheet.cssRules) {
            continue;
        }
        try {
            for (const rule of sheet.cssRules) {
                if (rule.type === CSSRule.STYLE_RULE && rule.selectorText) {
                    rule.selectorText = rule.selectorText
                        .split(',')
                        .map((selector) => `#svg-container ${selector.trim()}`)
                        .join(', ');
                }
            }
            styleEl.textContent = Array.from(sheet.cssRules).map((rule) => rule.cssText).join('\n');
        } catch (e) {
            continue;
        }
    }
}

/**
 * Load an SVG file and initialize the workspace
 * @param {File} file - SVG file to load
 */
function loadSVG(file) {
    const reader = new FileReader();
    reader.onload = (e) => loadSVGSource(e.target.result);
    reader.readAsText(file);
}

/**
 * Parse SVG source strictly, as a browser does for an .svg file
 * @param {string} source
 * @returns {SVGSVGElement|null} The root, or null if this is not a valid SVG file
 */
function parseSvgFile(source) {
    const root = new DOMParser().parseFromString(source, 'image/svg+xml').documentElement;
    return root instanceof SVGSVGElement && !root.querySelector('parsererror') ? root : null;
}

/**
 * Turn SVG copied from a web page into a valid file. Inline SVG follows HTML rules, so
 * it may lack namespaces, contain <br> or &nbsp;, or have other HTML around it.
 * @param {string} source - Pasted text
 * @returns {string} SVG source
 */
function normalizePastedSvg(source) {
    const trimmed = source.trim();
    // Without a closing tag it was cut off: better to say so than to load half a diagram
    if (parseSvgFile(trimmed) || !/<\/svg\s*>/i.test(trimmed)) return trimmed;
    const svg = new DOMParser().parseFromString(trimmed, 'text/html').querySelector('svg');
    return svg ? new XMLSerializer().serializeToString(svg) : trimmed;
}

/**
 * Parse SVG source and initialize the workspace
 * @param {string} svgContent - SVG source code
 */
function loadSVGSource(svgContent) {
    const parsedRoot = parseSvgFile(svgContent);
    if (!parsedRoot) {
        alert('Failed to load SVG. It appears to be invalid.');
        return;
    }
    stopPreview();

    // Keep the original for export, but only once the file is known to be valid:
    // a rejected file must not replace the diagram that is still on screen
    svgSource = svgContent;

    sanitizeSvgNode(parsedRoot);
    svgContainer.replaceChildren(parsedRoot);
    scopeEmbeddedStyles(svgContainer);

    const svg = svgContainer.querySelector('svg');

    // Wait for render to get accurate bounding boxes
    requestAnimationFrame(() => {
        const svgRect = svg.getBoundingClientRect();

        svgElements = detectElements(svg, svgRect);

        Object.values(svgElements).forEach(({ element, textElements }) => {
            [element, ...textElements].forEach(el => { el.style.cursor = 'pointer'; });
        });

        updateInfo();
    });

    // Show workspace
    dropzone.style.display = 'none';
    workspace.classList.add('active');

    setPaths(createPaths(pathState.totalMs));
}

// =============================================================================
// Preview Animation
// =============================================================================

/**
 * Start the animation preview
 */
function startPreview() {
    if (isAnimating) return;

    const timeline = buildTimeline(pathState.paths, pathState.totalMs);
    if (timeline.durationMs === 0) return;

    isAnimating = true;
    svgPanel.classList.add('previewing');
    previewOverlay.classList.add('active');
    repeatInput.disabled = totalTimeInput.disabled = true;

    // Clear selected highlights
    svgContainer.querySelectorAll('.selected').forEach(el => {
        el.classList.remove('selected');
        el.style.outline = '';
    });

    const startedAt = performance.now();

    function animate() {
        const elapsedMs = performance.now() - startedAt;
        const { highlights, nextChangeMs } = timelineAt(timeline, elapsedMs);

        // Clear previous highlights
        svgContainer.querySelectorAll('.animated-highlight').forEach(el => {
            el.classList.remove('animated-highlight');
            el.style.outline = '';
        });

        for (const { id, color } of highlights) {
            const elInfo = svgElements[id];
            if (!elInfo) continue;
            elInfo.element.classList.add('animated-highlight');
            elInfo.element.style.outline = `4px solid ${color}`;
            elInfo.element.style.outlineOffset = '3px';
        }

        // Timers run a little late; measuring from the start keeps that from adding up
        animationTimer = setTimeout(animate, Math.ceil(nextChangeMs - elapsedMs));
    }

    animate();
}

/**
 * Stop the animation preview
 */
function stopPreview() {
    isAnimating = false;

    if (animationTimer !== null) {
        clearTimeout(animationTimer);
        animationTimer = null;
    }

    svgPanel.classList.remove('previewing');
    previewOverlay.classList.remove('active');
    repeatInput.disabled = totalTimeInput.disabled = false;

    svgContainer.querySelectorAll('.animated-highlight').forEach(el => {
        el.classList.remove('animated-highlight');
        el.style.outline = '';
    });
    updatePath();
}

// =============================================================================
// Lottie Export
// =============================================================================

/**
 * Get SVG viewBox dimensions
 * @param {SVGElement} svg - SVG element
 * @returns {{width: number, height: number}}
 */
function getSvgDimensions(svg) {
    const { width, height } = parseViewBox(svg, svg.getBoundingClientRect());
    return { width, height };
}

/**
 * Handle Lottie download
 */
async function handleDownload() {
    const svg = svgContainer.querySelector('svg');
    const { width, height } = getSvgDimensions(svg);

    downloadBtn.disabled = true;
    downloadBtn.textContent = 'Converting...';

    try {
        const background = await svgToPng(svgSource, Math.round(width), Math.round(height));
        downloadLottie(generateLottie({
            fps: 30,
            width,
            height,
            background,
            paths: pathState.paths,
            totalMs: pathState.totalMs,
            elements: svgElements
        }));
    } catch (err) {
        console.error('Lottie generation failed:', err);
        alert('Failed to generate Lottie file. See console for details.');
    } finally {
        downloadBtn.disabled = false;
        downloadBtn.textContent = 'Download Lottie';
    }
}

// =============================================================================
// Event Handlers
// =============================================================================

// File handling
dropzone.addEventListener('click', () => fileInput.click());
dropzone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropzone.classList.add('dragover');
});
dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
dropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropzone.classList.remove('dragover');
    const file = e.dataTransfer.files[0];
    if (file && file.name.toLowerCase().endsWith('.svg')) loadSVG(file);
});
fileInput.addEventListener('change', (e) => {
    if (e.target.files[0]) loadSVG(e.target.files[0]);
});

// View toggle
// Paste SVG source code, or a copied SVG file, anywhere on the page
document.addEventListener('paste', (e) => {
    if (e.target.closest?.('input, textarea')) return;
    const file = e.clipboardData.files[0];
    const text = e.clipboardData.getData('text/plain');
    if (!text.trim() && !file) return;
    e.preventDefault();
    if (/<svg\b/i.test(text)) {
        loadSVGSource(normalizePastedSvg(text));
    } else if (file && (file.type === 'image/svg+xml' || /\.svg$/i.test(file.name))) {
        loadSVG(file);
    } else {
        alert('Clipboard does not contain SVG code.');
    }
});

fitBtn.addEventListener('click', () => {
    svgContainer.classList.remove('actual-size');
    svgContainer.classList.add('fit-view');
    fitBtn.classList.add('active');
    actualBtn.classList.remove('active');
});
actualBtn.addEventListener('click', () => {
    svgContainer.classList.remove('fit-view');
    svgContainer.classList.add('actual-size');
    actualBtn.classList.add('active');
    fitBtn.classList.remove('active');
});
loadNewBtn.addEventListener('click', () => {
    if (isAnimating) return;
    fileInput.click();
});

// Select the clicked element. One handler for the whole diagram, because a label
// is often drawn next to its shape rather than inside it.
svgContainer.addEventListener('click', (e) => {
    e.preventDefault(); // links in a diagram must not leave the page
    if (isAnimating || dragged) return;
    const hit = elementAtClick(e, Object.values(svgElements));
    if (hit) setPaths(toggleElement(pathState, hit.id));
});

// Pan functionality
svgContainer.addEventListener('mousedown', (e) => {
    dragged = false;
    if (e.button === 1 || (e.button === 0 && !e.target.closest('[data-svgflow-id]'))) {
        isPanning = true;
        svgContainer.classList.add('panning');
        panStart = { x: e.clientX, y: e.clientY };
        scrollStart = { x: svgContainer.scrollLeft, y: svgContainer.scrollTop };
        e.preventDefault();
    }
});
document.addEventListener('mousemove', (e) => {
    if (!isPanning) return;
    if (Math.hypot(e.clientX - panStart.x, e.clientY - panStart.y) > 4) dragged = true;
    svgContainer.scrollLeft = scrollStart.x - (e.clientX - panStart.x);
    svgContainer.scrollTop = scrollStart.y - (e.clientY - panStart.y);
});
document.addEventListener('mouseup', () => {
    isPanning = false;
    svgContainer.classList.remove('panning');
});

// Path controls
repeatInput.addEventListener('change', () => {
    setPaths(setRepeat(pathState, repeatInput.valueAsNumber));
});
totalTimeInput.addEventListener('change', () => {
    setPaths(setTotalMs(pathState, totalTimeInput.valueAsNumber * 1000));
});

clearPathBtn.addEventListener('click', () => {
    if (isAnimating) return;
    setPaths(clearActivePath(pathState));
});

// Preview controls
previewBtn.addEventListener('click', startPreview);
stopBtn.addEventListener('click', stopPreview);

// Download
downloadBtn.addEventListener('click', handleDownload);
