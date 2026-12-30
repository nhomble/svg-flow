/**
 * The parts of export that need a browser: drawing the picture and saving the file.
 * @module browser/export
 */

/**
 * Build a data URI for an SVG with its root resized to exactly width x height.
 * Without this, an SVG whose own width/height ratio differs from its viewBox is
 * letterboxed at its original size and then squashed to fit the canvas.
 * @param {string} svgSource - SVG source code
 * @param {number} width - Root width
 * @param {number} height - Root height
 * @returns {string} SVG data URI
 */
function resizedSvgDataUri(svgSource, width, height) {
    const doc = new DOMParser().parseFromString(svgSource, 'image/svg+xml');
    const root = doc.documentElement;
    root.setAttribute('width', width);
    root.setAttribute('height', height);
    // Inline CSS sizes (e.g. Mermaid's max-width) would override the attributes
    for (const prop of ['width', 'height', 'min-width', 'min-height', 'max-width', 'max-height']) {
        root.style.removeProperty(prop);
    }
    const xml = new XMLSerializer().serializeToString(doc);
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`;
}

/**
 * Draw an SVG to a PNG data URI
 * This avoids "tainted canvas" errors when converting Lottie to GIF
 * @param {string} svgSource - SVG source code
 * @param {number} width - Output width
 * @param {number} height - Output height
 * @returns {Promise<string>} PNG data URI
 */
export function svgToPng(svgSource, width, height) {
    return new Promise((resolve, reject) => {
        const img = new Image();
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');

        img.onload = () => {
            // try/catch needed: the Promise executor's implicit catch doesn't
            // cover this async callback, so errors here must be reject()ed manually
            try {
                ctx.fillStyle = 'white';
                ctx.fillRect(0, 0, width, height);
                ctx.drawImage(img, 0, 0, width, height);
                resolve(canvas.toDataURL('image/png'));
            } catch (err) {
                reject(err);
            }
        };

        img.onerror = () => reject(new Error('Failed to load SVG for PNG conversion'));
        img.src = resizedSvgDataUri(svgSource, width, height);
    });
}

/**
 * Download a Lottie animation as a JSON file
 * @param {import('../lib/lottie.js').LottieAnimation} lottieData - Lottie animation object
 * @param {string} [filename="animation.json"] - Download filename
 */
export function downloadLottie(lottieData, filename = "animation.json") {
    const blob = new Blob([JSON.stringify(lottieData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    // Revoking immediately can cancel the download in Firefox/Safari
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}
