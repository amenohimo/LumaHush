import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { accessSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as wait } from 'node:timers/promises';

export const store = fileURLToPath(new URL('../', import.meta.url));
export const extension = resolve(store, '../extension');
const brave = 'C:/Program Files/BraveSoftware/Brave-Browser/Application/brave.exe';

const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.png': 'image/png' };
const server = createServer((req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname;
  if (!/^\/(?:article\.html|night\.html|gallery\.html|demo\.css|locale\.js|assets\/[a-z]+\.png)$/.test(path)) {
    return res.writeHead(404).end();
  }
  res.setHeader('Content-Type', types[extname(path)]);
  res.end(readFileSync(join(store, 'demo', path)));
});

// Chromium's private debugging pipe carries NUL-delimited JSON on descriptors 3/4.
function connect(child) {
  let serial = 0;
  let buffer = '';
  const pending = new Map();
  child.stdio[4].setEncoding('utf8').on('data', chunk => {
    buffer += chunk;
    let end;
    while ((end = buffer.indexOf('\0')) >= 0) {
      const message = JSON.parse(buffer.slice(0, end));
      buffer = buffer.slice(end + 1);
      pending.get(message.id)?.(message);
    }
  });
  return (method, params = {}, sessionId) => new Promise((done, fail) => {
    const id = ++serial;
    const timer = setTimeout(() => fail(new Error(method + ' timed out ' + params.expression?.slice(0,70))), 30000);
    pending.set(id, ({ result, error }) => {
      clearTimeout(timer);
      pending.delete(id);
      if (error) fail(new Error(method + ': ' + error.message));
      else done(result);
    });
    child.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + '\0');
  });
}

export async function until(read) {
  for (let i = 0; i < 100; i++) {
    const value = await read();
    if (value) return value;
    await wait(80);
  }
  throw new Error('Timed out waiting for ' + read);
}

async function withBrowser(lang, render) {
  const profile = mkdtempSync(join(tmpdir(), 'lumahush-store-'));
  const child = spawn(brave, [
    '--user-data-dir=' + profile, '--headless=new', '--remote-debugging-pipe',
    '--lang=' + lang, '--no-first-run', '--disable-sync', '--disable-background-networking',
    '--disable-extensions-except=' + extension, '--load-extension=' + extension,
    '--force-color-profile=srgb', '--hide-scrollbars', '--no-proxy-server',
    '--host-resolver-rules=MAP *.test 127.0.0.1', 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'], windowsHide: true });
  const closed = once(child, 'close');
  const send = connect(child);
  try {
    const targets = async () => (await send('Target.getTargets')).targetInfos;
    const worker = await until(async () => (await targets()).find(t => t.url.endsWith('/src/background.js')));
    const popupURL = worker.url.replace('src/background.js', 'popup/popup.html');
    async function attach(targetId) {
      const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
      const call = (method, params) => send(method, params, sessionId);
      const evaluate = async expression => {
        const { result, exceptionDetails } = await call('Runtime.evaluate', {
          expression, returnByValue: true, awaitPromise: true,
        });
        if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
        return result.value;
      };
      const size = (width, height, deviceScaleFactor = 1) => call('Emulation.setDeviceMetricsOverride', {
        width, height, deviceScaleFactor, mobile: false,
      });
      const capture = async () => {
        await evaluate('document.fonts.ready.then(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(true)))))');
        return 'data:image/png;base64,' + (await call('Page.captureScreenshot', { format: 'png' })).data;
      };
      return { call, evaluate, size, capture };
    }
    const sw = await attach(worker.targetId);
    const locale = await until(() => sw.evaluate('globalThis.chrome?.i18n?.getUILanguage()'));
    if (!locale.startsWith(lang)) throw new Error('Unexpected locale: ' + locale);
    const newTab = async () => attach((await send('Target.createTarget', { url: 'about:blank' })).targetId);
    const page = await newTab();
    const set = values => sw.evaluate('chrome.storage.sync.set(' + JSON.stringify(values) + ')');
    async function demo(name, state, scale = 1) {
      const host = name === 'night' ? 'night-atlas.test' : 'ridge-notes.test';
      const url = 'http://' + host + ':' + server.address().port + '/' + name + '.html?lang=' + lang;
      if (name === 'gallery') await page.size(548, 444, scale);
      else await page.size(1088, 536, scale);
      await page.call('Page.navigate', { url });
      await until(() => page.evaluate('location.href === ' + JSON.stringify(url)
        + ' && document.readyState === "complete" && document.documentElement.dataset.lumahushState === "' + state + '"'));
      await page.evaluate('Promise.all([...document.images].map(i=>i.decode()))');
      await wait(550);
      return page.capture();
    }
    async function popup(host, scale = 1, use = (ui, snapshot) => snapshot()) {
      await page.call('Page.bringToFront');
      await sw.evaluate('chrome.tabs.create({active:false,url:' + JSON.stringify(popupURL) + '})');
      const tab = await until(async () => (await targets()).find(t => t.url === popupURL));
      const ui = await attach(tab.targetId);
      await ui.size(352, 600, scale);
      await until(() => ui.evaluate('document.querySelector("#site")?.textContent === ' + JSON.stringify(host)
        + ' && !document.querySelector(".shortcut").hidden && !document.querySelector("#site-mode").disabled'));
      const key = await sw.evaluate('chrome.commands.getAll().then(a=>a.find(c=>c.name==="toggle-site").shortcut)');
      if (!['Alt+Shift+L', 'Shift+Alt+L'].includes(key)) throw new Error('Unexpected shortcut: ' + key);
      await ui.call('Page.bringToFront');
      async function snapshot() {
        // Brave reports the same binding in Shift+Alt order. Use the listing's spelling.
        await ui.evaluate('document.querySelector("#site-key").textContent = "Alt+Shift+L";'
          + '{ const hint = document.querySelector("#hint"); hint.textContent = hint.textContent.replace("Shift+Alt+L", "Alt+Shift+L") }');
        const height = await ui.evaluate('Math.ceil(document.querySelector("main").getBoundingClientRect().height)');
        await ui.size(352, height, scale);
        return { src: await ui.capture(), height };
      }
      try {
        return await use(ui, snapshot);
      } finally {
        await send('Target.closeTarget', { targetId: tab.targetId });
      }
    }
    await render({ lang, newTab, sw, page, set, demo, popup });
  } finally {
    if (child.exitCode === null) await send('Browser.close').catch(() => child.kill());
    await closed;
    rmSync(profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 });
  }
}

export async function renderLocales(render) {
  accessSync(brave);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    for (const lang of ['en', 'ja']) await withBrowser(lang, render);
  } finally {
    server.close();
  }
}
