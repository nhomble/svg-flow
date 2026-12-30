/**
 * Finds the clickable things in any SVG from what is drawn, not from how a
 * particular tool names its output. Everything here works on bounding boxes.
 */

const DRAWN = 'rect, circle, ellipse, polygon, path, line, polyline, image, use';
const NOT_RENDERED = 'defs, mask, marker, clipPath, symbol, pattern';
const TEXT = 'text, foreignObject';

/**
 * Smallest longest-side worth clicking: a fraction of the diagram, or of a typical
 * larger shape in it if that is less, so that nodes in a huge diagram still count.
 */
const MIN_OF_DIAGRAM = 0.02;
const MIN_OF_TYPICAL_SHAPE = 0.15;
/** Overlap above which two boxes are treated as the same box */
const SAME_BOX = 0.8;
/** A piece shorter than this fraction of its arrow is a detail, e.g. the arrowhead */
const ARROW_DETAIL = 0.35;

/**
 * Slack when judging whether two things touch, as a fraction of a typical shape.
 * Not a number of pixels: a diagram that is shrunk to fit must give the same result.
 */
const TOUCHING = 0.04;

const longSide = (r) => Math.max(r.width, r.height);
const shortSide = (r) => Math.min(r.width, r.height);
const area = (r) => r.width * r.height;

function containsPoint(r, x, y) {
  return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
}

/** Intersection over union, padded so that perfectly flat lines still have an area */
function overlap(a, b, slack) {
  const pad = slack * 0.4;
  const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
  const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  if (w < 0 || h < 0) return 0;
  const padded = (r) => (r.width + pad) * (r.height + pad);
  const shared = (w + pad) * (h + pad);
  return shared / (padded(a) + padded(b) - shared);
}

function isPaintVisible(color, opacity) {
  return color !== 'none' && color !== 'transparent'
    && !/^rgba\(.*, 0\)$/.test(color) && parseFloat(opacity) > 0;
}

function hasOutline(s) {
  return isPaintVisible(s.stroke, s.strokeOpacity) && parseFloat(s.strokeWidth) > 0;
}

function isPainted(el) {
  const s = getComputedStyle(el);
  if (s.visibility === 'hidden' || parseFloat(s.opacity) === 0) return false;
  if (el.matches('image, use')) return true;
  return isPaintVisible(s.fill, s.fillOpacity) || hasOutline(s);
}

/** True for a straight line, or an unfilled stroke whose two ends are apart */
function isOpenStroke(el) {
  if (el.matches('line')) return true;
  if (!el.matches('path, polyline')) return false;
  const length = el.getTotalLength();
  const start = el.getPointAtLength(0);
  const end = el.getPointAtLength(length);
  const gap = Math.hypot(end.x - start.x, end.y - start.y);
  // SVG fills paths by default, but a straight line has nothing to fill
  if (gap > 0 && gap > length * 0.99) return true;
  return getComputedStyle(el).fill === 'none' && gap > longSide(el.getBBox()) * 0.25;
}

/** An arrow is made only of open strokes, ignoring small details like its head */
function isArrow(el, rect) {
  const parts = el.matches(DRAWN) ? [el] : [...el.querySelectorAll(DRAWN)];
  return parts
    .filter((p) => !p.closest(NOT_RENDERED) && longSide(p.getBoundingClientRect()) >= longSide(rect) * ARROW_DETAIL)
    .every(isOpenStroke);
}

/** Screen positions of a line's two ends */
function endsOf(line) {
  const toScreen = line.getScreenCTM();
  return [0, line.getTotalLength()]
    .map((at) => line.getPointAtLength(at).matrixTransform(toScreen));
}

function makeRect(left, top, right, bottom) {
  return { left, top, right, bottom, width: right - left, height: bottom - top };
}

/** A plain copy: far faster to compare than a DOMRect, which matters on large diagrams */
function rectOf(el) {
  const r = el.getBoundingClientRect();
  return makeRect(r.left, r.top, r.right, r.bottom);
}

function growRect(r, by) {
  return makeRect(r.left - by, r.top - by, r.right + by, r.bottom + by);
}

function unionRect(a, b) {
  return makeRect(Math.min(a.left, b.left), Math.min(a.top, b.top), Math.max(a.right, b.right), Math.max(a.bottom, b.bottom));
}

/**
 * True for a line drawn from one side of a shape to the other: a cylinder's lid, the
 * divider under a header, or the rest of an outline that is drawn in several strokes.
 */
function completesShape(line, lineRect, shape, slack) {
  // Cheap checks first: this runs for every pair of line and shape
  const box = growRect(shape.drawnRect, slack);
  if (lineRect.left > box.right || lineRect.right < box.left || lineRect.top > box.bottom || lineRect.bottom < box.top) return false;
  if (lineRect.width <= shape.drawnRect.width * 0.9 && lineRect.height <= shape.drawnRect.height * 0.9) return false;
  if (!line.matches('line, path, polyline')) return false;
  if (line.parentElement !== shape.drawn.parentElement && !shape.element.contains(line)) return false;
  const [a, b] = endsOf(line);
  return containsPoint(box, a.x, a.y) && containsPoint(box, b.x, b.y)
    && (Math.abs(a.x - b.x) > shape.drawnRect.width * 0.9
      || Math.abs(a.y - b.y) > shape.drawnRect.height * 0.9);
}

/**
 * Some tools put labels in a box as large as the whole diagram. A group with one of
 * those measures, and would be highlighted, as the whole diagram too.
 */
function hasOversizedLabel(group) {
  return [...group.querySelectorAll('foreignObject')].some((label) =>
    longSide(label.getBoundingClientRect()) > longSide(textRect(label)) * 2);
}

/** Remember the result for each element, as many shapes ask about the same groups */
function oncePerElement(compute) {
  const known = new Map();
  return (el) => {
    if (!known.has(el)) known.set(el, compute(el));
    return known.get(el);
  };
}

/** Everything drawn in a group, with its box */
function measureParts(group) {
  return [...group.querySelectorAll(DRAWN)]
    .filter((part) => !part.closest(NOT_RENDERED))
    .map((part) => ({ part, rect: rectOf(part) }));
}

/** True if everything else drawn in the group retraces the line or sits at one of its ends */
function isOnlyLineIn(parts, line, lineRect, slack) {
  const ends = endsOf(line);
  return parts.every(({ part, rect: r }) => {
    if (part === line) return true;
    if (longSide(r) === 0 || overlap(r, lineRect, slack) > SAME_BOX) return true;
    const near = growRect(r, slack);
    return longSide(r) < longSide(lineRect) * 0.6 && ends.some((p) => containsPoint(near, p.x, p.y));
  });
}

/** True if there is a clear gap between the boxes on all four sides */
function isInset(inner, outer, slack) {
  return inner.left - outer.left > slack && outer.right - inner.right > slack
    && inner.top - outer.top > slack && outer.bottom - inner.bottom > slack;
}

/** True if the group also draws a box around this one, i.e. a container of it */
function holdsLargerBox(parts, el, rect, slack) {
  return parts.some(({ part, rect: r }) => part !== el
    && r.width > rect.width + 2 * slack && r.height > rect.height + 2 * slack);
}

/** Climb to the outermost group that is visually the same box, so labels come along */
function widenToGroup(el, svg, slack, groups) {
  const rect = rectOf(el);
  const isLine = isOpenStroke(el);
  let widest = el;
  for (let g = el.parentElement; g && g !== svg && g.tagName === 'g'; g = g.parentElement) {
    if (groups.hasOversizedLabel(g)) break;
    // A flat line is much thinner than the same line with its arrowhead, so lines
    // are judged by what else is in the group instead of by overlap
    if (isLine ? !isOnlyLineIn(groups.parts(g), el, rect, slack)
      : overlap(rect, groups.rect(g), slack) < SAME_BOX || holdsLargerBox(groups.parts(g), el, rect, slack)) break;
    widest = g;
  }
  return widest;
}

function textNodes(el) {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) if (walker.currentNode.data.trim()) nodes.push(walker.currentNode);
  return nodes;
}

function readText(el) {
  return textNodes(el).map((n) => n.data).join(' ').replace(/\s+/g, ' ').trim();
}

/** Where the letters are, which can be far smaller than the element holding them */
function textRect(el) {
  const rects = textNodes(el).map((node) => {
    const range = document.createRange();
    range.selectNodeContents(node);
    return rectOf(range);
  });
  return rects.length ? rects.reduce(unionRect) : rectOf(el);
}

/** True if the middle part of an arrow runs through a piece of text */
function runsThrough({ drawn, rect }, text, slack) {
  const box = growRect(text, slack);
  if (overlap(rect, box, slack) === 0) return false;
  const toScreen = drawn.getScreenCTM();
  const length = drawn.getTotalLength();
  for (let at = 0.25; at <= 0.75; at += 0.025) {
    const p = drawn.getPointAtLength(length * at).matrixTransform(toScreen);
    if (containsPoint(box, p.x, p.y)) return true;
  }
  return false;
}

/**
 * Give each piece of text to the item it is grouped with, or else to the smallest
 * shape around it or arrow through it.
 */
function attachLabels(svg, items, slack) {
  // A group holding other items is a container: being inside it says little
  const containers = new Set();
  for (const { element } of items) {
    for (let p = element.parentElement; p && p !== svg && !containers.has(p); p = p.parentElement) containers.add(p);
  }
  const leafByElement = new Map(items.filter((i) => !containers.has(i.element)).map((i) => [i.element, i]));
  for (const el of svg.querySelectorAll(TEXT)) {
    const text = readText(el);
    if (!text || el.closest(NOT_RENDERED)) continue;
    const r = textRect(el);
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    const owner = closestItem(el, leafByElement)
      ?? smallest(items.filter((i) => (i.type === 'arrow' ? runsThrough(i, r, slack) : containsPoint(i.rect, x, y))));
    if (!owner) continue;
    owner.label = owner.label ? `${owner.label} ${text}` : text;
    owner.textElements.push(el);
  }
}

/** The item that is, or is around, this element */
function closestItem(el, itemByElement) {
  for (let node = el; node; node = node.parentElement) {
    if (itemByElement.has(node)) return itemByElement.get(node);
  }
  return undefined;
}

function smallest(items) {
  return items.reduce((best, i) => (!best || area(i.rect) < area(best.rect) ? i : best), undefined);
}

/**
 * @param {SVGElement} svg - Attached, rendered SVG
 * @param {DOMRect} svgRect - Bounding rect of the SVG
 * @returns {{element: Element, rect: DOMRect, type: 'shape'|'arrow', label: string, textElements: Element[]}[]}
 */
export function findItems(svg, svgRect) {
  const candidates = [...svg.querySelectorAll(DRAWN)]
    .filter((el) => !el.closest(NOT_RENDERED))
    .map((el) => ({ drawn: el, drawnRect: rectOf(el) }))
    .filter(({ drawnRect }) => longSide(drawnRect) > 0);
  // Letters drawn as outlines can outnumber the shapes, and say nothing about their size
  const shapes = candidates.filter(({ drawn }) => !drawn.matches('path, use') || hasOutline(getComputedStyle(drawn)));
  const sizes = (shapes.length ? shapes : candidates).map(({ drawnRect }) => longSide(drawnRect)).sort((a, b) => a - b);
  const typical = sizes[Math.floor(sizes.length * 0.75)] ?? 0;
  const min = Math.min(longSide(svgRect) * MIN_OF_DIAGRAM, typical * MIN_OF_TYPICAL_SHAPE);
  const slack = typical * TOUCHING;
  const items = [];
  const itemByElement = new Map();
  const groups = {
    rect: oncePerElement(rectOf),
    parts: oncePerElement(measureParts),
    hasOversizedLabel: oncePerElement(hasOversizedLabel)
  };

  for (const { drawn, drawnRect } of candidates) {
    const long = longSide(drawnRect);
    const short = shortSide(drawnRect);

    // Judge by longest side, not area: a straight line has no area
    if (long < min) continue;
    // Small and roughly square: a loose arrowhead or dot
    if (long < min * 2 && short > long / 2 && short < min * 1.25) continue;
    if (!isPainted(drawn)) continue;
    // Page background; a box with an outline is an outer container instead
    if (drawnRect.width > svgRect.width * 0.9 && drawnRect.height > svgRect.height * 0.9
      && !isOpenStroke(drawn) && !hasOutline(getComputedStyle(drawn))) continue;
    // Part of an arrow already found, e.g. the strokes of its head
    if (closestItem(drawn, itemByElement)?.type === 'arrow') continue;

    const whole = items.find((i) => i.type === 'shape' && i.drawn !== drawn && completesShape(drawn, drawnRect, i, slack));
    if (whole) {
      whole.extent = unionRect(whole.extent, drawnRect);
      continue;
    }

    const element = widenToGroup(drawn, svg, slack, groups);
    const rect = rectOf(element);
    // The same box drawn twice, e.g. a fill and then its outline
    if (itemByElement.has(element) || items.some((i) => {
      const shared = overlap(i.rect, rect, slack);
      return shared > SAME_BOX && !isInset(rect, i.rect, slack) && (shared > 0.9 || i.element.contains(element));
    })) continue;

    const type = isArrow(element, rect) ? 'arrow' : 'shape';
    const item = { element, rect, type, label: '', textElements: [], drawn, drawnRect, extent: rect };
    items.push(item);
    itemByElement.set(element, item);
  }

  // Highlight a shape made of several strokes as a whole
  for (const item of items) {
    const group = item.drawn.parentElement;
    if (item.extent === item.rect || group === svg || item.element.contains(group)) continue;
    const rect = rectOf(group);
    if (overlap(rect, item.extent, slack) > SAME_BOX) Object.assign(item, { element: group, rect });
  }

  attachLabels(svg, items, slack);
  return items;
}

/** How far, in screen pixels, a click may miss a thin line */
const NEAR_PX = 4;

/** True if nothing behind this shape can be seen through its fill */
function isSolid(el) {
  if (!(el instanceof SVGGeometryElement) || el.matches('line')) return false;
  const s = getComputedStyle(el);
  if (s.visibility === 'hidden' || s.fill === 'none' || s.fill === 'transparent') return false;
  if (/^rgba\(/.test(s.fill) || parseFloat(s.fillOpacity) < 1) return false;
  for (let node = el; node instanceof SVGElement; node = node.parentNode) {
    if (parseFloat(getComputedStyle(node).opacity) < 1) return false;
  }
  return true;
}

/** Later in the document is drawn on top; a group is not behind its own contents */
function isBehind(el, cover) {
  return el !== cover && !el.contains(cover)
    && Boolean(el.compareDocumentPosition(cover) & Node.DOCUMENT_POSITION_FOLLOWING);
}

/**
 * Decide which detected element a click means: of those containing the point and
 * not hidden behind something solid, the innermost.
 * @param {MouseEvent} event
 * @param {Object[]} elements - Detected elements ({ element, type, textElements })
 * @returns {Object|undefined}
 */
export function elementAtClick(event, elements) {
  const { clientX: x, clientY: y, target } = event;
  const ownerOf = (node) => {
    const marked = node?.closest?.('[data-svgflow-id]');
    return marked && elements.find((e) => e.element === marked);
  };

  // An arrow's box is mostly empty space, so arrows must actually be hit
  const direct = ownerOf(target);
  if (direct?.type === 'arrow') return direct;

  const labelled = elements.find((e) => e.textElements.some((t) => t.contains(target)));
  if (labelled) return labelled;

  // The browser lists what is under the point from top to bottom
  const cover = document.elementsFromPoint(x, y)
    .find((node) => node.matches(DRAWN) && ownerOf(node) && isSolid(node));
  const boxes = elements
    .filter((e) => e.type !== 'arrow' && !(cover && isBehind(e.element, cover)))
    .map((e) => ({ e, rect: e.element.getBoundingClientRect() }))
    .filter(({ rect }) => containsPoint(rect, x, y));
  const inner = smallest(boxes)?.e ?? direct;
  const near = arrowNear(x, y, ownerOf);
  if (!near || !inner) return inner ?? near;

  // Next to an arrow that lies inside the box, the arrow is meant; next to one that
  // merely touches the box from outside, the box is
  const box = inner.element.getBoundingClientRect();
  const arrow = near.element.getBoundingClientRect();
  return containsPoint(box, arrow.left, arrow.top) && containsPoint(box, arrow.right, arrow.bottom) ? near : inner;
}

function arrowNear(x, y, ownerOf) {
  // Lines can be thinner than a pixel, so look at every distance up to the limit
  for (let d = 1; d <= NEAR_PX; d++) {
    for (const [dx, dy] of [[-d, 0], [d, 0], [0, -d], [0, d]]) {
      const near = ownerOf(document.elementFromPoint(x + dx, y + dy));
      if (near?.type === 'arrow') return near;
    }
  }
  return undefined;
}
