const message = (key, substitutions) => chrome.i18n.getMessage(key, substitutions);
const site = document.querySelector('#site');
const status = document.querySelector('#status');
const error = document.querySelector('#error');
const siteMode = document.querySelector('#site-mode');
const enabled = document.querySelector('#enabled');
const darkness = document.querySelector('#darkness');
const imageBrightness = document.querySelector('#image-brightness');
const statusKeys = {
  active: 'statusActive',
  native: 'statusNative',
  disabled: 'statusDisabled',
};
let tabId;
let unavailableKey = 'statusUnavailable';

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
chrome.commands.getAll().then(commands => {
  const key = commands.find(command => command.name === 'toggle-site')?.shortcut;
  document.querySelector('#shortcut-label').textContent = key
    ? message('shortcut', key) : message('shortcutUnset');
  shortcutEdit.textContent = message(key ? 'shortcutChange' : 'shortcutSet');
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

async function refresh(page) {
  const version = ++refreshVersion;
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
  showStatus(page === undefined ? await pageStatus() : page);
}

function showStatus(page) {
  status.textContent = message(page ? statusKeys[page.state] ?? 'statusPending' : unavailableKey);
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
    showStatus(payload);
  }
});

(async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  tabId = tab?.id;
  let page = await pageStatus();
  if (!page && tab?.status === 'loading') {
    await new Promise(resolve => setTimeout(resolve, 350));
    page = await pageStatus();
  }
  if (isWebPage(tab?.pendingUrl || tab?.url)) unavailableKey = 'statusReload';
  hostname = page?.hostname ?? '';
  site.textContent = hostname === 'file' ? message('localFiles') : hostname
    || (tab?.url ? new URL(tab.url).hostname : '') || message('extensionName');
  await refresh(page);
})().catch(() => { error.hidden = false; });
