// Serialized into the page. Keep a short label and the longest visible line per element.
export function visible() {
  const state = document.documentElement.dataset.lumahushState;
  if (/\/(sorry|captcha)(\/|$)|captcha|robot check|just a moment|access denied|ロボットでは|人間であること|403 forbidden|404 not found/i
    .test(location.pathname + ' ' + document.title + ' ' + document.body.innerText.slice(0, 250))
    || document.querySelector('input#captchacharacters, #challenge-running')) throw Error('challenge/error');
  const box = r => [r.x, r.y, r.width, r.height].map(Math.round);
  const media = [...document.querySelectorAll('img,video')].filter(e => e.checkVisibility({ opacityProperty: true }))
    .map(e => ({ tag: e.tagName, rect: box(e.getBoundingClientRect()), art: e.hasAttribute('data-lumahush-line-art') }))
    .filter(({ rect: [x,y,w,h] }) => w > 8 && h > 8 && x < innerWidth && y < innerHeight && x+w > 0 && y+h > 0);
  const nodes = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const lines = new Map();
  const range = new Range();
  while (nodes.nextNode()) {
    const t = nodes.currentNode, el = t.parentElement;
    if (!t.data.trim() || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    range.selectNodeContents(t);
    for (const r of range.getClientRects()) {
      if (r.width < 6 || r.height < 5 || r.top < 0 || r.left < 0 || r.right > innerWidth || r.bottom > innerHeight
        || r.width <= (lines.get(el)?.rect[2] || 0)) continue;
      const x = r.x + r.width / 2, y = r.y + r.height / 2;
      if (!el.contains(document.elementFromPoint(x, y))) continue;
      lines.set(el, { label: t.data.trim().slice(0, 35), rect: box(r), tag: el.tagName });
    }
  }
  for (const [el, line] of lines) {
    const [x,y,w,h] = line.rect;
    line.overlap = media.filter(({rect: [a,b,c,d]}) => a < x+w && x < a+c && b < y+h && y < b+d);
    line.color = getComputedStyle(el).color;
    line.layers = [];
    for (let p = el; p; p = p.parentElement) {
      const s = getComputedStyle(p);
      const marks = Object.fromEntries(Object.entries(p.dataset).filter(([k]) => k.startsWith('lumahush')));
      if (s.filter === 'none' && !Object.keys(marks).length && s.backgroundImage === 'none'
        && s.backgroundColor === 'rgba(0, 0, 0, 0)') continue;
      line.layers.push({ tag: p.tagName, rect: box(p.getBoundingClientRect()), marks, filter: s.filter,
        bg: s.backgroundColor, image: s.backgroundImage.split(/[?#]/)[0].slice(0, 130),
        size: s.backgroundSize, repeat: s.backgroundRepeat });
    }
  }
  return { state, scroll: scrollY, lines: [...lines.values()], media };
}

// Runs in a separate blank tab. No screenshot is exposed to the measured site.
export async function pixels(png, boxes, crop) {
  const img = new Image();
  img.src = 'data:image/png;base64,' + png;
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = img.width;
  canvas.height = img.height;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0);
  const linear = Array.from({ length: 256 }, (_, i) => {
    const c = i / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return boxes.map(([x,y,w,h]) => {
    if (crop) {
      const small = document.createElement('canvas');
      small.width = w + 24;
      small.height = h + 24;
      small.getContext('2d').drawImage(canvas, 12-x, 12-y);
      return small.toDataURL().split(',')[1];
    }
    const { data } = g.getImageData(x,y,w,h);
    const values = [];
    for (let i = 0; i < data.length; i += 4) {
      values.push(0.2126 * linear[data[i]] + 0.7152 * linear[data[i+1]] + 0.0722 * linear[data[i+2]]);
    }
    values.sort((a,b) => a-b);
    const k = Math.floor(values.length * 0.03);
    const low = values[k], high = values.at(-1-k);
    return { low, high, ratio: (high + 0.05) / (low + 0.05) };
  });
}

export function classify(line) {
  if (line.layers.some(l => 'lumahushBackground' in l.marks)) return 'A';
  const rgb = s => s.match(/\d+/g)?.slice(0,3).map(Number) || [];
  const spread = c => Math.max(...c) - Math.min(...c);
  const bg = line.layers.find(l => l.bg.startsWith('rgb('));
  if (bg && spread(rgb(bg.bg)) > 125) return 'F';
  if (line.overlap.length && Math.min(...rgb(line.color)) > 200) return 'B';
  if (line.layers.some(l => l.marks.lumahushSurface)) return 'E';
  const c = rgb(line.color);
  if (spread(c) > 85) return 'G';
  if (spread(c) < 18 && Math.min(...c) >= 128) return 'D';
  return 'other';
}
