(function start(initialize) {
  try {
    const root = document.documentElement;
    if (!root) {
      new MutationObserver((records, observer) => {
        if (!document.documentElement) return;
        observer.disconnect();
        start(initialize);
      }).observe(document, { childList: true });
      return;
    }
    if (root.localName === 'html' && document.contentType !== 'application/pdf') initialize(root);
  } catch {
    document.documentElement?.setAttribute('data-lumahush-state', 'disabled');
  }
})(root => {
  const topFrame = window === window.top;
  const hostname = location.hostname || (location.origin === 'null' && document.referrer
    ? new URL(document.referrer).hostname : '') || (location.protocol === 'file:' ? 'file' : '');
  const storageKeys = LumaHushSettings.keys(hostname);
  const cacheKey = hostname && `dark:${topFrame ? 'page' : 'frame'}:${hostname}`;
  const scheme = matchMedia('(prefers-color-scheme: dark)');
  const { parseColor, isDark } = LumaHushDetect;
  const backgroundMark = 'data-lumahush-background';
  const nativeMedia = 'img, video, canvas, embed, object, iframe, svg, svg image';
  const media = LumaHushMedia.createTracker();
  const dirty = new Set();
  const failedStylesheets = new WeakSet();
  const brightnessStyle = new CSSStyleSheet();
  const canvasStyle = new CSSStyleSheet();
  canvasStyle.replaceSync(`
    html[data-lumahush-state="active"][data-lumahush-canvas="light"] {
      background-color: white !important;
    }
    html[data-lumahush-state="active"][data-lumahush-canvas="dark"] {
      background-color: #121212 !important;
    }
    /* A reference filter only covers the root box. */
    html[data-lumahush-state="active"][data-lumahush-short-page] {
      min-height: 100vh !important;
    }
  `);
  const { svg: filterSvg, update: updateFilters } = LumaHushFilters.attach(root);
  let settings;
  let storedDark;
  let detectedDark;
  let ready = document.readyState !== 'loading';
  let state;
  let frame = 0;
  let filterFrame = 0;
  let updateDelay = 0;
  let lastInspection = -Infinity;
  let idle = 0;
  let walker;
  let body = document.body;
  let context;
  let requestedSettings = 0;
  const startupTimeout = setTimeout(revealPage, 1500);

  function reportState() {
    if (!topFrame) return;
    chrome.runtime.sendMessage({ type: 'lumahush-state', state, off: settings?.enabled === false || settings?.mode === 'off' }).catch(() => {});
  }

  function setState(next) {
    if (state === next) return;
    root.setAttribute('data-lumahush-state', next);
    clearTimeout(startupTimeout);
    state = next;
    if (next === 'active') {
      rescan = true;
      media.refreshTree(document.body);
    } else {
      media.pause();
      pendingInk.disconnect();
      surfaces.length = 0;
      band = undefined;
      if (idle) cancelIdleCallback(idle);
      idle = 0;
      walker = undefined;
      dirty.clear();
    }
    reportState();
  }

  function readColor(css) {
    const parsed = parseColor(css);
    if (parsed) return parsed;
    // Chromium serializes wide-gamut colors separately. Sample them in sRGB.
    context ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    if (!context) return null;
    context.clearRect(0, 0, 1, 1);
    context.fillStyle = 'transparent';
    context.fillStyle = css;
    context.fillRect(0, 0, 1, 1);
    return Array.from(context.getImageData(0, 0, 1, 1).data, value => value / 255);
  }

  const points = [[0.5, 0.5], [0.3, 0.35], [0.7, 0.35], [0.3, 0.65], [0.7, 0.65]];
  let sampled = new WeakSet();
  let rescan = true;

  function requestRescan() {
    rescan = true;
    scheduleUpdate();
  }

  function checkSample(element) {
    if (!ready || frame || updateDelay || settings?.mode !== 'auto' || !settings.enabled) return;
    if (sampled.has(element)) return scheduleUpdate();
    if (!element.isConnected) return;
    const rect = element.getBoundingClientRect();
    if (points.some(([x, y]) => rect.left <= x * innerWidth && rect.right >= x * innerWidth
        && rect.top <= y * innerHeight && rect.bottom >= y * innerHeight)) scheduleUpdate();
  }

  function inspectTheme() {
    const style = getComputedStyle(root);
    root.toggleAttribute('data-lumahush-short-page', root.getBoundingClientRect().height < innerHeight);
    const tokens = style.colorScheme.split(/\s+/);
    const darkCanvas = tokens.includes('dark') && (!tokens.includes('light') || scheme.matches);
    const meta = document.querySelector('meta[name="color-scheme" i]');
    const darkHint = darkCanvas || meta?.content.trim().toLowerCase() === 'dark';
    let rootColor = readColor(style.backgroundColor);
    const bodyColor = readColor(getComputedStyle(document.body).backgroundColor);
    const transparentCanvas = !rootColor?.[3] && !bodyColor?.[3];
    const canvas = transparentCanvas ? (darkCanvas ? 'dark' : 'light') : null;
    if (root.getAttribute('data-lumahush-canvas') !== canvas) {
      if (canvas) root.setAttribute('data-lumahush-canvas', canvas);
      else root.removeAttribute('data-lumahush-canvas');
    }
    if (darkCanvas && !rootColor?.[3]) rootColor = [0.07, 0.07, 0.07, 1];

    sampled = new WeakSet();
    const samples = points.map(([x, y]) => {
      let behindMedia = false;
      for (const element of document.elementsFromPoint(innerWidth * x, innerHeight * y)) {
        if (element === root || element === document.body) break;
        for (let node = element; node && !sampled.has(node); node = node.parentElement) {
          sampled.add(node);
        }
        behindMedia ||= element.matches(nativeMedia);
        const item = getComputedStyle(element);
        if (item.opacity !== '1') continue;
        const color = readColor(item.backgroundColor);
        if (color?.[3] !== 1) continue;
        if (behindMedia && LumaHushDetect.smallBackdrop(
          element.getBoundingClientRect(), innerWidth, innerHeight
        )) continue;
        return color;
      }
      return null;
    });
    detectedDark = isDark({ root: rootColor, body: bodyColor, samples, darkHint });
    if (ready && cacheKey && storedDark !== detectedDark) {
      storedDark = detectedDark;
      chrome.storage.local.set({ [cacheKey]: detectedDark }).catch(() => {});
    }
  }

  function update() {
    if (!settings) return;
    if (!settings.enabled || settings.mode === 'off') {
      setState('disabled');
      return;
    }
    if (!document.body) {
      if (settings.mode === 'always' || storedDark === false) setState('active');
      return;
    }
    if (!ready && settings.mode === 'auto' && storedDark === undefined && !canInspectEarly()) return;
    lastInspection = performance.now();
    // The filter changes the pixels, but does not affect computed background
    // colors or hit tests. Measure without the temporary canvas styles.
    if (!state) root.setAttribute('data-lumahush-state', 'measuring');
    const hadCanvasOverride = state === 'active'
      && (root.hasAttribute('data-lumahush-canvas') || root.hasAttribute('data-lumahush-short-page'));
    if (hadCanvasOverride) canvasStyle.disabled = true;
    try {
      inspectTheme();
    } finally {
      if (hadCanvasOverride) canvasStyle.disabled = false;
    }
    setState(settings.mode === 'always' || !detectedDark ? 'active' : 'native');
    if (rescan) queueBackgrounds(body);
    rescan = false;
  }

  function canInspectEarly() {
    const content = body.firstElementChild || body.firstChild?.textContent.trim();
    if (!content) return false;
    // A sheet that still blocks the first render can change the page theme.
    const links = document.querySelectorAll('head link[rel~="stylesheet" i]');
    return !Array.from(links).some(link => !link.sheet && !link.disabled
      && !failedStylesheets.has(link) && (!link.media || matchMedia(link.media).matches));
  }

  function scheduleUpdate() {
    if (frame || updateDelay) return;
    const delay = lastInspection + 500 - performance.now();
    if (delay > 0) {
      updateDelay = setTimeout(() => {
        updateDelay = 0;
        scheduleUpdate();
      }, delay);
      return;
    }
    frame = requestAnimationFrame(() => {
      frame = 0;
      updateSafely();
    });
  }

  function updateSafely() {
    try {
      update();
    } catch {
      setState('disabled');
    }
  }

  function revealPage() {
    if (state) return;
    updateSafely();
    if (!state) setState('native');
  }

  const surfaceMark = 'data-lumahush-surface';
  const candidates = new WeakSet();
  const surfaces = [];
  let band;

  function enclosingBand(element) {
    let result;
    for (let node = element; node && node !== root; node = node.parentElement) {
      if (candidates.has(node)) result = node;
    }
    return result;
  }

  // Sample several rows, then check only short visible bands. Never
  // commit a partial subtree: a fixed descendant could still be ahead.
  function prioritizeHeader() {
    const roots = new Set();
    for (const y of [12, 48, 84, 120, innerHeight / 2, innerHeight - 12]) {
      for (const x of [0.25, 0.75]) {
        for (const node of document.elementsFromPoint(innerWidth * x, y)) {
          if (node === body || node === root) break;
          if (node.offsetWidth < innerWidth / 2 || node.offsetHeight > innerHeight / 3) continue;
          const color = readColor(getComputedStyle(node).backgroundColor);
          if (LumaHushDetect.surface(color, node.offsetWidth, node.offsetHeight, innerWidth, false)) {
            roots.add(node);
          }
        }
      }
    }
    let budget = 1000;
    for (const start of roots) {
      if ([...roots].some(other => other !== start && other.contains(start))) continue;
      const priority = document.createTreeWalker(start, NodeFilter.SHOW_ELEMENT);
      let next;
      do {
        if (budget === 0) {
          surfaces.length = 0;
          band = undefined;
          return;
        }
        budget--;
        inspectSurface(priority.currentNode);
        next = priority.nextNode();
        finishSurfaces(next);
      } while (next);
    }
  }

  // Recheck the enclosing band when a fixed descendant appears or disappears.
  function queueBackgrounds(element) {
    if (state !== 'active' || !element?.isConnected) return;
    if (element === document.body) {
      walker = undefined;
      dirty.clear();
      surfaces.length = 0;
      band = undefined;
      prioritizeHeader();
    }
    if (dirty.has(body)) return;
    element = enclosingBand(element) ?? element;
    dirty.add(element);
    if (!idle) idle = requestIdleCallback(scanBackgrounds, { timeout: 250 });
  }

  const dimensions = new Map();

  function intrinsicSize(url, element) {
    if (!dimensions.has(url)) {
      const image = new Image();
      const pending = new Set();
      dimensions.set(url, pending);
      image.onload = image.onerror = () => {
        dimensions.set(url, [image.naturalWidth, image.naturalHeight]);
        for (const target of pending) queueBackgrounds(target);
      };
      image.src = url;
    }
    const value = dimensions.get(url);
    if (value instanceof Set) {
      value.add(element);
      return null;
    }
    return value;
  }

  function isPhoto(element, style) {
    const width = element.clientWidth, height = element.clientHeight;
    if (width < 48 || height < 48 || height > innerHeight * 1.5) return false;
    const match = /url\("([^"]+)"\)/i.exec(style.backgroundImage);
    if (!match) return false;
    const layer = (style.backgroundImage.slice(0, match.index).match(/\b[\w-]*gradient\(/g) || []).length;
    const at = value => {
      const list = value.split(', ');
      return list[layer % list.length];
    };
    const size = at(style.backgroundSize), repeat = at(style.backgroundRepeat);
    const position = at(style.backgroundPosition);
    const text = [];
    const nodes = document.createTreeWalker(element, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    const rect = element.getBoundingClientRect();
    const range = new Range();
    // A complex wrapper may contain independent cards. Never walk the
    // whole subtree synchronously or restore all of its descendants.
    for (let n = 0; nodes.nextNode(); n++) {
      if (n >= 48) return false;
      const node = nodes.currentNode;
      if (node.nodeType === Node.ELEMENT_NODE) {
        if (getComputedStyle(node).position === 'fixed') return false;
        continue;
      }
      if (!node.data.trim()) continue;
      range.selectNodeContents(node);
      const r = range.getBoundingClientRect();
      if (r.width && r.height) text.push([r.left - rect.left + r.width / 2, r.top - rect.top + r.height / 2]);
    }
    const geometry = { width, height, viewportHeight: innerHeight, size, position, repeat, text };
    if (LumaHushDetect.photoBackground(geometry)) return true;
    if (size !== 'contain' && size !== 'cover' && !size.includes('auto') && size.includes(' ')) return false;
    geometry.intrinsic = intrinsicSize(match[1], element);
    return LumaHushDetect.photoBackground(geometry);
  }

  const textMark = 'data-lumahush-text';
  let pageMatrix;
  const pendingInk = new IntersectionObserver(entries => {
    for (const { target, intersectionRatio } of entries) {
      if (intersectionRatio <= 0.5) continue;
      pendingInk.unobserve(target);
      queueBackgrounds(target);
    }
  }, { threshold: 0.51 });

  function directText(node) {
    return node && node.childNodes.length <= 12 && Array.from(node.childNodes).some(
      n => n.nodeType === Node.TEXT_NODE && n.data.trim());
  }

  function correction(element, style, width, height) {
    if (!width || !height || height > 160 || width > 1000 || element.childElementCount > 1
        || style.opacity !== '1' || style.backgroundImage !== 'none'
        || (style.filter !== 'none' && !element.hasAttribute(textMark))) return null;
    const child = element.firstElementChild;
    const transparent = style.backgroundColor === 'rgba(0, 0, 0, 0)';
    if (transparent && (!directText(element) || !element.matches('a, span, p, div, h1, h2, h3'))) return null;
    if (!transparent && (width > 600 || height > 96)) return null;
    if (!transparent && (style.backgroundColor === 'rgb(255, 255, 255)'
        || style.backgroundColor === 'rgb(0, 0, 0)')) return null;
    if (child) {
      // Allow a short inline glyph after the text, never a photo or a
      // positioning context for a fixed descendant.
      const nodes = document.createTreeWalker(element, NodeFilter.SHOW_ELEMENT);
      for (let i = 0; nodes.nextNode(); i++) {
        const node = nodes.currentNode;
        if (i >= 12 || (transparent ? node.matches(nativeMedia) : !node.matches('span, strong, b, em, link, script, svg, svg *'))
            || node.matches('image, foreignObject') || getComputedStyle(node).position === 'fixed') return null;
      }
    }
    const label = directText(element) ? element : child;
    if (label !== element && !directText(label)) return null;
    const ink = parseColor(getComputedStyle(label).color);
    if (!ink) return null;
    let paper = parseColor(style.backgroundColor);
    if (!transparent) return LumaHushDetect.textCorrection(ink, paper, pageMatrix, false);
    let parent = element.parentElement;
    for (let i = 0; i < 10 && parent; i++, parent = parent.parentElement) {
      const s = getComputedStyle(parent);
      if (s.backgroundImage !== 'none' || s.opacity !== '1') return null;
      paper = parseColor(s.backgroundColor);
      if (paper?.[3] !== 0) break;
    }
    const fix = !child && element.matches('a, span')
      ? LumaHushDetect.textCorrection(ink, paper, pageMatrix, true) : null;
    const banner = parent && parent !== body && parent !== root && paper?.[3] === 1 &&
      parent.offsetWidth >= 300 && parent.offsetHeight >= 160 && parent.offsetHeight <= innerHeight * 1.5;
    if (fix || banner) {
      // A sibling image may paint over the apparent solid backdrop.
      const r = element.getBoundingClientRect();
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      if (x < 0 || x >= innerWidth || y < 0 || y >= innerHeight) {
        pendingInk.observe(element);
        return null;
      }
      const stack = document.elementsFromPoint(x, y);
      const media = stack.find(e => e.matches(nativeMedia));
      if (media) {
        if (!banner || !parent.contains(media) || !media.matches('img, video') ||
            stack.indexOf(element) < 0 || stack.indexOf(element) > stack.indexOf(media)) return null;
        for (const layer of stack.slice(stack.indexOf(element) + 1, stack.indexOf(media))) {
          // Chromium can return the common container twice, on either
          // side of its child image. Its own fill is behind that child.
          if (layer === parent && stack.lastIndexOf(parent) > stack.indexOf(media) &&
              ['::before', '::after'].every(p => getComputedStyle(parent, p).content === 'none')) continue;
          const s = getComputedStyle(layer);
          if (s.backgroundImage !== 'none' || s.backgroundColor !== 'rgba(0, 0, 0, 0)') return null;
        }
        return LumaHushDetect.overlayText(ink, paper, r, media.getBoundingClientRect()) ? 'overlay' : null;
      }
    }
    return fix;
  }

  function inspectSurface(element) {
    const parent = surfaces.at(-1) ?? -1;
    const style = getComputedStyle(element);
    if (parent >= 0 && style.position === 'fixed') band[parent].fixed = true;
    if (element === body || element.matches(nativeMedia)) return;
    const width = element.offsetWidth;
    const height = element.offsetHeight;
    const background = style.backgroundImage !== 'none' && isPhoto(element, style);
    element.toggleAttribute(backgroundMark, background);
    const fix = correction(element, style, width, height);
    if (fix !== element.getAttribute(textMark)) {
      if (fix) element.setAttribute(textMark, fix);
      else element.removeAttribute(textMark);
    }
    const old = element.getAttribute(surfaceMark);
    const ownFilter = old === 'dark' ? 'url("#lumahush-frame-color-matrix")'
      : old === 'light' ? 'url("#lumahush-page-color-matrix")' : null;
    let kind = null;
    if (width && height && (parent >= 0 || (width >= innerWidth / 2 && height >= 24))
        && style.opacity === '1' && style.backgroundImage === 'none'
        && (style.filter === 'none' || style.filter === ownFilter)
        && !element.closest('[data-lumahush-background]')) {
      const color = readColor(style.backgroundColor);
      kind = LumaHushDetect.surface(color, width, height, innerWidth, false)
        ?? (parent >= 0 ? LumaHushDetect.surface(color, width, height, innerWidth, true) : null);
    }
    if (!kind && !old && !candidates.has(element)) return;
    if (kind === 'dark') candidates.add(element);
    band ??= [];
    surfaces.push(band.length);
    band.push({ element, parent, kind, fixed: false });
  }

  function finishSurfaces(next) {
    while (surfaces.length && !band[surfaces.at(-1)].element.contains(next)) surfaces.pop();
    if (surfaces.length || !band) return;
    const marks = LumaHushDetect.resolveSurfaces(band);
    band.forEach(({ element, kind }, i) => {
      if (kind !== 'dark') candidates.delete(element);
      if (element.getAttribute(surfaceMark) === marks[i]) return;
      if (marks[i]) element.setAttribute(surfaceMark, marks[i]);
      else element.removeAttribute(surfaceMark);
    });
    band = undefined;
  }

  function scanBackgrounds(deadline) {
    idle = 0;
    for (let count = 0; count < 100 && (count === 0 || deadline.timeRemaining() > 1); count++) {
      if (!walker) {
        const start = dirty.values().next().value;
        if (!start) break;
        dirty.delete(start);
        if (!start.isConnected) continue;
        surfaces.length = 0;
        band = undefined;
        walker = document.createTreeWalker(start, NodeFilter.SHOW_ELEMENT);
      }
      const element = walker.currentNode;
      if (element.isConnected) inspectSurface(element);
      const next = element.isConnected ? walker.nextNode() : null;
      finishSurfaces(next);
      if (!next) walker = undefined;
    }
    if (walker || dirty.size) idle = requestIdleCallback(scanBackgrounds, { timeout: 250 });
  }

  let notice;
  function showNotice(key) {
    // A manual popover renders in the top layer, outside the root color filter.
    notice?.remove();
    const host = document.createElement('div');
    host.popover = 'manual';
    const shadow = host.attachShadow({ mode: 'closed' });
    const style = document.createElement('style');
    style.textContent = `:host {
      all: initial !important;
      position: fixed !important;
      inset: 16px 16px auto auto !important;
      pointer-events: none !important;
    }
    div {
      max-width: min(320px, 75vw);
      padding: 10px 14px;
      border: 1px solid #697480;
      border-radius: 12px;
      background: #1d2128;
      color: #eff1f2;
      font: 14px/1.5 system-ui, "Yu Gothic UI", Meiryo, sans-serif;
    }`;
    const box = document.createElement('div');
    box.setAttribute('role', 'status');
    box.textContent = chrome.i18n.getMessage(key);
    if (key === 'noticeAuto' && state === 'native') {
      box.append(document.createElement('br'), chrome.i18n.getMessage('noticeNative'));
    }
    shadow.append(style, box);
    root.append(host);
    host.showPopover();
    notice = host;
    setTimeout(() => host.remove(), 2000);
  }

  async function loadSettings() {
    const request = ++requestedSettings;
    const values = await chrome.storage.sync.get(storageKeys);
    if (request !== requestedSettings) return;
    const previous = settings?.darkness;
    settings = LumaHushSettings.sanitize(values, hostname);
    if (settings.darkness !== previous) rescan = true;
    pageMatrix = LumaHushFilters.colorMatrices(settings.darkness, 1).page;
    updateFilters(settings.darkness, settings.imageBrightness / 100);
    brightnessStyle.replaceSync(`html[data-lumahush-state="active"] {
      --lumahush-image-brightness: ${settings.imageBrightness / 100};
    }`);
    if (ready || !settings.enabled || settings.mode === 'off') updateSafely();
    else scheduleUpdate();
  }

  new MutationObserver(records => {
    if (document.body !== body) {
      body = document.body;
      requestRescan();
    }
    for (const record of records) {
      if (record.type === 'attributes') {
        if (state === 'active' && record.attributeName !== 'style') {
          media.refresh(record.target);
        }
        if (record.attributeName !== 'class' && record.attributeName !== 'style') continue;
        if (record.target === root || record.target === body) {
          requestRescan();
        } else {
          checkSample(record.target);
          queueBackgrounds(record.target);
        }
      } else {
        if (record.target === root && filterSvg.parentNode !== root && !filterFrame) {
          filterFrame = requestAnimationFrame(() => {
            filterFrame = 0;
            if (filterSvg.parentNode !== root) root.append(filterSvg);
          });
        }
        if (!ready && detectedDark === undefined && body?.contains(record.target)) scheduleUpdate();
        if (state === 'active' && record.target !== body && record.target !== root
            && (record.target.hasAttribute(textMark) || record.target.hasAttribute(backgroundMark))) {
          queueBackgrounds(record.target);
        }
        if (state === 'active' && record.removedNodes.length) {
          queueBackgrounds(enclosingBand(record.target));
        }
        for (const node of record.removedNodes) {
          if (sampled.has(node)) scheduleUpdate();
        }
        for (const node of record.addedNodes) {
          if (node === filterSvg || node.nodeType !== Node.ELEMENT_NODE) continue;
          checkSample(node);
          queueBackgrounds(node);
          if (state === 'active') media.refreshTree(node);
        }
      }
    }
  }).observe(root, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['class', 'style', 'src', 'srcset', 'sizes', 'href', 'crossorigin'],
  });

  document.addEventListener('DOMContentLoaded', () => {
    ready = true;
    if (state) scheduleUpdate();
    else revealPage();
  }, { once: true });
  document.addEventListener('load', event => {
    if (event.target instanceof HTMLImageElement) checkSample(event.target);
    if (state === 'active') media.refresh(event.target);
    if (event.target instanceof HTMLLinkElement && event.target.relList.contains('stylesheet')) {
      requestRescan();
    }
  }, true);
  document.addEventListener('error', event => {
    if (event.target instanceof HTMLLinkElement && event.target.relList.contains('stylesheet')) {
      failedStylesheets.add(event.target);
      scheduleUpdate();
    }
  }, true);
  window.addEventListener('pageshow', scheduleUpdate);
  window.addEventListener('resize', requestRescan);
  scheme.addEventListener('change', requestRescan);
  new ResizeObserver(() => {
    if (state === 'active' && !root.hasAttribute('data-lumahush-short-page')
        && root.getBoundingClientRect().height < innerHeight) scheduleUpdate();
  }).observe(root);
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'sync' && storageKeys.some(key => key in changes)) {
      loadSettings().catch(() => setState('disabled'));
    }
  });
  if (topFrame) {
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
      if (message.type === 'lumahush-status') sendResponse({ hostname, state });
      if (message.type === 'lumahush-notice') {
        loadSettings().then(() => {
          updateSafely();
          showNotice(message.key);
        }).catch(() => {});
      }
    });
  }

  document.adoptedStyleSheets = [...document.adoptedStyleSheets, canvasStyle, brightnessStyle];
  if (cacheKey) {
    chrome.storage.local.get(cacheKey).then(values => {
      if (detectedDark !== undefined) return;
      storedDark = values[cacheKey];
      scheduleUpdate();
    }).catch(() => {});
  }
  loadSettings().catch(() => setState('disabled'));
});
