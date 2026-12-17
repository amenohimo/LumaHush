# Chrome ウェブストア掲載文

## English (default)

**Name:** LumaHush – Smart Dark Mode

**Summary (≤132 chars):**
Dims bright pages at night, leaves dark sites untouched, and keeps your photos and videos in their true colors.

**Description:**

Less glare. True colors.

A white page at 2 a.m. hurts. LumaHush quietly turns bright websites dark — without the usual side effects of simple inverting.

• Only bright pages are darkened
LumaHush checks each page first. Sites that already have a dark theme are left exactly as their designers intended, so a dark page never flips to a blinding white one.

• Photos and videos keep their real colors
Images, videos, and canvases are not inverted. Faces look like faces, and your photos stay true. They are only dimmed slightly, so a white photo does not glare at night (adjustable).

• No white flash
Pages are darkened from the very first moment of loading, and LumaHush remembers each site, so you are not hit by a white screen while a page loads.

• Your settings follow you
Your preferences are saved with Chrome sync, so LumaHush behaves the same on every computer you sign in to.

• Per-site control
Set any site to Auto, Always dark, or Off. Press Alt+Shift+L to turn LumaHush off for this site. Press again to return to Automatic. Choose “Change” in the popup to assign a shortcut for turning LumaHush on or off everywhere.

• Private and light
No data collection, no analytics, no network requests. Everything runs locally in your browser. No third-party libraries.

Works with Chrome, Brave, Edge, and other Chromium-based browsers.

**Category:** Accessibility（日本語の画面では「ユーザー補助機能」）

**Store icon:** `store/icon-128.png`（96×96 の絵に 16px の透明な余白。拡張機能の `extension/icons/128.png` は余白が無いので使わない）

**Single purpose description (for review):**
LumaHush displays bright web pages with a dark color scheme to reduce glare, while leaving pages that are already dark and media such as images and videos unchanged.

**Permission justifications:**
- `storage`: Saves the user's settings (on/off, per-site mode, brightness) and syncs them across the user's own browsers with Chrome sync. Also caches whether each site is bright or dark to prevent a white flash on load.
- Host permissions / content script on all URLs: The extension must run on every page the user visits to detect whether the page is bright and apply the dark style before the page is painted. No page content is collected or transmitted.
- `activeTab`（使う場合）: Lets the popup show and change the setting for the site in the current tab.
- Remote code: No. All code is packaged in the extension.

**Data usage disclosure:** Does not collect or use any user data.

**Privacy policy URL:** https://amenohimo.github.io/LumaHush/privacy.html

**Homepage URL:** https://amenohimo.github.io/LumaHush/

**Support URL:** https://github.com/amenohimo/LumaHush/issues

## 日本語

**名前:** LumaHush – 自然なダークモード

**概要（132 文字以内）:**
夜の明るいページだけを暗くし、元から暗いサイトはそのまま。写真や動画は本来の色のまま表示します。

**説明:**

眩しさを抑え　色彩はそのままに

夜中に真っ白なページが表示されると、目にこたえます。LumaHush は、明るいサイトを静かに暗くします。単純な色の反転で起きる困りごとは起こしません。

• 明るいページだけを暗くします
ページごとに明るさを確かめます。元からダークテーマのサイトはそのまま表示するので、暗いページが反転して真っ白になることはありません。

• 写真や動画は本来の色のまま
画像・動画・キャンバスは反転しません。人の顔は自然な色のまま、写真も元の色で見られます。夜に白い写真がまぶしくないよう、明るさだけを少し抑えます（調整できます）。

• 読み込み時の白いチラつきを防ぎます
ページを読み込み始めた瞬間から暗く表示し、サイトごとの結果も覚えておくので、読み込み中に白い画面が光ることを防ぎます。

• 設定はどのパソコンでも同じ
設定は Chrome の同期で保存されるため、同じアカウントでログインした別のパソコンでも同じように使えます。

• サイトごとに選べます
サイトごとに「自動」「常に暗くする」「使わない」を選べます。Alt+Shift+L で今のサイトを「使わない」にし、もう一度押すと「自動」に戻せます。全体の ON/OFF は、ポップアップの「変更」から自分でキーを割り当てられます。

• 軽くて、データを送りません
データの収集・解析・外部への通信は一切ありません。すべてブラウザの中だけで動きます。外部のライブラリも使っていません。

Chrome、Brave、Edge など Chromium 系のブラウザで使えます。
