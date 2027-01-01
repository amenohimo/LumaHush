import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as wait } from 'node:timers/promises';

export async function withBrave(run) {
  const extension = fileURLToPath(new URL('../../extension', import.meta.url));
  const brave = process.env.BRAVE || 'C:/Program Files/BraveSoftware/Brave-Browser/Application/brave.exe';
  const profile = mkdtempSync(join(tmpdir(), 'lumahush-audit-'));
  const child = spawn(brave, ['--user-data-dir=' + profile, '--headless=new', '--remote-debugging-pipe',
    '--lang=ja', '--no-first-run', '--disable-sync', '--disable-extensions-except=' + extension,
    '--load-extension=' + extension, '--force-color-profile=srgb', '--hide-scrollbars', 'about:blank'],
    { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'], windowsHide: true });
  const closed = once(child, 'close').catch(() => {});
  let serial = 0, buffer = '';
  const pending = new Map();
  child.stdio[4].setEncoding('utf8').on('data', chunk => {
    buffer += chunk;
    let end;
    while ((end = buffer.indexOf('\0')) >= 0) {
      const response = JSON.parse(buffer.slice(0, end));
      buffer = buffer.slice(end + 1);
      pending.get(response.id)?.(response);
    }
  });
  function send(method, params = {}, sessionId) {
    return new Promise((resolve, reject) => {
      const id = ++serial;
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(method + ' timeout'));
      }, 30000);
      pending.set(id, ({ result, error }) => {
        clearTimeout(timer);
        pending.delete(id);
        if (error) reject(new Error(method + ': ' + error.message));
        else resolve(result);
      });
      child.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + '\0');
    });
  }
  async function attach(targetId) {
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const call = (m, p) => send(m, p, sessionId);
    async function evaluate(expression) {
      const { result, exceptionDetails } = await call('Runtime.evaluate',
        { expression, returnByValue: true, awaitPromise: true });
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
      return result.value;
    }
    return { call, evaluate, close: () => send('Target.closeTarget', { targetId }) };
  }
  async function tab() {
    const page = await attach((await send('Target.createTarget', { url: 'about:blank' })).targetId);
    await page.call('Emulation.setDeviceMetricsOverride',
      { width: 1366, height: 900, deviceScaleFactor: 1, mobile: false });
    await page.call('Page.enable');
    return page;
  }
  try {
    await once(child, 'spawn');
    for (let i = 0; i < 100; i++) {
      const worker = (await send('Target.getTargets')).targetInfos.find(t => t.url.endsWith('/src/background.js'));
      if (worker) {
        const { evaluate } = await attach(worker.targetId);
        for (let tries = 0; tries < 50; tries++) {
          if (await evaluate('!!globalThis.chrome?.storage?.sync').catch(() => false)) break;
          await wait(100);
        }
        return await run(tab, enabled => evaluate('chrome.storage.sync.set({enabled:' + enabled + '})'));
      }
      await wait(100);
    }
    throw new Error('LumaHush worker missing');
  } finally {
    if (child.pid && child.exitCode === null) await send('Browser.close').catch(() => child.kill());
    await closed;
    rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 250 });
  }
}
