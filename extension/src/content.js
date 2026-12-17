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
    if (root.localName === 'html') initialize(root);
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
    chrome.runtime.sendMessage({ type: 'lumahush-state', state }).catch(() => {});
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

  function queueBackgrounds(element) {
    if (state !== 'active' || !element?.isConnected) return;
    if (element === document.body) {
      walker = undefined;
      dirty.clear();
    }
    dirty.add(element);
    if (!idle) idle = requestIdleCallback(scanBackgrounds, { timeout: 250 });
  }

  function scanBackgrounds(deadline) {
    idle = 0;
    for (let count = 0; count < 100 && (count === 0 || deadline.timeRemaining() > 1); count++) {
      if (!walker) {
        const start = dirty.values().next().value;
        if (!start) break;
        dirty.delete(start);
        if (!start.isConnected) continue;
        walker = document.createTreeWalker(start, NodeFilter.SHOW_ELEMENT);
      }
      const element = walker.currentNode;
      if (element.isConnected && element !== document.body && !element.matches(nativeMedia)) {
        const large = element.clientWidth >= 48 && element.clientHeight >= 48;
        element.toggleAttribute(backgroundMark, large
          && /\burl\(/i.test(getComputedStyle(element).backgroundImage));
      }
      if (!element.isConnected || !walker.nextNode()) walker = undefined;
    }
    if (walker || dirty.size) idle = requestIdleCallback(scanBackgrounds, { timeout: 250 });
  }

  async function loadSettings() {
    const request = ++requestedSettings;
    const values = await chrome.storage.sync.get(storageKeys);
    if (request !== requestedSettings) return;
    settings = LumaHushSettings.sanitize(values, hostname);
    updateFilters(settings.darkness, settings.imageBrightness / 100);
    brightnessStyle.replaceSync(`html[data-lumahush-state="active"] {
      --lumahush-image-brightness: ${settings.imageBrightness / 100};
    }`);
    if (!settings.enabled || settings.mode === 'off') setState('disabled');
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
