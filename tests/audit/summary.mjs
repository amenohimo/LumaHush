import { readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { classify } from './measure.mjs';

const root = join(tmpdir(), 'lumahush-contrast');
const folders = process.argv.slice(2).map(f => join(root, f));
const files = folders.map(f => readdirSync(f).filter(name => name.endsWith('.json')));
const common = files[0].filter(name => files.every(list => list.includes(name)));
const complete = common.filter(name => ['0','720'].every(y => common.includes(name.replace(/\d+.json$/, y + '.json'))));
const baseline = new Map();
for (const folder of folders) {
  const totals = {}, native = new Set();
  let count = 0, matched = 0, improved = 0;
  for (const file of complete) {
    const { state, lines } = JSON.parse(readFileSync(join(folder,file)));
    if (folder === folders[0]) {
      baseline.set(file, lines.filter(l => l.off.ratio >= 4.5 && l.stats.ratio < 3));
    } else {
      for (const original of baseline.get(file)) {
        const candidates = lines.filter(l => l.tag === original.tag && l.label === original.label &&
          l.rect.every((v, i) => Math.abs(v - original.rect[i]) <= 1));
        if (candidates.length !== 1) continue;
        matched++;
        if (candidates[0].stats.ratio >= 4.5) improved++;
      }
    }
    if (state === 'native') native.add(file.split('-')[0]);
    count += lines.length;
    lines.filter(l => l.flag).forEach((line,i) => {
      const { label, color, stats, off } = line;
      const pattern = classify(line);
      const k = pattern;
      const group = totals[k] ??= { count: 0, below3: 0, below45: 0 };
      group.count++;
      if (stats.ratio < 3 && off.ratio >= 4.5) group.below3++;
      if (stats.ratio < 4.5 && off.ratio >= 4.5) group.below45++;
      if (process.env.DETAIL) console.log(file.slice(0,-5) + '-' + i, pattern, label.slice(0,15), color,
        off.ratio.toFixed(2), stats.ratio.toFixed(2));
    });
  }
  console.log(folder, complete.length / 2, [...native], count, totals);
  if (folder !== folders[0]) console.log({ matched, improved });
}
