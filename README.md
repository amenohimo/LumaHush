# LumaHush – Smart Dark Mode

**Less glare. True colors.** / 眩しさを抑え　色彩はそのままに

LumaHush is a Chrome extension that darkens bright web pages for late-night browsing, leaves sites that are already dark untouched, and keeps photos and videos in their true colors.

- Only bright pages are darkened — every page is checked first.
- Photos, videos and canvases keep their colors (line art and text images are darkened with the page).
- No white flash while pages load.
- Settings sync across your computers with Chrome sync.
- Per-site mode: Auto / Always dark / Off. Press `Alt+Shift+L` to turn LumaHush off for this site. Press again to return to Automatic. Choose “Change” in the popup to assign a shortcut for turning LumaHush on or off everywhere.
- No data collection, no network requests, no third-party libraries.

Works with Chrome, Brave, Edge and other Chromium-based browsers (Chrome 120+).

## 日本語

LumaHush は、夜のブラウジングで明るいページだけを暗くする Chrome 拡張機能です。元から暗いサイトはそのまま表示し、写真や動画は本来の色のまま表示します。設定は Chrome の同期で別のパソコンにも引き継がれます。データの収集や外部への通信はありません。

## Development

No build step and no dependencies.

1. Open `chrome://extensions`, turn on Developer mode, and choose **Load unpacked** → `extension/`.
2. Run the unit tests: `node --test tests/`
3. Manual test pages are in `tests/pages/` (serve them over `http://`, e.g. any local static server).
4. Build the store package: `node scripts/package.mjs` → `dist/lumahush-<version>.zip`
5. Run `node store/tools/screenshots.mjs` on Windows with Brave installed to regenerate all eight English and Japanese images in `store/screenshots/`.

## Repository layout

| Path | Contents |
| --- | --- |
| `extension/` | The extension itself (this folder is zipped for the store) |
| `tests/` | Unit tests (`node:test`) and manual test pages |
| `site/` | Landing page and privacy policy (static, GitHub Pages ready) |
| `store/` | Chrome Web Store images (screenshots, promo tile, marquee) and demo pages |
| `design/` | Icon source and design assets |
| `docs/` | Spec, store listing text, design notes, color accuracy, known issues |

## Privacy

See [docs/PRIVACY.md](docs/PRIVACY.md) / [site/privacy.html](site/privacy.html).

## Known issues

See [docs/KNOWN_ISSUES.md](docs/KNOWN_ISSUES.md).

## License

[MIT](LICENSE)
