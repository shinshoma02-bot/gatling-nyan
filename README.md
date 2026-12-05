# gatling-nyan
ガトリングを担いだマンチカンの2Dサバイバル

## 遊び方（開発中）

- PC: WASD・矢印キーで移動（ねらい・射撃は自動）
- スマホ: 画面を押した位置が仮想スティックの中心になる（指で方向を決める）

## 起動・確認

```bash
# 静的サーバーで index.html を開く（ビルド不要）
python3 -m http.server 8000
# 動作確認（Playwright が必要）
node tests/smoke.js   # M1: 移動・障害物・仮想スティック
node tests/m2.js      # M2: 連射の加速・オーバーヒート・ネズミ撃破
```

設計は [docs/plan.md](docs/plan.md) を参照。
