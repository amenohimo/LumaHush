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
  const off = message.state === 'disabled' && message.off;
  const text = off ? chrome.i18n.getMessage('badgeOff')
    : message.state === 'active' ? chrome.i18n.getMessage('badgeActive') : '';
  chrome.action.setBadgeBackgroundColor({ tabId, color: off ? '#697480' : '#24634f' }).catch(() => {});
  chrome.action.setBadgeText({ tabId, text }).catch(() => {});
});

let shortcut = Promise.resolve();
chrome.commands.onCommand.addListener((command, tab) => {
  if (command !== 'toggle-site' && command !== 'toggle-enabled') return;
  shortcut = shortcut.then(async () => {
    const active = tab ?? (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
    const notify = key => chrome.tabs.sendMessage(active.id,
      { type: 'lumahush-notice', key }, { frameId: 0 });
    if (command === 'toggle-enabled') {
      const enabled = (await chrome.storage.sync.get('enabled')).enabled === false;
      await chrome.storage.sync.set({ enabled });
      if (active?.id != null) await notify(enabled ? 'noticeOn' : 'noticeOff');
      return;
    }
    if (active?.id == null) return;
    const page = await chrome.tabs.sendMessage(active.id, { type: 'lumahush-status' }, { frameId: 0 });
    if (!page?.hostname) return;

    const key = LumaHushSettings.siteKey(page.hostname);
    const values = await chrome.storage.sync.get(key);
    const { mode } = LumaHushSettings.sanitize(values, page.hostname);
    const next = LumaHushSettings.nextMode(mode);
    await chrome.storage.sync.set({ [key]: next });
    await notify(next === 'off' ? 'noticeSiteOff' : 'noticeAuto');
  }).catch(() => {
    // Restricted pages have no content script.
  });
});
