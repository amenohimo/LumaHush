// Screen for small graphics that lose contrast. Transparency and text in images
// cannot be established from a composite, so review these crops separately.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { withBrave } from './brave.mjs';
import { pixels } from './measure.mjs';

const dir = join(tmpdir(), 'lumahush-contrast', process.argv[2]);
await withBrave(async tab => {
  const canvas = await tab();
  let count = 0;
  for (const file of readdirSync(dir).filter(n => n.endsWith('.json'))) {
    const { media, state } = JSON.parse(readFileSync(join(dir,file)));
    if (state !== 'active') continue;
    const boxes = media.filter(m => !m.art && m.tag === 'IMG').map(m => m.rect)
      .filter(([x,y,w,h]) => x >= 0 && y >= 0 && x+w <= 1366 && y+h <= 900 && w <= 320 && h <= 120);
    if (!boxes.length) continue;
    count += boxes.length;
    const base = join(dir,file.slice(0,-5));
    const read = (mode, rects, crop) => {
      const data = readFileSync(base + '-' + mode + '.png', 'base64');
      return canvas.evaluate('(' + pixels + ')("' + data + '",' + JSON.stringify(rects) + ',' + crop + ')');
    };
    const on = await read('on', boxes, false), off = await read('off', boxes, false);
    const flags = boxes.filter((_,i) => on[i].ratio < 3 && off[i].ratio >= 4.5);
    if (!flags.length) continue;
    console.log(file, flags.length);
    for (const mode of ['on','off']) {
      const crops = await read(mode, flags, true);
      crops.forEach((data,i) => writeFileSync(base + '-img' + i + '-' + mode + '.png', Buffer.from(data, 'base64')));
    }
  }
  console.log(count, 'small images');
});
