/**
 * SVG element detection: finds what can be clicked and where it is, in viewBox units.
 */

import { findItems } from './generic.js';

export { elementAtClick } from './generic.js';

/**
 * Parse SVG viewBox attribute
 */
export function parseViewBox(svg, svgRect) {
  let vbX = 0, vbY = 0, vbW = svgRect.width, vbH = svgRect.height;

  const viewBox = svg.getAttribute('viewBox');
  if (viewBox) {
    const parts = viewBox.split(/[\s,]+/);
    vbX = parseFloat(parts[0]) || 0;
    vbY = parseFloat(parts[1]) || 0;
    vbW = parseFloat(parts[2]) || svgRect.width;
    vbH = parseFloat(parts[3]) || svgRect.height;
  }

  return {
    x: vbX,
    y: vbY,
    width: vbW,
    height: vbH
  };
}

/**
 * Detect the clickable elements of an SVG
 *
 * DetectedElement:
 * {
 *   id: string,                - Generated, unique: 'shape-1', 'arrow-1', ...
 *   label: string,             - Text found in the element, or its id if there is none
 *   type: 'shape' | 'arrow',
 *   element: Element,          - DOM element to highlight
 *   textElements: Element[],   - Text belonging to it, possibly outside of element
 *   x, y, width, height, cx, cy - Position relative to the viewBox's top-left corner
 * }
 *
 * @param {SVGElement} svg - The SVG element to analyze
 * @param {DOMRect} svgRect - Bounding rect of the SVG
 * @returns {Object} Map of element ID -> DetectedElement
 */
export function detectElements(svg, svgRect) {
  const viewBox = parseViewBox(svg, svgRect);
  // The browser's own mapping, so letterboxing (preserveAspectRatio) is accounted for
  const screenToSvg = svg.getScreenCTM().inverse();
  const counts = { shape: 0, arrow: 0 };
  const result = {};

  for (const { element, rect, type, label, textElements } of findItems(svg, svgRect)) {
    const id = `${type}-${++counts[type]}`;
    const topLeft = new DOMPoint(rect.left, rect.top).matrixTransform(screenToSvg);
    const bottomRight = new DOMPoint(rect.right, rect.bottom).matrixTransform(screenToSvg);
    const x = topLeft.x - viewBox.x;
    const y = topLeft.y - viewBox.y;
    const width = bottomRight.x - topLeft.x;
    const height = bottomRight.y - topLeft.y;

    element.dataset.svgflowId = id;
    result[id] = {
      id, label: label || id, type, element, textElements,
      x, y, width, height, cx: x + width / 2, cy: y + height / 2
    };
  }

  return result;
}
