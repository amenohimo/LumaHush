import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { accessSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as wait } from 'node:timers/promises';

const store = fileURLToPath(new URL('../', import.meta.url));
const extension = resolve(store, '../extension');
const brave = 'C:/Program Files/BraveSoftware/Brave-Browser/Application/brave.exe';
const names = ['01-bright-pages', '02-dark-sites', '03-true-colors', '04-per-site'];
const headlines = {
  en: [
    ['Bright pages, ', 'quietly dimmed.'],
    ['Dark sites ', 'stay as they are.'],
    ['Photos keep their ', 'true colors.'],
    ['One click ', 'per site.'],
  ],
  ja: [
    ['明るいページを', '静かに暗く'],
    ['暗いサイトは', 'そのまま'],
    ['写真は', '本来の色のまま'],
    ['サイトごとに', 'ワンクリック'],
  ],
};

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

async function until(read) {
  for (let i = 0; i < 100; i++) {
    const value = await read();
    if (value) return value;
    await wait(80);
  }
  throw new Error('Timed out waiting for ' + read);
}

async function render(lang) {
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
      const size = (width, height) => call('Emulation.setDeviceMetricsOverride', {
        width, height, deviceScaleFactor: 1, mobile: false,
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
    const page = await attach((await send('Target.createTarget', { url: 'about:blank' })).targetId);
    const set = values => sw.evaluate('chrome.storage.sync.set(' + JSON.stringify(values) + ')');
    async function demo(name, state) {
      const host = name === 'night' ? 'night-atlas.test' : 'ridge-notes.test';
      const url = 'http://' + host + ':' + server.address().port + '/' + name + '.html?lang=' + lang;
      if (name === 'gallery') await page.size(548, 444);
      else await page.size(1088, 536);
      await page.call('Page.navigate', { url });
      await until(() => page.evaluate('location.href === ' + JSON.stringify(url)
        + ' && document.readyState === "complete" && document.documentElement.dataset.lumahushState === "' + state + '"'));
      await page.evaluate('Promise.all([...document.images].map(i=>i.decode()))');
      await wait(550);
      return page.capture();
    }
    async function popup(host) {
      await page.call('Page.bringToFront');
      await sw.evaluate('chrome.tabs.create({active:false,url:' + JSON.stringify(popupURL) + '})');
      const tab = await until(async () => (await targets()).find(t => t.url === popupURL));
      const ui = await attach(tab.targetId);
      await ui.size(352, 600);
      await until(() => ui.evaluate('document.querySelector("#site")?.textContent === ' + JSON.stringify(host)
        + ' && !document.querySelector(".shortcut").hidden && !document.querySelector("#site-mode").disabled'));
      const key = await sw.evaluate('chrome.commands.getAll().then(a=>a.find(c=>c.name==="toggle-site").shortcut)');
      if (!['Alt+Shift+L', 'Shift+Alt+L'].includes(key)) throw new Error('Unexpected shortcut: ' + key);
      // Brave reports the same binding in Shift+Alt order. Use the listing's spelling.
      await ui.evaluate('document.querySelector("#site-key").textContent = "Alt+Shift+L";'
        + 'const hint = document.querySelector("#hint"); hint.textContent = hint.textContent.replace("Shift+Alt+L", "Alt+Shift+L")');
      const height = await ui.evaluate('Math.ceil(document.querySelector("main").getBoundingClientRect().height)');
      await ui.call('Page.bringToFront');
      await ui.size(352, height);
      const src = await ui.capture();
      await send('Target.closeTarget', { targetId: tab.targetId });
      return { src, height };
    }
    await set({ enabled: false });
    const light = await demo('article', 'disabled');
    await demo('gallery', 'disabled');
    await page.evaluate('document.documentElement.style.filter="invert(1)"');
    const inverted = await page.capture();
    await set({ enabled: true, darkness: 1, imageBrightness: 90 });
    const article = await demo('article', 'active');
    const night = await demo('night', 'native');
    const auto = await popup('night-atlas.test');
    const colors = await demo('gallery', 'active');
    await set({ darkness: 2, 'site:ridge-notes.test': 'always' });
    const deep = await demo('article', 'active');
    const always = await popup('ridge-notes.test');
    const board = await attach((await send('Target.createTarget', { url: 'about:blank' })).targetId);
    await board.size(1280, 800);
    const icon = 'data:image/png;base64,' + readFileSync(join(extension, 'icons/48.png')).toString('base64');
    for (const [i, src] of [article, night, colors, deep].entries()) {
      const html = layout(lang, i, { src, icon, light, inverted, popup: i === 1 ? auto : always });
      await board.evaluate('document.open();document.write(' + JSON.stringify(html) + ');document.close()');
      await board.evaluate('Promise.all([...document.images].map(i=>i.decode()))');
      const png = Buffer.from((await board.capture()).split(',')[1], 'base64');
      if (png[24] !== 8 || png[25] !== 2 || png.readUInt32BE(16) !== 1280 || png.readUInt32BE(20) !== 800) {
        throw new Error('Expected 1280x800 RGB PNG');
      }
      const file = join(store, 'screenshots', lang === 'ja' ? 'ja' : '', names[i] + '.png');
      outputs.set(file, png);
    }
  } finally {
    if (child.exitCode === null) await send('Browser.close').catch(() => child.kill());
    await closed;
    rmSync(profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 });
  }
}

const outputs = new Map();
accessSync(brave);
server.listen(0, '127.0.0.1');
await once(server, 'listening');
try {
  for (const lang of ['en', 'ja']) await render(lang);
  for (const [file, png] of outputs) {
    writeFileSync(file, png);
    console.log(file);
  }
} finally {
  server.close();
}

function layout(lang, index, { src, icon, light, inverted, popup }) {
  const [lead, accent] = headlines[lang][index];
  const domain = index === 1 ? 'night-atlas.test' : 'ridge-notes.test';
  const width = Math.min(index === 1 ? 378 : 404, 352 * 518 / popup.height);
  const browser = `
    <section class="browser">
      <div class="toolbar"><i></i><span>${domain}</span><img src="${icon}"></div>
      <img src="${src}">
      ${index === 0 ? `<img class="before" src="${light}"><div class="divider"><b></b></div>`
        : `<img class="popup" width="${Math.floor(width)}" src="${popup.src}">`}
    </section>`;
  const gallery = `
    <div class="pair">
      <div><label><i></i>${lang === 'ja' ? '単純な反転' : 'Simple inversion'}</label>
        <section><img src="${inverted}"></section></div>
      <div><label><i></i>LumaHush</label><section><img src="${src}"></section></div>
    </div>`;
  return `<!doctype html><html lang="${lang}"><meta charset="utf-8"><style>
    * { box-sizing:border-box }
    body { margin:0; height:800px; background:radial-gradient(ellipse 50% 100% at 50% 90%,#233c3d,transparent 100%),#14181c;
      color:#eff1f2; font:600 25px system-ui,"Yu Gothic UI",Meiryo,sans-serif; text-align:center }
    .brand { position:absolute; top:33px; width:100%; display:flex; gap:12px; align-items:center;
      justify-content:center; letter-spacing:-.035em }
    .brand img { width:38px }
    h1 { position:absolute; top:81px; width:100%; margin:0; font-size:60px; font-weight:600;
      line-height:80px; letter-spacing:-.045em }
    h1:lang(ja) { font-size:56px; font-weight:700; letter-spacing:-.025em }
    em, .pair div+div label { color:#90e4c4; font-style:normal }
    section { border:1px solid #424951; border-radius:19px; overflow:hidden; position:relative;
      box-shadow:0 20px 48px #0005; background:#14171c }
    img { display:block }
    .browser { position:absolute; top:185px; left:95px }
    .toolbar { display:grid; place-items:center; height:46px; background:#303640; color:#c3cbd2;
      font-size:14px; position:relative }
    .toolbar i { position:absolute; left:22px; width:10px; height:10px; border-radius:50%;
      background:#aeb7c2; box-shadow:17px 0 #aeb7c2,34px 0 #aeb7c2 }
    .toolbar span { width:481px; line-height:28px; background:#222831; border-radius:24px }
    .toolbar img { position:absolute; right:21px; width:29px }
    .before { position:absolute; top:46px; left:0; clip-path:inset(0 713px 0 0) }
    .divider { position:absolute; left:374px; top:46px; bottom:0; width:2px; background:#eff1f2 }
    b { position:absolute; top:193px; left:-22px; width:46px; height:46px; border-radius:50%;
      background:#eff1f2; box-shadow:0 4px 16px #0005 }
    b:before,b:after { content:""; position:absolute; top:18px; left:14px; width:8px; height:8px;
      border:solid #14171c; border-width:0 0 2px 2px; transform:rotate(45deg) }
    b:after { left:22px; transform:rotate(225deg) }
    .popup { position:absolute; top:51px; right:12px; border-radius:16px; box-shadow:0 0 0 1px #343b44,0 16px 48px #0007 }
    .pair { position:absolute; top:205px; left:72px; display:flex; gap:36px }
    label { height:53px; display:flex; align-items:center; justify-content:center; gap:10px }
    label i { width:22px; height:22px; border:2px solid currentColor; border-radius:50%;
      background:linear-gradient(90deg,currentColor 50%,transparent 50%) }
    div+div label i { background:none }
    div+div label i:after { content:""; display:block; margin:4px 3px; width:10px; height:5px;
      border:solid currentColor; border-width:0 0 2px 2px; transform:rotate(-45deg) }
    svg { position:absolute; top:0; left:0 }
  </style><body>
    <svg width="1280" height="800" fill="#90e4c4">
      <g fill="none" stroke="#90e4c4" stroke-opacity=".075" transform="rotate(-13 640 480)">
        <ellipse cx="640" cy="480" rx="765" ry="348"/><ellipse cx="640" cy="515" rx="753" ry="324"/>
      </g>
      <path id="star" d="M0 -12 Q1 -1 12 0 Q1 1 0 12 Q-1 1 -12 0 Q-1 -1 0 -12" transform="translate(1164 146)"/>
      <use href="#star" transform="translate(1186 125) scale(.56) translate(-1164 -146)"/>
      <use href="#star" transform="translate(151 141) scale(.32) translate(-1164 -146)"/>
      <use href="#star" transform="translate(43 347) scale(.62) translate(-1164 -146)"/>
      <use href="#star" transform="translate(1238 583) scale(.36) translate(-1164 -146)"/>
    </svg>
    <div class="brand"><img src="${icon}">LumaHush</div>
    <h1>${lead}<em>${accent}</em></h1>
    ${index === 2 ? gallery : browser}
  </body></html>`;
}
