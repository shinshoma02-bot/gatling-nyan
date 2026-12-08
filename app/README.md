# ガトリングにゃん（iOSアプリ包み・Capacitor）

Web版（リポジトリ直下・GitHub Pages）はそのまま。このフォルダは、その Web版を iOS アプリに包むための土台です。

## 作り方（Mac + Xcode が必要）

```bash
cd app
npm install
npm run sync      # 直下の Web版から www/ を作り、iOS プロジェクトへ入れる
npm run open:ios  # Xcode で開く（ここから先は Xcode で署名・実機・提出）
```

- アイコン・スプラッシュは `resources/` の画像から作る: `npm run assets`（今は仮の絵）
- 本番の絵（1024×1024 のアイコン、スプラッシュ）が届いたら `resources/icon.png` と `resources/splash.png` を差し替えて `npm run assets`

## 設定

- 横向き固定: `ios/App/App/Info.plist` の `UISupportedInterfaceOrientations`（iPhone・iPad とも横向きのみ）
- 安全領域（ノッチ・ホームバー）: Web側の `index.html` の canvas を `env(safe-area-inset-*)` の中に置く。入力の座標もキャンバス基準
- 外のページ（LINE作者ページ）: アプリでは Capacitor の Browser で開く（`js/main.js` の `openExternal`）
- URL の受け皿: `links.json`（プライバシーポリシー・サポートは未定。提出前に入れる）
- バンドルID: `com.wadomedo.gatlingnyan`（仮）。`capacitor.config.json` の `appId`

## 注意

- `ios/` の中身は `npx cap add ios` で作ったまま。`Info.plist` の横向き設定は、作り直したら入れ直すこと
- Capacitor は Node 22 で動く版（v8 系）に合わせてある（v9 は Node 24 以上が必要）
- 署名・Apple Developer の承認・提出は未了（承認待ち）

## 提出の準備

- 不足リスト・提出文面の下書き: `store/submission-checklist.md`・`store/metadata-draft.md`
- 署名の形: `ios/signing.xcconfig`（Team ID などは空欄）・書き出し: `ios/ExportOptions.plist`（同じく空欄）

## まだ（提出前）

- 本番のアイコン・スプラッシュ（絵は製作中）
- プライバシーポリシー・サポートのページ（URL を `links.json` に入れる）
- 広告（AdMob）と広告除去の課金（土台のみ。アカウント準備後に実装）
- LINEボタンの「（仮）」を外す（スタンプ審査が通ったら）
- 実機での確認（ノッチ側の表示・横向きの操作）
