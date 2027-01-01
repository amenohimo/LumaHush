import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { withBrave } from './brave.mjs';
import { visible, pixels, classify } from './measure.mjs';
import pages from './pages.mjs';

const [folder, ...keys] = process.argv.slice(2);
if (!/^[\w-]+$/.test(folder || '')) throw Error('node tests/audit/run.mjs <run-name> [page keys]');
const out = join(tmpdir(), 'lumahush-contrast', folder);
mkdirSync(out, { recursive: true });
console.log(out);
const queue = keys.length ? keys : Object.keys(pages);

async function audit(page, enable, canvas, key) {
  const url = pages[key];
  if (!url) throw Error('unknown page');
  await enable(true);
  const nav = await page.call('Page.navigate', { url: new URL(url).href });
  if (nav.errorText) throw Error(nav.errorText);
  for (let i = 0; i < 60; i++) {
    if (await page.evaluate('document.readyState === "complete"').catch(() => false)) break;
    await wait(200);
  }
  await wait(2500);
  async function capture(enabled, top) {
    await enable(enabled);
    await wait(600);
    await page.evaluate('scrollTo({top:' + top + ',behavior:"instant"})');
    await wait(1200);
    const info = await page.evaluate('(' + visible + ')()');
    if (!(enabled ? ['active','native'] : ['disabled']).includes(info.state)) throw Error('state ' + info.state);
    const { data } = await page.call('Page.captureScreenshot', { format: 'png' });
    const read = (boxes, crop) => canvas.evaluate('(' + pixels + ')("' + data + '",' + JSON.stringify(boxes) + ',' + crop + ')');
    const stats = await read(info.lines.map(l => l.rect), false);
    info.lines.forEach((line,i) => line.stats = stats[i]);
    return { info, data, read };
  }
  for (const top of [0,720]) {
    const on = await capture(true, top);
    const off = await capture(false, on.info.scroll);
    if (Math.abs(on.info.scroll - off.info.scroll) > 1) throw Error('scroll moved');
    const base = join(out, key + '-' + top);
    const lines = [];
    for (const line of on.info.lines) {
      const match = off.info.lines.find(other => line.tag === other.tag && line.label === other.label
        && line.rect.every((v,i) => Math.abs(v - other.rect[i]) <= 1));
      if (!match) continue;
      const a = line.stats.ratio, b = match.stats.ratio;
      const flag = (a < 3 && b >= 4.5) || a < b / 2;
      lines.push({ ...line, off: match.stats, flag, pattern: classify(line) });
    }
    const flags = lines.filter(l => l.flag);
    for (const [name, shot] of Object.entries({ on, off })) {
      writeFileSync(base + '-' + name + '.png', Buffer.from(shot.data, 'base64'));
      const crops = await shot.read(flags.map(l => l.rect), true);
      crops.forEach((data,i) => writeFileSync(base + '-' + i + '-' + name + '.png', Buffer.from(data, 'base64')));
    }
    const { state, scroll, media } = on.info;
    writeFileSync(base + '.json', JSON.stringify({ state, scroll, media, lines }, null, 2));
    console.log(key, top, scroll, state, lines.length, flags.length);
  }
}

async function worker(tab, enable) {
  const canvas = await tab();
  while (queue.length) {
    const key = queue.shift();
    const page = await tab();
    try {
      await audit(page, enable, canvas, key);
    } catch (error) {
      console.error(key, error.message.split('\n')[0]);
    } finally {
      await page.close();
    }
  }
}
await Promise.all(Array.from({ length: Math.min(3, queue.length) }, () => withBrave(worker)));
