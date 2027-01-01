const LumaHushMedia = (() => {
  const selector = 'img, svg image';
  const lineArtMark = 'data-lumahush-line-art';

  function isSvgSource(source) {
    if (/^data:/i.test(source)) return /^data:image\/svg\+xml(?:[;,]|$)/i.test(source);
    return /\.svg$/i.test(source.split(/[?#]/, 1)[0]);
  }

  function isTransparentLineArt(rgba) {
    const pixels = rgba.length / 4;
    let transparent = 0;
    let darkNeutral = 0;
    let darkInk = 0;
    let first;
    for (let i = 0; i < rgba.length; i += 4) {
      if (rgba[i + 3] < 32) {
        transparent++;
        continue;
      }
      const high = Math.max(rgba[i], rgba[i + 1], rgba[i + 2]);
      const low = Math.min(rgba[i], rgba[i + 1], rgba[i + 2]);
      if (high <= 170 && high - low <= 18) darkNeutral++;
      if (high <= 120) {
        first ??= i;
        if (Math.abs(rgba[i] - rgba[first]) <= 18 &&
            Math.abs(rgba[i+1] - rgba[first+1]) <= 18 &&
            Math.abs(rgba[i+2] - rgba[first+2]) <= 18) darkInk++;
      }
    }
    const visible = pixels - transparent;
    return visible > 0 && ((transparent >= pixels * 0.25 && darkNeutral >= visible * 0.92)
      || (transparent >= pixels * 0.55 && darkInk >= visible * 0.95));
  }

  function sampleRaster(image) {
    const scale = Math.min(1, 32 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) return false;
    try {
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      return isTransparentLineArt(context.getImageData(0, 0, canvas.width, canvas.height).data);
    } catch {
      // A cross-origin image can render without granting access to its pixels.
      return false;
    }
  }

  function createTracker() {
    const analyzed = new WeakMap();
    const queued = new Map();
    let idle = 0;

    const sourceKey = image => `${image.crossOrigin ?? ''}\n${image.currentSrc || image.src}`;

    function requestScan() {
      if (!idle && queued.size) idle = requestIdleCallback(scan, { timeout: 250 });
    }

    function scan(deadline) {
      idle = 0;
      let count = 0;
      for (const [image, key] of queued) {
        if (count && (count >= 12 || deadline.timeRemaining() < 1)) break;
        count++;
        queued.delete(image);
        if (!image.isConnected || !image.complete || !image.naturalWidth || sourceKey(image) !== key) continue;
        const lineArt = sampleRaster(image);
        let sources = analyzed.get(image);
        if (!sources) {
          sources = new Map();
          analyzed.set(image, sources);
        }
        sources.set(key, lineArt);
        image.toggleAttribute(lineArtMark, lineArt);
      }
      requestScan();
    }

    function refresh(element) {
      if (element instanceof SVGImageElement) {
        element.toggleAttribute(lineArtMark, isSvgSource(element.href.baseVal));
        return;
      }
      if (!(element instanceof HTMLImageElement)) return;
      const source = element.currentSrc || element.src;
      if (isSvgSource(source) || isSvgSource(element.src)
          || element.matches('.mwe-math-fallback-image-inline, .mwe-math-fallback-image-display')) {
        queued.delete(element);
        element.toggleAttribute(lineArtMark, true);
        return;
      }

      const key = sourceKey(element);
      const previous = analyzed.get(element)?.get(key);
      if (previous !== undefined) {
        queued.delete(element);
        element.toggleAttribute(lineArtMark, previous);
        return;
      }
      element.removeAttribute(lineArtMark);
      const raster = /^data:/i.test(source)
        ? /^data:image\/(?:png|gif|webp)[;,]/i.test(source)
        : !/\.(?:jpe?g|avif|bmp|ico)$/i.test(source.split(/[?#]/, 1)[0]);
      if (source && raster && element.complete && element.naturalWidth) {
        queued.set(element, key);
        requestScan();
      } else {
        queued.delete(element);
      }
    }

    function refreshTree(element) {
      if (!element) return;
      if (element.matches(selector)) refresh(element);
      for (const image of element.querySelectorAll(selector)) refresh(image);
    }

    function pause() {
      if (idle) cancelIdleCallback(idle);
      idle = 0;
      queued.clear();
    }

    return { refresh, refreshTree, pause };
  }

  return { isSvgSource, isTransparentLineArt, createTracker };
})();

if (typeof module !== 'undefined') module.exports = LumaHushMedia;
