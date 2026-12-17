# 状態表示の確認

Brave の一時プロファイルに extension を読み込み、英語と日本語で撮影。ポップアップは同じ HTML を非アクティブな拡張機能タブで開き、対象ページをアクティブに保ったまま本文を撮影した。バッジは Brave のツールバー、通知は対象ページの右上を切り出した。

- `auto`、`always`、`site-off`、`global-off` は tests/pages/light.html で同じポップアップを開いたまま確認。別の実行元であるサービスワーカーから storage.sync を変更し、コマンドイベントも発火させた。物理キー入力と別 PC 間の同期は未確認。
- `native` は tests/pages/dark.html。`toast-native` は使わない状態から自動に戻した直後。通知が消えることも確認した。
- `internal` はブラウザのバージョン情報ページ。`reload` は応答のないタブで通常ページ判定と見出しをテスト用に指定した表示例。拡張機能更新直後の実タブでは未確認。
- `youtube`、`youtube-off`、`toast-youtube` は未ログインの https://www.youtube.com/ で撮影した。
