import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { writeFileSync, mkdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { join, extname } from 'node:path';
import { tmpdir } from 'node:os';
import { setTimeout as wait } from 'node:timers/promises';
import { withBrave } from './brave.mjs';

const out = join(tmpdir(), 'lumahush-contrast', 'fixtures');
mkdirSync(out, { recursive: true });
const types = { '.js': 'text/javascript', '.html': 'text/html; charset=utf-8', '.css': 'text/css',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.webm': 'video/webm' };
const server = createServer(async (req, res) => {
  try {
    if (!/^\/(tests\/pages\/(assets\/)?|store\/demo\/assets\/)[\w-]+\.\w+$/.test(req.url)) throw Error();
    const data = await readFile(new URL('../..' + req.url, import.meta.url));
    res.writeHead(200, { 'Content-Type': types[extname(req.url)] });
    res.end(data);
  } catch {
    res.writeHead(404).end();
  }
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
try {
  await withBrave(async tab => {
    const p = await tab();
    const get = selector => 'document.querySelector("' + selector + '")';
    const marked = selector => p.evaluate(get(selector) + '.hasAttribute("data-lumahush-background")');
    const capture = async name => {
      const { data } = await p.call('Page.captureScreenshot', { format: 'png' });
      writeFileSync(join(out, name + '.png'), Buffer.from(data, 'base64'));
    };
    for (const key of ['contrast', 'media', 'bands', 'cards']) {
      await p.call('Page.navigate', { url: 'http://127.0.0.1:' + server.address().port + '/tests/pages/' + key + '.html' });
      await wait(1400);
      assert.equal(await p.evaluate('document.documentElement.dataset.lumahushState'), key === 'cards' ? 'native' : 'active');
      await capture(key);
      if (key === 'contrast') {
        assert.equal(await marked('article'), false);
        assert.equal(await marked('.hero'), true);
        assert.equal(await p.evaluate(get('.icon') + '.hasAttribute("data-lumahush-line-art")'), true);
        assert.equal(await p.evaluate(get('.tag') + '.dataset.lumahushText'), 'label');
        assert.equal(await p.evaluate(get('.link') + '.dataset.lumahushText'), 'ink');
        assert.equal(await p.evaluate(get('.overlay h2') + '.dataset.lumahushText'), 'overlay');
      }
      if (key === 'media') {
        assert.equal(await marked('.background'), true);
        assert.equal(await marked('#dynamic-background'), false);
        for (const value of [true,false]) {
          await p.evaluate(get('#toggle-background') + '.click()');
          await wait(400);
          assert.equal(await marked('#dynamic-background'), value);
          await capture('dynamic-' + value);
        }
      }
      if (key === 'bands') {
        assert.equal(await marked('.photo'), true);
        assert.deepEqual(await p.evaluate('[...document.querySelectorAll("header, header > .search, section, #outer, #outer > div")].map(e=>e.dataset.lumahushSurface || "-")'),
          ['dark', 'light', '-', '-', '-', 'dark', 'dark']);
      }
      console.log(key, 'OK');
    }
  });
} finally {
  server.close();
}
