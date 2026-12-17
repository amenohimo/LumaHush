# fixes-2 の Brave 確認

Windows の Brave を一時プロファイルで起動し、`--load-extension` で読み込んだ。ログインなし。標準の暗さ、画像 90%、自動、表示領域 1280×710 CSS px。試験ページは localhost から配信した。比較元は [調査時の画像](../../proposals/fixes-2.md) と main 取り込み直後の feae31d。

## 帯と画像カード

- [NURO](nuro.png) は左上から 1060×397。帯の地は調査時の #d5d5d5 から #1a1a1a になり、SONY の文字が見える。[ヨドバシ](yodobashi.png) は左上から 1265×141。高さ 31px の帯の地は #b0b0b0 から #333333 になった。いずれも調査時の inverse と同じ地色。実サイトの文字や配置には差がある。
- [帯の試験](bands.png) では黒い帯と白い検索欄が暗くなり、白いロゴは明るいまま。固定表示を含む帯と既存の filter を持つ帯は補正対象外で、ページ全体の変換により明るく見える。固定要素を最初の帯に移すと帯の補正が外れ、印は左 8px、上 6px のまま。削除後に補正が戻った。
- 灰色 180 の canvas は帯直下と白い子の中の両方で、暗さ 0・画像 70% で 126、暗さ 1・90% で 162、暗さ 2・100% で 180。検索欄入力、メニュー開閉、試験中に sticky を指定したヘッダーの追従、帯内の iframe に frames.html を入れた場合の子フレームの個別判定、拡張無効時の解除も確認。
- [画像カード](cards.png) は白い下地 3 枚でも native。カード幅を 20vw から 70vw に広げると active、戻すと native。class・style の変更、canvas の通常要素への置き換え、画像読み込み後の再判定を確認。Google ショッピングの実画面は未検証。

## 回帰確認

[Wikipedia「夜」](wiki.png)、[一覧](index.png)、[白](light.png)、[暗色](dark.png)、[フレーム](frames.png)、[SPA](spa.png) は変更前と画素が一致。[MDN の filter](mdn.png) は横 1 行の微差、[媒体](media.png) は動画の操作部付近だけに差があった。SPA のボタンで native と active の往復、動画の全画面で brightness(0.9) を確認。

## ポップアップ

拡張の popup.html を非アクティブなタブで開いて撮影。キー表示は Brave の commands.getAll が返す順番。変更ボタンから chrome://extensions/shortcuts を開き、そこでキーを解除した。

| 状態 | 日本語 | 英語 |
| --- | --- | --- |
| 割り当てあり | [日本語](popup-ja-assigned.png) | [英語](popup-en-assigned.png) |
| 未設定 | [日本語](popup-ja-unset.png) | [英語](popup-en-unset.png) |
| 応答なし | [日本語](popup-ja-reload.png) | [英語](popup-en-reload.png) |

応答なしは試験ページを残して拡張管理画面で拡張を再読み込みした。別タブでの撮影では activeTab による URL の読み取りができないため、この 2 枚だけ試験側で tabs.query の結果に実際の試験ページの URL を補った。メッセージ送受信と状態文は実装のまま。ページ再読み込み後に active の応答が戻った。内部ページでは従来の利用不可表示を確認。ツールバーから直接開いた場合の表示は未確認。
