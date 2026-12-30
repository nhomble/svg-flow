/**
 * svg-flow - SVG Flow Animator
 * Main application module
 * @module app
 */

import { detectElements, elementAtClick, parseViewBox } from './detectors/index.js';
import { blendColors, PATH_COLORS } from './lib/colors.js';
import { generateLottie, downloadLottie, getElementIdAtStep } from './lib/lottie.js';

// =============================================================================
// State
// =============================================================================

/** @type {string|null} Base64-encoded original SVG for Lottie export */
let svgBase64Clean = null;

/** @type {Object.<string, ElementInfo>} Map of element ID to element info */
let svgElements = {};

/** @type {boolean} Whether animation preview is running */
let isAnimating = false;

/** @type {number|null} Currently scheduled animation timer ID */
let animationTimer = null;

/**
 * Animation path
 * @typedef {Object} AnimationPath
 * @property {number} id - Unique path identifier
 * @property {string} color - Hex color for this path
 * @property {string[]} elements - Element IDs in animation order
 */

/** @type {AnimationPath[]} All animation paths */
let paths = [{ id: 1, color: PATH_COLORS[0], elements: [] }];

/** @type {number} Currently selected path ID */
let activePathId = 1;

/** @type {number} Next path ID to assign */
let nextPathId = 2;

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
const stepDurationInput = document.getElementById('step-duration');
const elementInfo = document.getElementById('element-info');
const fitBtn = document.getElementById('fit-btn');
const actualBtn = document.getElementById('actual-btn');
const loadNewBtn = document.getElementById('load-new-btn');

const STEP_DURATION_DEFAULT_MS = 500;
const STEP_DURATION_MIN_MS = 100;
const STEP_DURATION_MAX_MS = 3000;

/**
 * Read and clamp the step duration input's value, guarding against
 * NaN/empty/out-of-range values a user can type past the HTML min/max hints.
 * @returns {number}
 */
function getStepMs() {
    const parsed = parseInt(stepDurationInput.value, 10);
    if (Number.isNaN(parsed)) return STEP_DURATION_DEFAULT_MS;
    return Math.min(STEP_DURATION_MAX_MS, Math.max(STEP_DURATION_MIN_MS, parsed));
}

// =============================================================================
// Path Management
// =============================================================================

/**
 * Get the currently active animation path
 * @returns {AnimationPath|undefined}
 */
function getActivePath() {
    return paths.find(p => p.id === activePathId);
}

/**
 * Get the next color from the palette for a new path
 * @returns {string} Hex color
 */
function getNextColor() {
    return PATH_COLORS[(nextPathId - 1) % PATH_COLORS.length];
}

/**
 * Toggle an element's presence in the active path
 * @param {string} id - Element ID
 */
function toggleElement(id) {
    const path = getActivePath();
    if (!path) return;

    const idx = path.elements.indexOf(id);
    if (idx >= 0) {
        path.elements.splice(idx, 1);
    } else {
        path.elements.push(id);
    }
    updatePath();
}

/**
 * Remove an element from the active path by index
 * @param {number} idx - Index in the path's element array
 */
function removeFromPath(idx) {
    const path = getActivePath();
    if (path) {
        path.elements.splice(idx, 1);
        updatePath();
    }
}

/**
 * Fork a new path starting from an element in the current path
 * @param {number} idx - Index of the element to fork from
 */
function forkFromElement(idx) {
    const path = getActivePath();
    if (!path) return;

    const elementId = path.elements[idx];
    const newColor = getNextColor();

    const newPath = {
        id: nextPathId++,
        color: newColor,
        elements: [elementId]
    };
    paths.push(newPath);

    activePathId = newPath.id;
    renderPathTabs();
    updatePath();
}

/**
 * Add a new empty animation path
 */
function addNewPath() {
    const newColor = getNextColor();
    const newPath = {
        id: nextPathId++,
        color: newColor,
        elements: []
    };
    paths.push(newPath);
    activePathId = newPath.id;
    renderPathTabs();
    updatePath();
}

/**
 * Delete an animation path
 * @param {number} pathId - ID of path to delete
 */
function deletePath(pathId) {
    if (paths.length <= 1) return;

    paths = paths.filter(p => p.id !== pathId);

    if (activePathId === pathId) {
        activePathId = paths[0].id;
    }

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
    const path = getActivePath();
    const elements = path ? path.elements : [];
    const pathColor = path ? path.color : '#6c63ff';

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
            forkFromElement(i);
        });
        li.appendChild(forkBtn);

        const removeBtn = document.createElement('button');
        removeBtn.className = 'remove';
        removeBtn.textContent = '×';
        removeBtn.addEventListener('click', () => {
            if (isAnimating) return;
            removeFromPath(i);
        });
        li.appendChild(removeBtn);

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
            const isInActivePath = getActivePath()?.elements.includes(id);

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
    pathTabs.innerHTML = paths.map(p => `
        <div class="path-tab ${p.id === activePathId ? 'active' : ''}" data-path-id="${p.id}">
            <span class="color-dot" style="background: ${p.color}"></span>
            <span>Path ${p.id}</span>
            ${paths.length > 1 ? `<button class="delete-path" data-path-id="${p.id}">×</button>` : ''}
        </div>
    `).join('') + `<button id="add-path-btn">+</button>`;

    // Tab click handlers
    pathTabs.querySelectorAll('.path-tab').forEach(tab => {
        tab.addEventListener('click', (e) => {
            if (isAnimating) return;
            if (e.target.classList.contains('delete-path')) return;
            activePathId = parseInt(tab.dataset.pathId);
            renderPathTabs();
            updatePath();
        });
    });

    // Delete button handlers
    pathTabs.querySelectorAll('.delete-path').forEach(btn => {
        btn.addEventListener('click', (e) => {
            if (isAnimating) return;
            e.stopPropagation();
            deletePath(parseInt(btn.dataset.pathId));
        });
    });

    // Add path button handler
    const addBtn = pathTabs.querySelector('#add-path-btn');
    if (addBtn) {
        addBtn.addEventListener('click', () => {
            if (isAnimating) return;
            addNewPath();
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
        if (child.tagName && child.tagName.toLowerCase() === 'script') {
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
 * Tidy SVG source copied from a web page or editor so it parses as a standalone file.
 * Inline SVG in HTML may omit namespaces that XML requires.
 * @param {string} source - Pasted text
 * @returns {string} SVG source
 */
function normalizePastedSvg(source) {
    return source.trim().replace(/<svg\b[^>]*>/i, (tag) => {
        let namespaces = '';
        if (!/\sxmlns\s*=/.test(tag)) namespaces += ' xmlns="http://www.w3.org/2000/svg"';
        if (!/\sxmlns:xlink\s*=/.test(tag)) namespaces += ' xmlns:xlink="http://www.w3.org/1999/xlink"';
        return tag.slice(0, 4) + namespaces + tag.slice(4);
    });
}

/**
 * Parse SVG source and initialize the workspace
 * @param {string} svgContent - SVG source code
 */
function loadSVGSource(svgContent) {
    const parsedDoc = new DOMParser().parseFromString(svgContent, 'image/svg+xml');
    if (parsedDoc.querySelector('parsererror')) {
        console.error('Failed to parse SVG file: invalid XML');
        alert('Failed to load SVG. It appears to be invalid.');
        return;
    }

    const parsedRoot = parsedDoc.documentElement;
    if (parsedRoot.tagName.toLowerCase() !== 'svg') {
        console.error('Failed to parse SVG file: no svg root element');
        alert('This does not contain a valid SVG.');
        return;
    }

    // Keep the original for export, but only once the file is known to be valid:
    // a rejected file must not replace the diagram that is still on screen
    svgBase64Clean = btoa(unescape(encodeURIComponent(svgContent)));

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

    // Reset paths
    paths = [{ id: 1, color: PATH_COLORS[0], elements: [] }];
    activePathId = 1;
    nextPathId = 2;
    renderPathTabs();
    updatePath();
}

// =============================================================================
// Preview Animation
// =============================================================================

/**
 * Start the animation preview
 */
function startPreview() {
    if (isAnimating) return;

    const animatablePaths = paths.filter(p => p.elements.length >= 1);
    if (animatablePaths.length === 0) return;

    isAnimating = true;
    svgPanel.classList.add('previewing');
    previewOverlay.classList.add('active');

    // Clear selected highlights
    svgContainer.querySelectorAll('.selected').forEach(el => {
        el.classList.remove('selected');
        el.style.outline = '';
    });

    const stepMs = getStepMs();
    let step = 0;

    function animateStep() {
        // Clear previous highlights
        svgContainer.querySelectorAll('.animated-highlight').forEach(el => {
            el.classList.remove('animated-highlight');
            el.style.outline = '';
        });

        // Collect currently active elements and their colors
        const activeElements = {};
        animatablePaths.forEach(path => {
            const elementId = getElementIdAtStep(path.elements, step);
            if (elementId === undefined) return;
            if (!activeElements[elementId]) activeElements[elementId] = [];
            activeElements[elementId].push(path.color);
        });

        // Apply blended highlights
        Object.entries(activeElements).forEach(([id, colors]) => {
            const elInfo = svgElements[id];
            if (elInfo) {
                const blendedColor = blendColors(colors);
                elInfo.element.classList.add('animated-highlight');
                elInfo.element.style.outline = `4px solid ${blendedColor}`;
                elInfo.element.style.outlineOffset = '3px';
            }
        });

        // Advance to next step
        step++;

        if (isAnimating) {
            animationTimer = setTimeout(animateStep, stepMs);
        }
    }

    animateStep();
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
        const lottieData = await generateLottie({
            stepMs: getStepMs(),
            fps: 30,
            width,
            height,
            svgBase64: svgBase64Clean,
            paths,
            elements: svgElements
        });

        downloadLottie(lottieData);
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
    stopPreview();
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
    if (isAnimating || dragged) return;
    const hit = elementAtClick(e, Object.values(svgElements));
    if (hit) toggleElement(hit.id);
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
clearPathBtn.addEventListener('click', () => {
    if (isAnimating) return;
    const path = getActivePath();
    if (path) {
        path.elements = [];
        updatePath();
    }
});

// Preview controls
previewBtn.addEventListener('click', startPreview);
stopBtn.addEventListener('click', stopPreview);

// Download
downloadBtn.addEventListener('click', handleDownload);
