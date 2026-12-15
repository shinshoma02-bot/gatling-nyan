# gatling-nyan
ガトリングを担いだマンチカンの2Dサバイバル

## 遊び方（開発中）

- PC: 移動は WASD・矢印キー。射撃はマウス長押し、またはスペース長押しの間だけ（ねらいは自動）
- スマホ: 左半分を押して移動（仮想スティック）。右半分を長押しの間だけ射撃（移動はしない）

## 起動・確認

```bash
# 静的サーバーで index.html を開く（ビルド不要）
python3 -m http.server 8000
# 動作確認（Playwright が必要）
node tests/smoke.js   # M1: 移動・障害物・仮想スティック
node tests/m2.js      # M2: 連射の加速・オーバーヒート・ネズミ撃破
node tests/m3.js      # M3: おやつ・レベルアップ3択・強化・サブ武器
node tests/m4.js      # M4: 敵の数値・大ネズミ隊長・ボス・10分の早送り通し
node tests/m5.js      # M5: 画面の切り替え・スコア・ハイスコア・LINE導線
node tests/sprite.js  # 絵: 画像・状態の切り替え・反転・銃口
node tests/controls.js # 操作: 移動と射撃の分離（PC・スマホ）
node tests/v11.js     # v1.1: 強化Lv10・ちゅーる持ち越し・タヌキ・雨の公園・古いセーブの読み込み
node tests/g2.js      # v1.2: 磁石+15px/段・サブ武器4種・何度でも取れる小アップ・ショップとルールの数字
```

設計は [docs/plan.md](docs/plan.md) を参照。

## 公開（GitHub Pages）

リポジトリの Settings → Pages で、`main` ブランチの `/ (root)` を公開する。
