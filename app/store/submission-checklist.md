# 提出の準備: 不足リスト（2026年12月時点）

Apple Developer Program は契約・支払い済み。この一覧は「アカウントにサインインしなくても出来る準備」と、「アカウント操作が要るので止めている所」を分けたもの。

## A. 準備済み（この環境で用意した）
- [x] アプリの土台（Capacitor 8・iOS プロジェクト）
- [x] バンドルID `com.wadomedo.gatlingnyan`（仮。変えるなら今のうち）
- [x] 横向き固定・ステータスバー非表示（Info.plist）
- [x] アイコン 1024×1024（確定版・角丸なし・透明なし）、スプラッシュ（確定版）
- [x] 輸出コンプライアンス（`ITSAppUsesNonExemptEncryption = false`。暗号化は標準の HTTPS だけ）
- [x] 署名の設定の形（`app/ios/signing.xcconfig`）と書き出しの設定（`app/ios/ExportOptions.plist`）。値は空欄
- [x] 提出文面の下書き（`app/store/metadata-draft.md`）
- [x] **プライバシーポリシーのページ**: https://shinshoma02-bot.github.io/gatling-nyan/privacy.html（最終更新 2026年12月9日・運営 ワドメ堂）
- [x] **サポートのページ**: https://shinshoma02-bot.github.io/gatling-nyan/support.html（問い合わせ info@wadome-do.com）
  - 2ページは Web版（GitHub Pages）の直下にある。アプリの設定の URL は `app/links.json` に入れてある

## B. まだ足りない（素材・情報）
- [ ] **スクリーンショット**（必須）: iPhone の大きいサイズの機種ごと（横向きで撮影）。
      いま `TARGETED_DEVICE_FAMILY = 1,2`（iPhone と iPad）なので、iPad の画面も必要になる。
      → iPad を対象から外すなら iPhone だけで良い（要判断）
- [ ] **著作権の表記**（例: 「© 2026 ○○」）。名義が決まったら入れる
- [ ] **年齢区分の回答**（App Store Connect のアンケート。内容はネズミを撃つ漫画的な表現）
- [ ] **App のプライバシー申告**: 広告（AdMob）が入ったので、広告ID・端末情報・広告の表示と閲覧の情報を、Google に送るデータとして申告する。広告の追跡（ATT）を使うので「ユーザを追跡」にも該当させる。ゲームの記録は端末の中だけ
- [ ] **プライバシー申告へ Unity Ads 分（Coarse Location 等）を追加**（LevelPlay 経由で Unity Ads を配信するため。申告の実作業は提出時。AdMob 分と合わせて書く）
- [ ] **配布の国・地域**、価格（無料）
- [ ] **実機での確認**（ノッチ側の表示、横向きの操作、音、オフライン）。Mac と実機が要る

## C. アカウント操作が要るので止めている所
Apple ID でのサインインが必要なので、この環境ではやっていない。
1. [x] App Store Connect で、アプリの登録（名前「ガトリングにゃん」・Apple ID 6844618516）
2. [x] Team ID（3Y95F95ZYQ）を `signing.xcconfig` と `ExportOptions.plist` に入れた
3. [ ] 証明書・プロビジョニングの作成（Xcode の「Automatically manage signing」で作れるならそれで）。Game Center を足したので、プロビジョニングを作り直す（Game Center の capability は App ID に有効化済み・リーダーボードは2つ作成済み）
4. Xcode で Archive → App Store Connect へアップロード（または `xcodebuild -exportArchive`）。Mac が無いので、GitHub Actions で行う方針: 手順と Secrets は `app/store/ci-build-setup.md`、ワークフローは `.github/workflows/ios-build.yml`
5. TestFlight で内部テスト → 審査へ提出

## D. 審査で聞かれそうなこと
- LINE スタンプの導線: 今は「近日公開」で押せない（無効）。審査前に文言を整える
- 広告（LevelPlay 経由の Unity Ads と AdMob・リワードだけ）は入っている。審査メモに「プレイ中の広告なし・ラン終了後に自分で選んで見る」「ATT の確認は初回起動でタイトルが出た後に出す（広告の前に、必ず出る）」を書く
- 課金（広告を消す）は受け口だけで未接続。商品を作って接続するまで、設定の行は「準備中」（押せない）
- 審査メモ（レビュアー向け）: ネット接続なしで遊べる。アカウント登録なし

## E0. 広告の準備（LevelPlay / Unity Ads。AdMob は無効）: 提出の前に、必ず確認する
- [x] **テスト広告から本番へ（LevelPlay）**: `js/config.js` の `CONFIG.ads.levelplay.testMode` は `false`（本番の既定。v1.3.0 の提出準備で切り替え済み・コード側）。開発中に Unity のテスト広告へ戻す時だけ `true` にする（戻したら必ず `false` に直す）。確認: `node tests/consent.js`
- [x] **同意（LevelPlay の setConsent）**: 初期化の前に `CONFIG.ads.consent` の値を渡す（独自の同意 UI は作らない）。`gdprConsent: false`（CMP 未実装のため EEA 向けの既定）・`ccpaDoNotSell: false`・`coppa: false`。日本向けだけに絞るなら `gdprConsent` を変えられる（要判断：オーナーが決める）
- [ ] **プライバシーマニフェスト（PrivacyInfo.xcprivacy）**: コード側の確認結果（2026-12-16）: アプリ側には無い。アプリ自身の Swift コードに必須理由 API（UserDefaults・ファイルの日時・端末の情報など）の利用は見当たらない（grep）。LevelPlay（IronSourceSDK 9.6.1）と Unity 系の SDK が同梱しているかは、この環境では確認できない（SDK 本体を取れないため）。Mac で Archive し、Xcode の「Generate Privacy Report」か提出時の警告で確かめる（要判断・Mac が要る）
- [ ] **テスト広告から本番へ（AdMob・旧）**: AdMob に戻す場合だけ、`CONFIG.ads.admob` の設定を見直す（今は `admob.enabled=false`・無効）
- [ ] AdMob 側: アプリの登録と、本番のリワード広告ユニット（ca-app-pub-9366895654732858/6603386928）が「配信可能」になっているか
- [ ] 配信する国・地域によっては、同意の画面（EU の UMP など）が要る。今は未実装（日本向けは不要の見込み。配信地域を決めたら確認する）
- [ ] Info.plist の `GADApplicationIdentifier`・`SKAdNetworkItems`（Google 公式の ID 一覧を足す）・`NSUserTrackingUsageDescription`（今は1行だけ）を、Google の iOS 設定ガイドと照らす
- [ ] Xcode でビルドが通るか（AdMob プラグインの SPM／Pods の解決）。`npm run sync` の後に確認する

- [ ] **（v1.4.0・AdMob アダプタ追加時）プライバシー申告へ AdMob 分を追加**: 提出時に、Google（AdMob）に送るデータ（広告ID・端末情報・広告の表示と閲覧）を申告へ足す。実作業は提出時
- [x] **（v1.4.0）プライバシーポリシーへ Unity・AdMob 記載を追加**（2026-12-24 に文面を更新。公開後の URL の確認は残り）: `privacy.html` に、Google（AdMob）が広告の配信と測定を行うこと・ATT の扱いを書く（Web版の直下。公開後に URL を確認）
- [x] **（v1.4.0）審査メモを Unity Ads と AdMob 併用に書き換え**（`metadata-draft.md` は 2026-12-24 に更新。App Store Connect への転記は提出時）: 「広告は LevelPlay のメディエーションで、Unity Ads と Google（AdMob）の競り合い」と書く。ネット接続なしで遊べる点・ATT の順番は従来どおり

## E1. 課金（広告を消す・買い切り）: 未接続
- [ ] App Store Connect に、商品（プロダクトID `com.wadomedo.gatlingnyan.removeads`・買い切り）を作る
- [ ] 課金の SDK（または StoreKit の薄いブリッジ）を決めて、`js/ads.js` の `Purchases.buyRemoveAds` / `restoreRemoveAds` をつなぐ。買えたら `save.adsRemoved = true`
- [ ] Xcode の capability「In-App Purchase」を足す
- [ ] サンドボックスで購入・復元を試す（Mac と実機が要る）

## E2. 広告の実機確認（残件）: Mac と実機が要る
- [ ] テスト広告が出て、見終わると、おやつポイントが2倍になる（テスト設定の間）
- [ ] 途中で閉じると増えない。広告を見ている間に二度押しても、1回分だけ増える
- [ ] 新規インストール→初回起動で、タイトルが出た後に ATT（追跡の許可）の確認が1回だけ出る（審査 2.1 の再提出では、この流れを画面録画で示す）
- [ ] 広告を消した人には、ボタンが出ない（課金を接続した後に確認）
- [ ] 本番のIDで表示される（`testMode` を `false` にした後・AdMob の審査が通った後）

## E. Game Center（ランキング）: 実機での確認が残っている
コードの組み込み（Swift ブリッジ・エンタイトルメント・送信とボタン）は入れてある。Web版では何もしない（アプリ版だけ）。
実機と署名が無いと確かめられないので、次を残件にする。

- [ ] **App ID で Game Center の capability を有効にする**（Apple Developer の Identifiers）。エンタイトルメントは `app/ios/App/App/App.entitlements`（`com.apple.developer.game-center`）
      ※ 有効にすると既存のプロビジョニングが無効になるので、次のビルドで作り直す
- [ ] **Xcode でビルドが通るか**（`GameCenterPlugin.swift` は、この環境では Xcode が無く、コンパイルしていない）
- [ ] **サインイン**: 起動時に、Game Center にサインイン済みの端末で、ランキングのボタンが出る（タイトル・リザルトの左上）
- [ ] **未サインイン**: ボタンが出ない・ゲームが止まらない（機内モードや Game Center を外して確認）
- [ ] **送信**: エンドレスで終わった後、App Store Connect の両方のリーダーボード（`gatlingnyan_endless_score` / `gatlingnyan_endless_time`）に値が出る（反映に少し時間がかかることがある）
- [ ] **リーダーボード画面**: ボタンで Apple の標準画面が開き、閉じると元の画面に戻る（横向きでも）
- [ ] **Web版**（GitHub Pages）: ランキングのボタンが出ない・送信しない・エラーなし
