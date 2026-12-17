// node store/tools/video.mjs  (Windows, Brave, FFmpeg and FFprobe)
// --preview renders only the review frames into dist/video/preview.
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { accessSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { renderLocales, store, until } from './capture.mjs';

const ffmpeg = process.env.FFMPEG || 'O:/_Programs/ffmpeg/ffmpeg.exe';
const ffprobe = join(dirname(ffmpeg), 'ffprobe.exe');
const output = resolve(store, '../dist/video');
const screens = resolve(store, '../docs/screens/video');
const preview = process.argv.includes('--preview');
const fps = 30;
const frames = 31 * fps;
const samples = [
  [70, '01-bright-pages'], [228, '02-dark-sites'], [394, '03-true-colors'],
  [531, '04a-per-site'], [594, '04b-shortcut'], [738, '05-sync'], [873, '06-end'],
];

async function press(tab, key, code, virtualKey, modifiers = 0) {
  for (const type of ['rawKeyDown', 'keyUp']) {
    await tab.call('Input.dispatchKeyEvent', {
      type, key, code, modifiers, windowsVirtualKeyCode: virtualKey, nativeVirtualKeyCode: virtualKey,
    });
  }
}

async function crop(tab, { x, y, width, height }) {
  const clip = { x, y, width, height, scale: 1 };
  const { data } = await tab.call('Page.captureScreenshot', { format: 'png', clip });
  return 'data:image/png;base64,' + data;
}

async function shoot({ lang, demo, set, page, popup, sw }) {
  const state = value => until(() => page.evaluate(
    `document.documentElement.dataset.lumahushState === "${value}"`));
  const host = 'ridge-notes.test';
  const scale = 1.375; // 1088 × 536 CSS pixels → 1496 × 737, no resampling.
  await set({ enabled: false });
  const night = await demo('night', 'disabled', scale);
  await set({ enabled: true });
  await state('native');
  if (night !== await page.capture()) throw new Error('Night Atlas changed when enabled');
  const native = await popup('night-atlas.test', 2);

  await set({ enabled: false });
  const original = await demo('gallery', 'disabled', 1.5);
  // Only the comparison on the left uses a plain CSS inversion.
  await page.evaluate('document.documentElement.style.filter="invert(1)"');
  const inverted = await page.capture();
  const light = await demo('article', 'disabled', scale);
  await set({ enabled: true });
  const colors = await demo('gallery', 'active', 1.5);
  const article = await demo('article', 'active', scale);

  const modes = await popup(host, 2, async (ui, snapshot) => {
    const auto = await snapshot();
    const target = await ui.evaluate(`(() => {
      const mode = document.querySelector('#site-mode');
      mode.focus();
      const r = mode.getBoundingClientRect();
      return { x: r.right - 14, y: r.top + r.height / 2 };
    })()`);
    await press(ui, 'End', 'End', 35);
    await state('disabled');
    await until(() => ui.evaluate(`document.querySelector('#status').textContent ===
      chrome.i18n.getMessage('statusSiteOff')`));
    await ui.evaluate('document.activeElement.blur()');
    return { auto: auto.src, off: (await snapshot()).src, target };
  });
  await page.call('Page.bringToFront');
  const disabled = await page.capture();
  await page.size(1088, 536, 2);
  // Send Alt + Shift + L through Brave itself, including its commands binding.
  await press(page, 'L', 'KeyL', 76, 1 | 8);
  await state('active');
  const notice = await until(() => page.evaluate(
    'document.querySelector(":popover-open")?.getBoundingClientRect().toJSON()'));
  const shortcut = await crop(page, notice);
  if (notice.right < 1000 || notice.top > 50 ||
      !await sw.evaluate(`chrome.storage.sync.get("site:${host}").then(v => v["site:${host}"] === "auto")`)) {
    throw new Error('Expected a top-right notice and Automatic mode');
  }

  // Crop the actual controls. The two devices illustrate sync without using an account.
  const settings = await popup(host, 2, async ui => {
    const clip = await ui.evaluate(`(() => {
      const top = Math.round(document.querySelector('.checkbox').getBoundingClientRect().top);
      const end = Math.round(document.querySelector('.shortcut').getBoundingClientRect().top);
      return { x: 0, y: top, width: 352, height: end - top };
    })()`);
    const medium = await crop(ui, clip);
    await ui.evaluate('document.querySelector("#darkness").focus()');
    await press(ui, 'End', 'End', 35);
    await until(() => sw.evaluate('chrome.storage.sync.get("darkness").then(v => v.darkness === 2)'));
    await ui.evaluate('document.activeElement.blur()');
    return { medium, deep: await crop(ui, clip) };
  });

  const image = (file, type) => `data:image/${type};base64,` + readFileSync(resolve(store, file)).toString('base64');
  console.log(`${lang}: Night Atlas unchanged, site off → Alt+Shift+L → auto, notice ${Math.round(notice.width)}×${notice.height}`);
  return {
    lang, light, article, night, native: native.src, original, inverted, colors, ...modes,
    disabled, shortcut, notice, ...settings,
    icon: image('../design/icon.svg', 'svg+xml'), dusk: image('demo/assets/dusk.png', 'png'),
  };
}

async function encode(file, pictures) {
  const process = spawn(ffmpeg, [
    '-hide_banner', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps),
    '-vcodec', 'png', '-i', 'pipe:0', '-an', '-c:v', 'libx264', '-preset', 'medium',
    '-crf', '15', '-g', '60', '-threads', '6', '-pix_fmt', 'yuv420p',
    '-vf', 'scale=out_color_matrix=bt709:out_range=tv',
    '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
    '-movflags', '+faststart', file,
  ], { stdio: ['pipe', 'ignore', 'inherit'], windowsHide: true });
  const done = once(process, 'close');
  await pipeline(pictures, process.stdin);
  const [code] = await done;
  if (code !== 0) throw new Error('FFmpeg exited with ' + code);
}

function checkAndExtract(dir, file, lang) {
  const probe = JSON.parse(execFileSync(ffprobe, [
    '-v', 'error', '-show_streams', '-of', 'json', file,
  ], { windowsHide: true, encoding: 'utf8' }));
  const [v] = probe.streams;
  if (probe.streams.length !== 1 || v.codec_name !== 'h264' || v.pix_fmt !== 'yuv420p' ||
      v.width !== 1920 || v.height !== 1080 || v.avg_frame_rate !== fps + '/1' ||
      Number(v.nb_frames) !== frames || Number(v.duration) !== frames / fps) {
    throw new Error('Unexpected video format: ' + JSON.stringify(probe.streams));
  }
  console.log(`${lang}: ${v.width}×${v.height} ${v.avg_frame_rate} fps ${v.codec_name} ${v.pix_fmt} ${v.duration}s, video only`);
  // Decode the actual delivery file, including the encode and chroma subsampling.
  const select = samples.map(([frame]) => `eq(n\\,${frame})`).join('+');
  execFileSync(ffmpeg, [
    '-v', 'error', '-i', file, '-vf', 'select=' + select, '-fps_mode', 'vfr',
    '-compression_level', '9', join(dir, lang + '-%d.png'),
  ], { windowsHide: true });
}

async function render(browser, dir) {
  const { lang } = browser;
  const assets = await shoot(browser);
  const board = await browser.newTab();
  await board.size(1920, 1080);
  const html = readFileSync(join(store, 'video/stage.html'), 'utf8');
  await board.evaluate('document.open();document.write(' + JSON.stringify(html) + ');document.close()');
  const intervals = await board.evaluate(`prepare(${JSON.stringify(assets)}, ${fps})`);
  async function picture(frame) {
    await board.evaluate(`seek(${frame})`);
    const { data } = await board.call('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true });
    return Buffer.from(data, 'base64');
  }
  if (preview) {
    for (const [frame, name] of samples) writeFileSync(join(dir, lang + '-' + name + '.png'), await picture(frame));
    return;
  }
  async function* pictures() {
    // Reuse unchanged frames without accumulating an uncompressed movie on disk.
    let last;
    for (let i = 0; i < frames; i++) {
      if (i === 0 || intervals.some(([start, end]) => start <= i && i <= end)) last = await picture(i);
      yield last;
      if ((i + 1) % (5 * fps) === 0) console.log(`${lang}: ${i + 1}/${frames}`);
    }
  }
  const mp4 = join(dir, `lumahush-promo-${lang}.mp4`);
  await encode(mp4, pictures());
  checkAndExtract(dir, mp4, lang);
}

mkdirSync(output, { recursive: true });
if (preview) {
  const dir = join(output, 'preview');
  mkdirSync(dir, { recursive: true });
  await renderLocales(browser => render(browser, dir));
} else {
  accessSync(ffmpeg);
  accessSync(ffprobe);
  const dir = mkdtempSync(join(output, 'render-'));
  try {
    await renderLocales(browser => render(browser, dir));
    mkdirSync(screens, { recursive: true });
    for (const lang of ['en', 'ja']) {
      const file = `lumahush-promo-${lang}.mp4`;
      renameSync(join(dir, file), join(output, file));
      for (const [i, [, name]] of samples.entries()) {
        renameSync(join(dir, `${lang}-${i + 1}.png`), join(screens, `${lang}-${name}.png`));
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
