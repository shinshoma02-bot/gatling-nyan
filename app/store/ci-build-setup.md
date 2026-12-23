# iOS ビルドの自動化（GitHub Actions）: 設定の手順

Mac を持っていないので、ビルドは GitHub Actions（GitHub が貸してくれる Mac）で行う。
ワークフロー: `.github/workflows/ios-build.yml`

## 段階

| 段階 | 中身 | 必要なもの |
|---|---|---|
| 1. コンパイル確認 | Web版→iOS へ入れて、署名なしでビルドが通るか見る | 何も要らない（今すぐ動く） |
| 2. 署名・アップロード | 配布用の証明書とプロファイルで署名 → Archive → App Store Connect へ送る | GitHub Secrets の6つ（下の表） |

段階2は、6つのシークレットが**全部そろった時だけ**動く。そろっていなければ、段階1だけ動いて、段階2は飛ばされる（エラーにはならない）。
段階2は、**手動実行**（Actions 画面の「Run workflow」）の時だけ動く。`main` への push では動かない（アップロードは毎回、人が押して行う）。

用語の説明（ざっくり）
- **証明書（Apple Distribution）**: 「このアプリは確かにワドメ堂が作った」と Apple に証明する身分証。秘密鍵とセットで持つ
- **プロファイル（プロビジョニングプロファイル）**: 「この証明書で、このアプリを、App Store に出してよい」という許可証
- **p12**: 証明書と秘密鍵を、パスワード付きで1つにまとめたファイル
- **API キー（.p8）**: Apple のサーバーへ、アップロードを頼むための合鍵

## 1. App Store Connect で API キーを作る（アップロード用）

1. ブラウザで App Store Connect（https://appstoreconnect.apple.com）にサインインする（Apple ID 6844618516 のアカウント）
2. 「ユーザとアクセス」→「統合（Integrations）」→「App Store Connect API」を開く
   - 初めての時は「利用規約に同意」が出るので、同意する
3. 「チームキー（Team Keys）」の「+」（生成）を押す
4. 名前: `gatlingnyan-ci`（分かりやすければ何でもよい）
5. アクセス（役割）: **Admin** を選ぶ（選べない時は App Manager で試す）
6. 「生成」を押す
7. 画面に出る次の2つを控える
   - **Key ID**（10文字くらいの英数字）
   - **Issuer ID**（ページ上の方の「Issuer ID」。キーごとではなく、アカウント全体の番号）
8. 「APIキーをダウンロード」で `.p8` ファイルを保存する
   - **ダウンロードできるのは1回だけ**。なくしたら作り直し（古いキーは取り消す）

## 2. 配布用の証明書とプロファイルを作る（Mac なしで）

Windows なら、Git に付いてくる Git Bash（`openssl` が入っている）で作業する。作業フォルダは分かりやすい所（例: デスクトップの `ios-signing`）に作る。**ここで作る `.key` と `.p12` は、GitHub に入れたら消す。**

### 2-1. 証明書の申込みファイル（CSR）と秘密鍵を作る

```bash
openssl req -new -newkey rsa:2048 -nodes -keyout dist.key -out dist.csr -subj "/CN=GatlingNyan Distribution/C=JP"
```

- `dist.key` が秘密鍵（人に渡さない）、`dist.csr` が Apple に送る申込みファイル

### 2-2. Apple の Developer サイトで証明書を作る

1. https://developer.apple.com/account の「Certificates, Identifiers & Profiles」を開く
2. 「Certificates」→「+」→ 種類は **Apple Distribution**（App Store 用の配布証明書）を選ぶ
   - 証明書の上限（数）に達していると作れない。その時は古いものを取り消すか、報告する
3. `dist.csr` をアップロードして「Continue」→ 出てきた `distribution.cer` をダウンロードする

### 2-3. 証明書を変換して p12 にまとめる

```bash
openssl x509 -inform DER -in distribution.cer -out distribution.pem
openssl pkcs12 -export -legacy -out dist.p12 -inkey dist.key -in distribution.pem -passout pass:ここに好きなパスワード
```

- `-legacy` は、Mac（キーチェーン）で読めるように古い形式にする印。エラーで `-legacy` が使えないと言われたら、その行だけ外して試す
- `-passout pass:…` の後ろは、**p12 を開くためのパスワード**。控えて、後で `ASC_DIST_P12_PASSWORD` に入れる

### 2-4. App Store 用のプロファイルを作る

1. Developer サイトの「Profiles」→「+」
2. 種類は **App Store Connect**（Distribution の中）を選ぶ
3. App ID は `com.wadomedo.gatlingnyan` を選ぶ（無ければ先に「Identifiers」で作る）
4. 証明書は、2-2 で作った **Apple Distribution** を選ぶ
5. プロファイル名（例: `GatlingNyan AppStore`）を付けて生成 →「.mobileprovision」をダウンロードする
   - 名前は何でもよい。CI が中身から自動で読む
   - 証明書を作り直したら、プロファイルも作り直す

### 2-5. ファイルを GitHub に入れやすい形（Base64）に変える

Base64 は、ファイルを文字の列に書き換える方法（GitHub の Secrets は文字しか入れられないため）。

PowerShell の例（Windows）:

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("dist.p12")) | Set-Clipboard
[Convert]::ToBase64String([IO.File]::ReadAllBytes("GatlingNyan AppStore.mobileprovision")) | Set-Clipboard
```

- 1行ずつ、コピーしたものを次の Secret に貼る（貼ったら次のコピーをする）

Git Bash の例:

```bash
base64 -w0 dist.p12
base64 -w0 "GatlingNyan AppStore.mobileprovision"
```

## 3. GitHub Secrets に入れる

GitHub のリポジトリ `shinshoma02-bot/gatling-nyan` を開く →「Settings」→「Secrets and variables」→「Actions」→「New repository secret」。

| 名前（そのまま入力） | 値 | 入れる場所 |
|---|---|---|
| `ASC_KEY_ID` | 1で控えた Key ID | Secret |
| `ASC_ISSUER_ID` | 1で控えた Issuer ID | Secret |
| `ASC_KEY_P8` | `.p8` ファイルの中身を**まるごと**（`BEGIN` と `END` の行を含む、改行もそのまま） | Secret |
| `ASC_DIST_P12_BASE64` | 2-5 で作った p12 の Base64 | Secret |
| `ASC_DIST_P12_PASSWORD` | 2-3 で付けた p12 のパスワード | Secret |
| `ASC_PROFILE_BASE64` | 2-5 で作ったプロファイルの Base64 | Secret |

- メモ帳で `.p8` を開き、全部コピーして貼る（余計な空白や、途中で切らないこと）
- Team ID（3Y95F95ZYQ）と Bundle ID（com.wadomedo.gatlingnyan）は秘密ではないので、Secret にしない。ワークフローと `app/ios/` の設定ファイルに入っている
- 値は一度入れると画面では見えなくなる。間違えたら上書きする
- 入れ終わったら、手元の `dist.key`・`dist.p12`・`.mobileprovision` と Base64 のメモは消す（秘密なので残さない）

## 4. 動いているか確かめる

- **段階1**: `main` か作業ブランチへ push すると、Actions の「iOS build」が動く。「1. コンパイル確認（署名なし）」が緑（成功）なら通っている
- **段階2**: シークレットを入れた後、Actions 画面で「iOS build」→「Run workflow」を押す。「2. 署名・Archive・アップロード」が緑なら、App Store Connect の「TestFlight」に新しいビルドが出る（処理に数十分かかることがある）
- 途中で止まった時の目安
  - 「配布用の証明書が見つかりません」→ p12 のパスワード、または p12 の作り方（2-3）を確かめる
  - 「プロファイルのアプリ番号が違います」→ プロファイルの App ID が `com.wadomedo.gatlingnyan` か確かめる（2-4）
  - 「Provisioning profile … doesn't include signing certificate」→ プロファイルの証明書が、p12 の証明書と同じか確かめる（作り直したら、プロファイルも作り直す）
  - 証明書の上限に当たった → 古い証明書を取り消す

## 注意（提出の前に必ず）

- **広告の本番 ID**: `js/config.js` の `CONFIG.ads.levelplay.testMode` は今 `false`（本番の ID）。開発中だけ `true` にして Unity のテスト広告を使い、戻したら `false` に直す（`app/store/submission-checklist.md` の E0）。CI は切り替えない
- **ビルド番号**: アップロードのビルド番号は `GITHUB_RUN_NUMBER`（実行のたびに増える番号）。同じ番号は二度と上げられないので、やり直す時も番号が増えるようにする
- **ログ**: アップロードのログには、Apple の ID や鍵の情報は出さないようにしている（鍵・p12・プロファイルのファイルは、使い終わったら消す）
- **Xcode の版**: GitHub の Mac は、入っている Xcode を自動で一番新しく選ぶ。Capacitor 8 が求める版より古いと、ここで失敗する。その時はワークフローの Xcode の選び方を見直す
- **アドホック署名は使わない**: 今の Xcode（iOS 26.5 の SDK）は、アドホック署名の Archive を拒否する

## 未確認（この段階では）

- このワークフローの段階2（配布用の署名・書き出し・アップロード）は、まだ実際には通っていない。手動実行で確かめる
- SPM（Swift のパッケージ）の取得（GitHub からの取り寄せ）が通るか（段階1で確認済みなら、この項目は外してよい）
- 2027年4月以降は、アップロードに iOS 27 の SDK が必要になる（今は警告だけ）
- AdMob のフレームワーク（GoogleMobileAds など）の dSYM（デバッグ用の記号表）が無い警告が出ることがある。アップロードは止まらない

## Codemagic（移行の準備・2026-12-23）

- 設定: リポジトリ直下の `codemagic.yaml`（ワークフロー `gatling-nyan-ios-appstore`）。**手動実行のみ**（Start new build）。TestFlight まで（審査提出はしない）。
- 現行の GitHub Actions（`ios-build.yml`）は残す。移行が確定するまで併存。
- まだ実行していない（ETC の枠の様子を見てから）。

### Codemagic に登録するもの（ビルドするまでに必要な一覧）

| # | 何を | 名前・値 | 流用できるか |
|---|---|---|---|
| 1 | App Store Connect API キー（Integration） | Integration 名 `GatlingNyan-ASC`（yaml と同じ名前）。Key ID・Issuer ID・.p8 | ETC のキーが同じ Apple チーム（3Y95F95ZYQ）で、権限（Admin か App Manager）があれば流用可。無ければ新規に作る（`gatlingnyan-ci`） |
| 2 | 配布用の証明書（Apple Distribution） | `ios_signing` で自動取得（`--create`）。上限に当たったら既存の p12 を import | 既存の GitHub Secrets（`ASC_DIST_P12_BASE64` / `ASC_DIST_P12_PASSWORD`）の p12 を使えれば流用可。Secrets の値は GitHub からは読めないので、本人が控えているものを使う |
| 3 | プロファイル（App Store・com.wadomedo.gatlingnyan） | `ios_signing` で自動取得（`--create`） | 既存の `ASC_PROFILE_BASE64` を import しても可（証明書と組みが合うこと） |
| 4 | バンドル ID / アプリ（App Store Connect） | com.wadomedo.gatlingnyan・v1.4.0 のアプリ | 既存（GitHub 側の提出で使用済み）。新規不要 |
| 5 | ビルド番号の土台 | yaml の `BUILD_NUMBER_BASE`（現在 100） | **要確認**: TestFlight の最新のビルド番号を見て、それより大きくする（現在の project は 78。GitHub 側で上がっている可能性あり） |
| 6 | 完了通知の宛先 | yaml の `CHANGE_ME_NOTIFY_EMAIL` | 要判断（個人のメールを書かない方針なら通知の項目を外す） |

- Team ID（3Y95F95ZYQ）・Bundle ID（com.wadomedo.gatlingnyan）・Apple ID（6844618516）は、yaml の `vars` に入れてある（秘密ではない）。
- 実際に登録されているかは、この準備の段階では確かめていない（Codemagic の画面は見ていない）。

### 注意（初回の実行で確かめること）

- Codemagic の CLI 名（`keychain initialize` / `app-store-connect fetch-signing-files` / `keychain add-certificates`）と、`$CM_ENV` の使い方は、Codemagic の文書の既定の形で書いた。初回に動かして確かめる。
- `xcode: latest` は Capacitor 8 が求める版以上になるはず。古いと失敗するので、その時は版の数字を固定する。
- 広告の本番 ID（`js/config.js` の `testMode: false`）は、yaml の最初の段で確認する（`testMode: true` が残っていれば止まる）。
