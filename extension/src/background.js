importScripts('settings.js');

function clearBadge(tabId) {
  chrome.action.setBadgeText({ tabId, text: '' }).catch(() => {});
}

chrome.tabs.onUpdated.addListener((tabId, change) => {
  if (change.status === 'loading') clearBadge(tabId);
});

chrome.runtime.onMessage.addListener((message, sender) => {
  if (message.type !== 'lumahush-state' || sender.frameId !== 0 || !sender.tab) return;
  const tabId = sender.tab.id;
  const text = message.state === 'active' ? chrome.i18n.getMessage('badgeActive') : '';
  chrome.action.setBadgeText({ tabId, text }).catch(() => {});
});

let shortcut = Promise.resolve();
chrome.commands.onCommand.addListener((command, tab) => {
  if (command !== 'toggle-site') return;
  shortcut = shortcut.then(async () => {
    const active = tab ?? (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
    if (active?.id == null) return;
    const page = await chrome.tabs.sendMessage(active.id, { type: 'lumahush-status' }, { frameId: 0 });
    if (!page?.hostname) return;

    const key = LumaHushSettings.siteKey(page.hostname);
    const values = await chrome.storage.sync.get(key);
    const { mode } = LumaHushSettings.sanitize(values, page.hostname);
    const turnOff = mode === 'always' || (mode === 'auto' && page.state === 'active');
    await chrome.storage.sync.set({ [key]: turnOff ? 'off' : 'always' });
  }).catch(() => {
    // Restricted pages have no content script.
  });
});
