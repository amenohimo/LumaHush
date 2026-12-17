import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { extension, renderLocales, store } from './capture.mjs';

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

const outputs = new Map();
await renderLocales(async ({ lang, page, set, demo, popup, newTab }) => {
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
  const board = await newTab();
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
});
for (const [file, png] of outputs) {
  writeFileSync(file, png);
  console.log(file);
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
