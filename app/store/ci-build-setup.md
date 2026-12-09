# iOS ビルドの自動化（GitHub Actions）: 設定の手順

Mac を持っていないので、ビルドは GitHub Actions（GitHub が貸してくれる Mac）で行う。
ワークフロー: `.github/workflows/ios-build.yml`

## 段階

| 段階 | 中身 | 必要なもの |
|---|---|---|
| 1. コンパイル確認 | Web版→iOS へ入れて、署名なしでビルドが通るか見る | 何も要らない（今すぐ動く） |
| 2. 署名・アップロード | 自動署名で Archive → App Store Connect へ送る | GitHub Secrets の3つ（下の表） |

段階2は、3つのシークレットが**全部そろった時だけ**動く。そろっていなければ、段階1だけ動いて、段階2は飛ばされる（エラーにはならない）。
段階2は、**手動実行**（Actions 画面の「Run workflow」）の時だけ動く。`main` への push では動かない（アップロードは毎回、人が押して行う）。

## 1. App Store Connect で API キーを作る

API キーは、Mac の Xcode の代わりに Apple のサーバーへ署名や提出を頼むための「合鍵」。パスワードと同じ扱いで守る。

1. ブラウザで App Store Connect（https://appstoreconnect.apple.com）にサインインする（Apple ID 6844618516 のアカウント）
2. 「ユーザとアクセス」→「統合（Integrations）」→「App Store Connect API」を開く
   - 初めての時は「利用規約に同意」が出るので、同意する
3. 「チームキー（Team Keys）」の「+」（生成）を押す
4. 名前: `gatlingnyan-ci`（分かりやすければ何でもよい）
5. アクセス（役割）: **Admin** を選ぶ
   - 自動署名で証明書やプロビジョニングを作らせるには、Admin が要る（App Manager では作れないことがある）
   - 個人の開発者アカウントでは「Admin」を選べる。選べない時は App Manager で試し、段階2が失敗したら Admin で作り直す
6. 「生成」を押す
7. 画面に出る次の2つを控える
   - **Key ID**（10文字くらいの英数字）
   - **Issuer ID**（ページ上の方の「Issuer ID」。キーごとではなく、アカウント全体の番号）
8. 「APIキーをダウンロード」で `.p8` ファイルを保存する
   - **ダウンロードできるのは1回だけ**。なくしたら作り直し（古いキーは取り消す）
   - ファイルの中身は `-----BEGIN PRIVATE KEY-----` で始まる文字

## 2. GitHub Secrets に入れる

GitHub のリポジトリ `shinshoma02-bot/gatling-nyan` を開く →「Settings」→「Secrets and variables」→「Actions」→「New repository secret」。

| 名前（そのまま入力） | 値 | 入れる場所 |
|---|---|---|
| `ASC_KEY_ID` | 1で控えた Key ID | Secret |
| `ASC_ISSUER_ID` | 1で控えた Issuer ID | Secret |
| `ASC_KEY_P8` | `.p8` ファイルの中身を**まるごと**（`BEGIN` と `END` の行を含む、改行もそのまま） | Secret |

- メモ帳で `.p8` を開き、全部コピーして貼る（余計な空白や、途中で切らないこと）
- Team ID（3Y95F95ZYQ）は秘密ではないので、Secret にしない。ワークフローと `app/ios/` の設定ファイルに入っている
- 値は一度入れると画面では見えなくなる。間違えたら上書きする

## 3. 動いているか確かめる

- **段階1**: `main` か作業ブランチへ push すると、Actions の「iOS build」が動く。「1. コンパイル確認（署名なし）」が緑（成功）なら通っている
- **段階2**: シークレットを入れた後、Actions 画面で「iOS build」→「Run workflow」を押す。「2. 署名・Archive・アップロード」が緑なら、App Store Connect の「TestFlight」に新しいビルドが出る（処理に数十分かかることがある）

## 注意（提出の前に必ず）

- **テスト広告の切り替え**: `js/config.js` の `CONFIG.ads.testMode` は今 `true`（テスト広告）。審査へ出す前に `false` にする（`app/store/submission-checklist.md` の E0）。CI は切り替えない
- **ビルド番号**: アップロードのビルド番号は `GITHUB_RUN_NUMBER`（実行のたびに増える番号）。同じ番号は二度と上げられないので、やり直す時も番号が増えるようにする
- **ログ**: アップロードのログには、Apple の ID や鍵の情報は出さないようにしている（鍵のファイルは、終わったら消す）
- **Xcode の版**: GitHub の Mac は、入っている Xcode を自動で一番新しく選ぶ。Capacitor 8 が求める版より古いと、ここで失敗する。その時はワークフローの Xcode の選び方を見直す

## 未確認（この段階では）

- このワークフローは、作った時点では Mac 上で実際に動かしていない。初回の実行結果で、次の点を確かめる
  - Xcode の自動選択で、Capacitor 8 が通るか
  - Xcode の「App」スキーム（共有のスキーム）がリポジトリにないため、自動で作られるものを使っている。見つからないと `xcodebuild -list` の所に出ないので、そこで気づける
  - SPM（Swift のパッケージ）の取得（GitHub からの取り寄せ）が通るか
- 段階2の署名・アップロードは、シークレットを入れて、初回は手動実行で確かめる
