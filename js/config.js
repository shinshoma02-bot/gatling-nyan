// 数値はすべてここに集約する（調整はこのファイルだけ）
// 単位: 距離・速度はワールド単位（px相当）、時間は秒
// 「仮」と付いた値は、まだ決めきれていない値（docs/plan.md の未決事項を参照）
const CONFIG = {
  // 1=通常速度。10分通しの検証で大きくして早送りする
  timeScale: 1,

  // 1プレイの長さ（秒）。10:00で生き残ればクリア
  timeLimit: 600,

  // 画面に映す最低範囲（ワールド単位）。画面がこれより広ければ、その分だけ広く映す
  view: { minW: 640, minH: 720 },

  // リビングの大きさ（壁を含む）
  room: { w: 1200, h: 1200, wall: 40 },

  player: {
    hp: 100,
    radius: 18,            // 当たり判定の半径
    standardSpeed: 180,    // 標準の移動速度（px/s）
    legMultiplier: 0.8,    // 短足: 標準の0.8倍
    magnetRange: 40,       // おやつを引き寄せる距離（基本）
    // 絵（assets/。すべて 480×480・左向きが正）。当たり判定は radius のまま
    sprite: {
      imageSize: 480,
      size: 128,                 // 立ち絵の描く大きさ（px）。横幅はおよそ110px
      footOffset: 106,           // 足元（feet）を、体の中心（player.x, player.y）からどれだけ下に置くか（絵の単位）
      feet: { x: 244, y: 436 },  // 立ち・射撃・オーバーヒート絵の足元の位置（絵の中）
      walkScale: 0.70,           // 歩行コマは元の絵が約1.4倍大きいので、立ち絵と同じ大きさに縮める
      walkFeet: { x: 240, y: 433 },
      walkFrames: 8,             // 歩行コマの数（walk-1.png 〜 walk-8.png）
      walkFps: 11,               // 移動中のコマ送り（毎秒）
      // 銃口の位置（絵の中の座標）。毛玉はここから出る。射撃中の絵の銃口で撃つ
      muzzle: {
        normal:   { x: 44, y: 361 },
        firing:   { x: 145, y: 340 },
        overheat: { x: 84, y: 358 },
      },
    },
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

  // 敵。速さはネズミ（基本の速さ 90）を基準にした倍率で書く
  enemies: {
    rat: {
      name: 'ネズミ', hp: 20, speed: 90, radius: 14,
      contactDamage: 8, contactCooldown: 0.5,
      xp: 1,                       // 倒したときのおやつ（経験値）
    },
    fast: {
      name: '早ネズミ', hp: 10, speed: 90 * 1.5, radius: 12,   // 速さ: ネズミの1.5倍
      contactDamage: 6, contactCooldown: 0.5,
      xp: 1,
    },
    large: {
      name: '大ネズミ', hp: 100, speed: 90 * 0.6, radius: 24,  // 速さ: ネズミの0.6倍
      contactDamage: 14, contactCooldown: 0.6,
      xp: 3,
    },
    captain: {
      name: '大ネズミ隊長', hp: 300, speed: 72, radius: 30,    // 速さは仮（ネズミの0.8倍）
      contactDamage: 18, contactCooldown: 0.6,
      xp: 20,
    },
    boss: {
      name: 'ロボット掃除機', hp: 600, radius: 40,
      approachSpeed: 50,      // 近づくときの速さ
      chargeSpeed: 420,       // 直進突撃の速さ
      chargeSec: 1.2,         // 突撃の時間
      restSec: 1.0,           // 突撃の後の休み
      chargeDamage: 20,       // 突撃が当たったときのダメージ
      chargeCooldown: 0.8,    // 体当たりの間隔
      suctionRange: 280,      // 吸い込みが届く距離
      suctionPull: 70,        // 吸い込みの強さ（px/s）
      xp: 100,
    },
  },

  // 敵の出現
  spawn: {
    startInterval: 1.2,    // 出現の間隔（秒）の最初
    minInterval: 0.35,     // 一番短いとき
    rampSec: 300,          // この秒数で最短に到達
    maxAlive: 80,          // 同時に出る数の上限
    minDist: 450,          // プレイヤーからの出現距離
    maxDist: 600,
    // 時間ごとの出現の種類（重み）。from 秒以降に切り替わる
    table: [
      { from: 0,   weights: { rat: 1 } },
      { from: 60,  weights: { rat: 1, fast: 0.4 } },
      { from: 120, weights: { rat: 1, fast: 0.5, large: 0.2 } },
      { from: 300, weights: { rat: 1, fast: 0.6, large: 0.35 } },
    ],
    captainAt: [180, 360], // 大ネズミ隊長が出る時刻（3分・6分）
    bossAt: 540,           // ボスが出る時刻（仮: 9:00。10:00まで生き残ればクリア）
  },

  // おやつ（経験値のアイテム）
  snack: {
    pullSpeed: 320,        // 磁石に引き寄せられる速さ
    collectRadius: 14,     // この距離に来たら取る
    max: 300,              // 同時に置いておく数の上限
  },

  // レベルアップ（必要な経験値: 1→2 は first、以降は step ずつ増える）
  xp: { first: 5, step: 3 },

  // 強化（レベルアップの3択）
  upgrades: {
    rate:   { name: '連射速度アップ', add: 1.5, max: 4 },          // 最大連射 +1.5発/秒
    cool:   { name: '冷却性能アップ', addSec: 1, subSec: 0.3, max: 3, minOverheatSec: 1 }, // 耐えられる時間+1秒・冷却時間−0.3秒
    size:   { name: '毛玉サイズアップ', mul: 1.2, max: 4 },        // 毛玉の大きさ ×1.2
    boots:  { name: '肉球ブーツ', add: 0.08, max: 4 },            // 移動速度 +8%
    magnet: { name: 'おやつ磁石', add: 40, max: 4 },              // 回収範囲 +40
    churu:  { name: 'ちゅーる回復', heal: 40, weight: 0.25 },     // その場で体力回復（レア枠・仮: 40回復）
    subMax: 2,                                                    // サブ武器は最大2つ
    subLvMax: 3,                                                  // サブ武器の最大Lv
    // 毛玉の派生（それぞれ1回だけ取れる）
    static:  { name: '静電気毛玉', chainMul: 0.5, chainRange: 90 },  // 当たった先の近くの敵にも半分のダメージ
    giant:   { name: '巨大毛玉', sizeMul: 1.8, dmgMul: 1.5 },       // 大きく、ダメージ ×1.5
    long:    { name: '長毛毛玉', pierce: 1 },                        // 敵を1体すり抜ける
  },

  // サブ武器
  sub: {
    matatabi: {
      name: 'またたび弾', cd: 4, range: 380, radius: 70, damage: 15,
      pullRadius: 120, pull: 40, perLvDamage: 0.3,   // Lvごとにダメージ+30%
    },
    laser: {
      name: 'レーザーポインター', cd: 6, life: 3, lifePerLv: 1, reach: 200, lure: 260,
    },
    nekojarashi: {
      name: '猫じゃらし旋回', radius: 85, speed: 2.2, size: 22, damage: 8, hitCd: 0.5,
    },
  },

  // 体力0のとき・クリア時のスコア計算（仮）
  score: { kill: 10, boss: 500, clear: 1000, xp: 1 },

  // ハイスコアの保存先（localStorage のキー）
  storageKey: 'gatling-nyan.hiscore',

  // スタンプ作者ページ（導線）
  lineUrl: 'https://store.line.me/stickershop/author/1717696/ja',
};
