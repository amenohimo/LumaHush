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

  return { parseColor, luminance, isDark, smallBackdrop, surface, resolveSurfaces };
})();

if (typeof module !== 'undefined') module.exports = LumaHushDetect;
