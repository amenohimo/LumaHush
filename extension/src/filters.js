const LumaHushFilters = (() => {
  const contrastLevels = [0.66, 0.78, 0.88];
  const brightness = 0.94;
  const svgNamespace = 'http://www.w3.org/2000/svg';

  function colorMatrix(scale, offset) {
    // Reflect equal-weight RGB luminance while retaining channel differences.
    // The reflection is its own inverse. The last row preserves alpha.
    return [0, 1, 2].flatMap(row => [
      ...[0, 1, 2].map(column => scale * (Number(row === column) - 2 / 3)),
      0, offset,
    ]).concat([0, 0, 0, 1, 0]);
  }

  function colorMatrices(darkness, imageBrightness) {
    const contrast = contrastLevels[darkness];
    const gain = brightness * contrast;
    const offset = brightness * (1 + contrast) / 2;
    return {
      page: colorMatrix(gain, offset),
      media: colorMatrix(imageBrightness / gain, offset / gain),
      frame: colorMatrix(1 / gain, offset / gain),
    };
  }

  function attach(root) {
    const svg = document.createElementNS(svgNamespace, 'svg');
    svg.setAttribute('width', '0');
    svg.setAttribute('height', '0');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('data-lumahush-filters', '');
    const defs = document.createElementNS(svgNamespace, 'defs');
    const matrices = new Map();
    for (const kind of ['page', 'media', 'frame']) {
      const filter = document.createElementNS(svgNamespace, 'filter');
      filter.id = `lumahush-${kind}-color-matrix`;
      filter.setAttribute('color-interpolation-filters', 'sRGB');
      const matrix = document.createElementNS(svgNamespace, 'feColorMatrix');
      matrix.setAttribute('type', 'matrix');
      filter.append(matrix);
      defs.append(filter);
      matrices.set(kind, matrix);
    }
    svg.append(defs);
    root.append(svg);

    function update(darkness, imageBrightness) {
      for (const [kind, values] of Object.entries(colorMatrices(darkness, imageBrightness))) {
        matrices.get(kind).setAttribute('values', values.join(' '));
      }
    }
    return { svg, update };
  }

  return { colorMatrices, attach };
})();

if (typeof module !== 'undefined') module.exports = LumaHushFilters;
