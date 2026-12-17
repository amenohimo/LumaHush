const message = (key, substitutions) => chrome.i18n.getMessage(key, substitutions);
const site = document.querySelector('#site');
const status = document.querySelector('#status');
const error = document.querySelector('#error');
const siteMode = document.querySelector('#site-mode');
const enabled = document.querySelector('#enabled');
const darkness = document.querySelector('#darkness');
const imageBrightness = document.querySelector('#image-brightness');
let tabId;
let webPage = false;
let siteKey;
let globalKey;

function isWebPage(url) {
  if (!url) return false;
  const { protocol, hostname, pathname } = new URL(url);
  return ['http:', 'https:', 'file:'].includes(protocol)
    && hostname !== 'chromewebstore.google.com'
    && !(hostname === 'chrome.google.com' && /^\/webstore(?:\/|$)/.test(pathname))
    && !/\.pdf$/i.test(pathname);
}
let hostname = '';
let writes = Promise.resolve();
let refreshVersion = 0;
let pendingWrites = 0;

document.documentElement.lang = chrome.i18n.getUILanguage();
document.title = message('extensionName');
for (const element of document.querySelectorAll('[data-message]')) {
  element.textContent = message(element.dataset.message);
}

const shortcutEdit = document.querySelector('#shortcut-edit');
const shortcuts = chrome.commands.getAll().then(commands => {
  siteKey = commands.find(command => command.name === 'toggle-site')?.shortcut;
  globalKey = commands.find(command => command.name === 'toggle-enabled')?.shortcut;
  document.querySelector('#site-key').textContent = siteKey || message('shortcutUnset');
  document.querySelector('#global-key').textContent = globalKey || message('shortcutUnset');
  shortcutEdit.textContent = message('shortcutChange');
  shortcutEdit.parentElement.hidden = false;
}).catch(() => { error.hidden = false; });

shortcutEdit.addEventListener('click', () => {
  chrome.tabs.create({ url: 'chrome://extensions/shortcuts' })
    .catch(() => { error.hidden = false; });
});

function showRange(input, text) {
  document.getElementById(`${input.id}-value`).textContent = text;
  input.setAttribute('aria-valuetext', text);
}

function showRanges() {
  showRange(darkness, message(`darkness${darkness.value}`));
  showRange(imageBrightness, message('percent', imageBrightness.value));
}

async function pageStatus() {
  if (tabId == null) return null;
  return chrome.tabs.sendMessage(tabId, { type: 'lumahush-status' }, { frameId: 0 })
    .catch(() => null);
}

async function refresh() {
  const version = ++refreshVersion;
  const [page] = await Promise.all([pageStatus(), shortcuts]);
  if (version !== refreshVersion || pendingWrites) return;
  if (page?.hostname && hostname !== page.hostname) {
    hostname = page.hostname;
    site.textContent = hostname === 'file' ? message('localFiles') : hostname;
  }
  const keys = LumaHushSettings.keys(hostname);
  const raw = await chrome.storage.sync.get(keys);
  if (version !== refreshVersion || pendingWrites) return;
  const settings = LumaHushSettings.sanitize(raw, hostname);
  enabled.checked = settings.enabled;
  siteMode.value = settings.mode;
  darkness.value = settings.darkness;
  imageBrightness.value = settings.imageBrightness;
  enabled.disabled = darkness.disabled = imageBrightness.disabled = false;
  siteMode.disabled = !hostname;
  showRanges();
  const reason = LumaHushSettings.statusKey(page, settings, webPage);
  // Keep quoted option names such as 『常に暗くする』 on one line.
  status.replaceChildren(...message(reason).split(/(『[^』]*』)/).filter(Boolean).map(part => {
    if (!part.startsWith('『')) return part;
    const span = document.createElement('span');
    span.className = 'nowrap';
    span.textContent = part;
    return span;
  }));
  let hint = '';
  if (reason === 'statusUnavailable') hint = message('hintWeb');
  else if (reason === 'statusGlobalOff') {
    hint = globalKey ? message('hintGlobalKey', globalKey) : message('hintGlobal');
  } else if (page && hostname) {
    hint = siteKey ? message('hintSiteKey', siteKey) : message('hintSite');
  }
  document.querySelector('#hint').textContent = hint;
}

function save(key, value) {
  ++pendingWrites;
  ++refreshVersion;
  writes = writes.then(async () => {
    try {
      await chrome.storage.sync.set({ [key]: value });
      error.hidden = true;
    } catch {
      error.hidden = false;
    } finally {
      --pendingWrites;
    }
    if (!pendingWrites) await refresh();
  }).catch(() => { error.hidden = false; });
}

enabled.addEventListener('change', () => save('enabled', enabled.checked));
siteMode.addEventListener('change', () => save(LumaHushSettings.siteKey(hostname), siteMode.value));
darkness.addEventListener('input', showRanges);
darkness.addEventListener('change', () => save('darkness', darkness.valueAsNumber));
imageBrightness.addEventListener('input', showRanges);
imageBrightness.addEventListener('change', () => save('imageBrightness', imageBrightness.valueAsNumber));
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'sync' && LumaHushSettings.keys(hostname).some(key => key in changes)) {
    refresh().catch(() => { error.hidden = false; });
  }
});
chrome.runtime.onMessage.addListener((payload, sender) => {
  if (payload.type === 'lumahush-state' && sender.tab?.id === tabId && sender.frameId === 0) {
    refresh().catch(() => { error.hidden = false; });
  }
});

(async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  tabId = tab?.id;
  webPage = isWebPage(tab?.pendingUrl || tab?.url);
  site.textContent = (tab?.url ? new URL(tab.url).hostname : '') || message('extensionName');
  if (tab?.status === 'loading' && !await pageStatus()) {
    await new Promise(resolve => setTimeout(resolve, 350));
  }
  await refresh();
})().catch(() => { error.hidden = false; });
