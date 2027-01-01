const LumaHushDetect = (() => {
  const white = [1, 1, 1, 1];
  const clamp = value => Math.max(0, Math.min(1, value));
  const channel = (part, scale) => part.endsWith('%')
    ? clamp(Number(part.slice(0, -1)) / 100)
    : clamp(Number(part) / scale);

  function parseColor(input) {
    const css = input.trim().toLowerCase();
    if (css === 'transparent') return [0, 0, 0, 0];
    if (/^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.test(css)) {
      let hex = css.slice(1);
      if (hex.length <= 4) hex = [...hex].map(digit => digit.repeat(2)).join('');
      const parts = hex.match(/../g).map(pair => parseInt(pair, 16) / 255);
      if (parts.length === 3) parts.push(1);
      return parts;
    }

    const match = css.match(/^(rgba?\(|color\(srgb\s+)([^)]+)\)$/);
    if (!match) return null;
    const parts = match[2].trim().split(/\s*[,/]\s*|\s+/);
    if (parts.length < 3 || parts.length > 4 || parts.some(
      part => !/^[+-]?(?:\d*\.\d+|\d+\.?\d*)(?:e[+-]?\d+)?%?$/.test(part)
        || !Number.isFinite(Number(part.replace('%', '')))
    )) return null;
    const scale = match[1].startsWith('color') ? 1 : 255;
    const [red, green, blue, alpha = '1'] = parts;
    return [channel(red, scale), channel(green, scale), channel(blue, scale), channel(alpha, 1)];
  }

  function luminance(rgb) {
    const [red, green, blue] = rgb.map(value => value <= 0.04045
      ? value / 12.92
      : ((value + 0.055) / 1.055) ** 2.4);
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  }

  function over(foreground, background) {
    const alpha = foreground[3];
    return background.slice(0, 3).map(
      (value, index) => alpha * foreground[index] + (1 - alpha) * value
    );
  }

  function isDark({ root, body, samples = [], darkHint = false }) {
    const canvas = root ? over(root, white) : white;
    const background = body ? over(body, canvas) : canvas;
    const levels = samples.length ? samples.map(sample => luminance(sample ?? background)) : [
      luminance(background),
    ];
    const average = levels.reduce((sum, level) => sum + level, 0) / levels.length;
    return average < (darkHint ? 0.42 : 0.35);
  }

  function smallBackdrop(rect, width, height) {
    const visibleWidth = Math.max(0, Math.min(width, rect.right) - Math.max(0, rect.left));
    const visibleHeight = Math.max(0, Math.min(height, rect.bottom) - Math.max(0, rect.top));
    return visibleWidth * visibleHeight < width * height * 0.12;
  }

  // Computed background-size and position values are px or %. Unknown
  // expressions are not evidence that an image covers the text.
  function length(value, reference) {
    if (/^-?[\d.]+%$/.test(value)) return parseFloat(value) * reference / 100;
    if (/^-?[\d.]+px$/.test(value)) return parseFloat(value);
    return NaN;
  }

  function photoBackground({ width, height, viewportHeight, size, position, repeat, intrinsic, text }) {
    if (width < 48 || height < 48 || height > 1.5 * viewportHeight) return false;
    // Standalone media tiles, including CSS sprites, have no text to invert.
    if (!text.length && size === 'auto' && repeat === 'repeat') return true;
    const [iw, ih] = intrinsic || [];
    let w, h;
    if (size === 'cover' || size === 'contain') {
      if (size === 'cover' && /^[\d.]+% [\d.]+%$/.test(position) && position.split(' ').every(v => parseFloat(v) <= 100)) return true;
      const scale = (size === 'cover' ? Math.max : Math.min)(width / iw, height / ih);
      w = iw * scale;
      h = ih * scale;
    } else {
      const [sx, sy = 'auto'] = size.split(' ');
      w = sx === 'auto' ? iw : length(sx, width);
      h = sy === 'auto' ? ih : length(sy, height);
      if (sx === 'auto' && sy !== 'auto') w = h * iw / ih;
      if (sy === 'auto' && sx !== 'auto') h = w * ih / iw;
    }
    if (!(w > 0 && h > 0)) return false;
    // Do not count copies of a small tile as a single large photograph.
    const [px, py] = position.split(' ');
    const x = length(px, width - w), y = length(py, height - h);
    const area = Math.max(0, Math.min(width, x + w) - Math.max(0, x)) *
      Math.max(0, Math.min(height, y + h) - Math.max(0, y));
    if (repeat !== 'no-repeat' && (w < width * 0.95 || h < height * 0.95)) return false;
    return area >= width * height * 0.8 &&
      text.every(([tx, ty]) => tx >= x && tx <= x + w && ty >= y && ty <= y + h);
  }

  function contrast(a, b) {
    const x = luminance(a), y = luminance(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  }

  // A solid fallback color behind a hero image is a useful hint only
  // when it already contrasts with the original text.
  function overlayText(ink, paper, box, media) {
    if (ink?.[3] !== 1 || paper?.[3] !== 1 || media.width < 300 || media.height < 160) return false;
    return media.left <= box.left && media.right >= box.right &&
      media.top <= box.top && media.bottom >= box.bottom &&
      contrast(ink.slice(0, 3), paper.slice(0, 3)) >= 4.5;
  }

  // Predict the same sRGB transformation as the page SVG, including clipping.
  function textCorrection(fg, bg, page, transparent) {
    if (fg?.[3] !== 1 || bg?.[3] !== 1) return null;
    const ink = fg.slice(0, 3), paper = bg.slice(0, 3);
    const spread = c => Math.max(...c) - Math.min(...c);
    if (transparent ? spread(ink) < 0.33 || luminance(paper) < 0.75 : spread(paper) < 0.49) return null;
    const render = rgb => [0, 5, 10].map(i => clamp(page[i+4] +
      rgb.reduce((sum, c, j) => sum + c * page[i+j], 0)));
    if (contrast(ink, paper) < 4.5 || contrast(render(ink), render(paper)) >= 4.5) return null;
    if (transparent) {
      const dim = ink.map(c => c * 0.6);
      return contrast(render(dim), render(paper)) >= 4.5 ? 'ink' : null;
    }
    const muted = rgb => {
      const gray = rgb[0] * 0.213 + rgb[1] * 0.715 + rgb[2] * 0.072;
      return render(rgb.map(c => 0.2 * c + 0.8 * gray));
    };
    return contrast(muted(ink), muted(paper)) >= 4.5 ? 'label' : null;
  }

  function surface(color, width, height, viewport, insideDark) {
    if (color?.[3] !== 1) return null;
    if (insideDark) return luminance(color) >= 0.7 ? 'light' : null;
    return width >= viewport / 2 && height >= 24 && luminance(color) <= 0.08 ? 'dark' : null;
  }

  // Entries are in document order. A fixed descendant blocks only its
  // ancestors. A skipped surface passes the enclosing color through.
  function resolveSurfaces(entries) {
    const blocked = entries.map(entry => entry.fixed);
    for (let i = entries.length - 1; i >= 0; i--) {
      const { parent } = entries[i];
      if (blocked[i] && parent >= 0) blocked[parent] = true;
    }
    const dark = [];
    return entries.map(({ parent, kind }, i) => {
      const inside = dark[parent] ?? false;
      const mark = !blocked[i] && kind === (inside ? 'light' : 'dark') ? kind : null;
      dark[i] = mark ? mark === 'dark' : inside;
      return mark;
    });
  }

  return { parseColor, luminance, isDark, smallBackdrop, photoBackground, overlayText, textCorrection, surface, resolveSurfaces };
})();

if (typeof module !== 'undefined') module.exports = LumaHushDetect;
