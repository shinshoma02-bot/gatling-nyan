// 数値はすべてここに集約する（調整はこのファイルだけ）
// 単位: 距離・速度はワールド単位（px相当）、時間は秒
// 「仮」と付いた値は設計書の未決事項（docs/plan.md）に対応する仮の値
const CONFIG = {
  // 1=通常速度。10分通しの検証で大きくして早送りする（M4で時間制御に使用）
  timeScale: 1,

  // 画面に映す最低範囲（ワールド単位）。画面がこれより広ければ、その分だけ広く映す
  view: { minW: 640, minH: 720 },

  // リビングの大きさ（壁を含む）
  room: { w: 1200, h: 1200, wall: 40 },

  player: {
    hp: 100,
    radius: 18,            // 当たり判定の半径
    standardSpeed: 180,    // 標準の移動速度（px/s）
    legMultiplier: 0.8,    // 短足: 標準の0.8倍
  },

  // ガトリング
  gatling: {
    startRate: 2,          // 撃ち始めの連射（発/秒）
    maxRate: 12,           // 最大連射（発/秒）
    rampSec: 3,            // 撃ち始めから最大まで上がる時間
    overheatAfterSec: 6,   // 最大連射を続けた秒数でオーバーヒート（仮: 最大に達してから数える）
    overheatSec: 2.5,      // オーバーヒートで撃てなくなる時間
    spinDownSec: 1,        // 撃ち止めから回転が0に戻る時間（仮）
    slowdownAtMax: 0.3,    // 最大回転時の移動速度の減り（仮: −30%）
    range: 420,            // ねらいの射程（仮）
  },

  // 毛玉（ガトリングの弾）
  bullet: {
    speed: 700,
    life: 1.0,             // 秒
    damage: 10,
    radius: 7,
  },

  // ネズミ（基本の敵）
  rat: {
    hp: 20,
    speed: 90,
    radius: 14,
    contactDamage: 8,      // 体当たりのダメージ
    contactCooldown: 0.5,  // 体当たりの間隔（秒）
  },

  // 敵の出現
  spawn: {
    startInterval: 1.2,    // 出現の間隔（秒）の最初
    minInterval: 0.35,     // 一番短いとき
    rampSec: 300,          // この秒数で最短に到達
    maxAlive: 80,          // 同時に出る数の上限
    minDist: 450,          // プレイヤーからの出現距離
    maxDist: 600,
  },
};
