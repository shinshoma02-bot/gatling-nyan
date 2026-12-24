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
  room: { w: 1920, h: 1080, wall: 0 },   // 部屋は背景の絵（1920×1080）と同じ大きさ。壁は絵の端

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
      walkScale: 1.0,           // 歩行コマの大きさの比（描き起こしは立ち絵と同じ大きさ）
      walkFeet: { x: 240, y: 440 },  // 歩行コマ（walk-1〜8・描き起こし）の足元（絵の中）。接地点は全コマ y=440
      fireFeet: { x: 240, y: 435 },  // 威嚇版（walkf）・やられ顔（walkh）の足元（絵の中）。今のまま
      walkFrames: 8,             // 歩行コマの数（walk-1.png 〜 walk-8.png）
      tiredFpsMul: 0.8,          // ヘトヘト歩行（オーバーヒート中の移動）のコマ送り。通常歩行の 0.8 倍（遅め）
      // やられ（体力0で倒れる。down-1.png 〜 down-6.png。全部 480×480・透過）
      // 各コマの時間（ms）: よろける → 倒れかける → 空中でひっくり返る → 着地して横倒し → ぐったり舌出し → 静止
      down: {
        frames: 6,
        sec: [170, 150, 130, 160, 220, 500],   // 各コマの長さ（ms）。最後の静止は 500ms 保ってから結果へ
        feetX: 240,                             // 足元の横（絵の中）。歩行と同じ中心
        feetY: [440, 440, 320, 440, 440, 440],  // 足元の縦（絵の中）。3コマ目だけ空中なので 320
      },
      walkFps: 1000 / 56,        // 移動中のコマ送り（毎秒）。標準の速さのとき 56ms/コマ（1周 0.45秒）。足が地面を滑って見えにくい速さ
      stillFrames: [0, 4],       // 止まって撃つ時のコマ。4本の足が全部地面に着いているコマ（足を上げたまま固まらない）
      // 動きの見た目（絵の拡大・縮小だけ。足元を支点にする。当たり判定・移動の数値には関係しない）
      anim: {
        rateMin: 0.3,            // コマ送りの速さの下限・上限（移動の速さに対する倍率）
        rateMax: 2.5,
        bounceAmp: 0.03,         // 走り: 1歩ごと（1周に2回）に上下にふくらむ・つぶれる（割合）
        sinkAmp: 0.08,           // 止まる時に少し沈む（割合）
        sinkSec: 0.2,            // 沈んで戻るまでの時間
        turnAmp: 0.14,           // 方向転換: 一瞬縮む（横の割合）。縮みきったところで反転する
        turnSec: 0.14,           // 方向転換の時間
        breathAmp: 0.02,         // 止まっている時の呼吸（割合）
        breathSec: 2.4,          // 呼吸の周期
      },
      hurtSec: 0.35,            // 被ダメ時のやられ顔（walkh）の表示時間。当たるたびに延びる（付け直し）
      // 銃口の位置（絵の中の座標）。毛玉・フラッシュ・硝煙はここから出る
      // 歩行コマは、体の上下に合わせて銃口も動くので、1枚ずつの値を使う（walk[0] が walk-1.png）
      // 値は .claude/skills/sprite-walk-cycle の make_walk.py が出す（銃は水平のまま、体と一緒に上下するだけ）
      muzzle: {
        normal:   { x: 44, y: 362 },   // 立ち絵（base）
        overheat: { x: 82, y: 355 },   // オーバーヒートの絵
        walk: [
          { x: 28, y: 366 },   // 1コマ目
          { x: 28, y: 362 },   // 2コマ目
          { x: 28, y: 358 },   // 3コマ目
          { x: 28, y: 362 },   // 4コマ目
          { x: 28, y: 366 },   // 5コマ目
          { x: 28, y: 362 },   // 6コマ目
          { x: 28, y: 358 },   // 7コマ目
          { x: 28, y: 362 },   // 8コマ目
        ],
        // 威嚇版（walkf-1〜8）の銃口
        fire: [
          { x: 39, y: 348 },   // 1コマ目
          { x: 39, y: 345 },   // 2コマ目
          { x: 39, y: 342 },   // 3コマ目
          { x: 39, y: 345 },   // 4コマ目
          { x: 39, y: 348 },   // 5コマ目
          { x: 39, y: 345 },   // 6コマ目
          { x: 39, y: 342 },   // 7コマ目
          { x: 39, y: 345 },   // 8コマ目
        ],
        // やられ顔（walkh-1〜8）の銃口（威嚇版と同じ体の動き）
        hurt: [
          { x: 39, y: 348 },   // 1コマ目
          { x: 39, y: 345 },   // 2コマ目
          { x: 39, y: 342 },   // 3コマ目
          { x: 39, y: 345 },   // 4コマ目
          { x: 39, y: 348 },   // 5コマ目
          { x: 39, y: 345 },   // 6コマ目
          { x: 39, y: 342 },   // 7コマ目
          { x: 39, y: 345 },   // 8コマ目
        ],
      },
    },
  },

  // 射撃の見た目（銃口フラッシュ・硝煙）。数は連射の速さで増える
  fx: {
    flashSec: 0.06,          // 銃口フラッシュの時間（撃つたびに光る）
    flashSize: 20,           // フラッシュの長さ（ワールド単位）
    smokeBase: 1.5,          // 硝煙の出る数（個/秒）の基本
    smokePerRate: 0.6,       // 連射（発/秒）1につき増える数（個/秒）
    smokeLife: 0.5,          // 硝煙の寿命（秒）
    smokeSpeed: 20,          // 硝煙の流れる速さ（基本）
    smokeSpeedPerRate: 2,    // 連射1につき増える速さ
    smokeSize: 6,            // 硝煙の大きさ（最初）
  },

  // ガトリング
  // 操作方法（設定で選ぶ）。標準はツインスティック。残りの2つは、左スティックで移動だけ
  // 設定の値（音量は0〜100%を10%刻み。ボタンの大きさは小・中・大）
  settings: {
    volStep: 10,
    volDefault: 100,
    sizeIds: ['small', 'mid', 'large'],
    sizeNames: { small: '小', mid: '中', large: '大' },
    sizeScale: { small: 0.8, mid: 1, large: 1.25 },   // スティックの土台の半径に掛ける割合
    sizeDefault: 'mid',
  },
  // 広告（リワードだけ。アプリ版のみ。プレイ中の割り込み・バナーは出さない）
  // 会社は LevelPlay（Unity Ads をメディエーション）。AdMob は下の admob で無効化して残してある（使うのは1社だけ）
  ads: {
    trackingDelayMs: 1200,                                    // 起動後、タイトルが出てからATT（追跡の許可）を聞くまでの待ち時間（直後だとダイアログが出ないことがあるため）
    // 広告を用意できなかった時のやり直し（ms）。電波が戻った時・アプリに戻った時にも、すぐ試す
    retry: {
      firstMs: 30000,      // 裏でのやり直しの、最初の間隔（失敗が続くと2倍ずつ）
      maxMs: 300000,      // 間隔の上限
      staleMs: 60000,     // 頼んでからこれだけ経っても出せない広告は、読み直す
      waitMs: 5000,       // ボタンを押した後、読み込みを待つ上限
      pollMs: 250,        // 待つ間の確認の間隔
      prepMs: 8000,       // 初期化も含めた、待つ上限
      noticeMs: 3500,     // 「用意できませんでした」を出す時間
    },
    // LevelPlay（使う）。testMode が false（本番の既定）の間は本番の App Key・広告ユニットを使う。
    // 開発中だけ true にすると、Unity 公式のテスト用 ID（テスト広告のみ）に切り替わる。開発後は必ず false に戻す（app/store/submission-checklist.md の E0）
    levelplay: {
      enabled: true,
      testMode: false,
      appKey: '2a9bca485',                  // 本番の App Key
      rewardId: '4t2690s5wjwhiodz',         // 本番のリワード広告ユニット
      testAppKey: '8545d445',               // Unity 公式サンプル（iOS）の App Key（テスト広告のみ）
      testRewardId: 'qwouvdrkuwivay5q',     // 同・リワード（テスト広告のみ）
    },
    // 同意（LevelPlay の setConsent）。初期化の前に渡す。独自の同意 UI は作らない（ここの値をそのまま渡す）
    // gdprConsent: 同意の取得（CMP）は未実装のため false（EEA/UK/CH の人向けの既定）。日本向けだけなら、オーナーの判断で変えられる
    consent: { gdprConsent: false, ccpaDoNotSell: false, coppa: false },   // coppa: false（対象外。子ども向けではない）
    // AdMob（旧・無効）。enabled が false の間は、初期化も広告の読み込みも一切走らない。
    // 戻す時は、admob.enabled を true にし、levelplay.enabled を false にする（両方 true なら LevelPlay が優先され、AdMob は初期化しない）
    admob: {
      enabled: false,
      testMode: false,
      rewardId: 'ca-app-pub-9366895654732858/6603386928',      // 本番のリワード広告ユニット
      testRewardId: 'ca-app-pub-3940256099942544/1712485313',  // Google のテスト用リワード（iOS）
    },
    // 診断表示（診断ビルド用・既定はオン）: アプリ版の画面の左下に、広告の状態（初期化・ATT・読み込み・直前の結果）とエラー（コード・メッセージ）を小さく出す。
    // 広告の動き自体は変わらない。原因が分かったら show を false に戻す（リリース前に必ず確認）
    diag: { show: false },
    doubleMul: 2,                                             // 広告を見たら、このランのおやつポイントが何倍になるか（2 = 2倍）
    // リザルトで広告を見たあとの選択肢は、A: おやつ2倍 / B: 次ランのちゅーる持ち越し / C: ルーレット（1回の視聴で1つだけ）
    // 復活: やられた時に広告を見ると、体力が半分で戻り、少しの間は無敵（1ランに1回）
    revive: { hpFrac: 0.5, invulSec: 3 },
    // 次のランへ持ち越すもの（B と ルーレット）。ちゅーるは、体力がこの割合以下になったら1回だけ自動で回復する
    carryChuru: { triggerFrac: 0.25, healFrac: 0.4 },
    carryXp: 3,                                               // 次のランの最初の経験値（最初のレベルアップが早くなる。レベル2まで5）
    dailyPt: 30,                                              // タイトルの「1日1回」広告ボーナス（おやつポイント）
    // ルーレット: weight の割合で当たる。pt = おやつポイント、double = おやつ2倍、churu = 次のランのちゅーる1本、xp = 次のランの最初の経験値
    roulette: {
      spinSec: 1.2,
      items: [
        { id: 'pt',     label: 'おやつ +30pt',             weight: 30, pt: 30 },
        { id: 'double', label: 'おやつ2倍',                  weight: 25 },
        { id: 'churu',  label: 'ちゅーる1本を持ち越し',     weight: 25 },
        { id: 'xp',     label: '次のレベルアップが早い',     weight: 20 },
      ],
    },
  },
  // 広告除去（買い切り）の商品（App Store Connect で作る。課金の仕組みは、まだつないでいない）
  iap: { removeAdsProductId: 'com.wadomedo.gatlingnyan.removeads' },
  // クレジット・お問い合わせ（設定の画面）。メールアドレスは、タップでメールアプリが開く
  credit: { maker: 'ワドメ堂', music: 'MusMus', contact: 'info@wadome-do.com' },
  // ポーズ中のBGMの大きさ（今の音量に掛ける。1 = 下げない）
  pause: { bgmDuck: 0.25 },
  control: {
    modes: ['twin', 'auto', 'full'],
    default: 'twin',
    names: { twin: 'ツインスティック（標準）', auto: '1本スティック＋発射ボタン', full: '1本スティック＋完全自動' },
    descs: {
      twin: '右スティックでねらう。倒している間だけ撃つ',
      auto: '一番近い敵を自動でねらう。発射ボタンを押している間だけ撃つ',
      full: 'ねらいも発射も自動。敵が射程にいる間だけ撃つ',
    },
    autoRange: 420,        // 自動ねらいの射程（発射ボタン・完全自動）。ツインの射程（gatling.range）と同じにしてある
    fireRadiusRatio: 0.7,  // 発射ボタンの大きさ（右スティックの土台の半径に対する割合）
    fullResumeLeft: 0,     // 完全自動: オーバーヒート後、残りの冷却時間がこの割合になったら撃ち直す（0 = 冷え切ってから）
  },

  gatling: {
    startRate: 2,          // 撃ち始めの連射（発/秒）
    maxRate: 12,           // 最大連射（発/秒）
    rampSec: 3,            // 撃ち始めから最大まで上がる時間
    overheatAfterSec: 6,   // 最大連射を続けた秒数でオーバーヒート（仮: 最大に達してから数える）
    overheatSec: 2.5,      // オーバーヒートで撃てなくなる時間
    spinDownSec: 1,        // 撃ち止めから回転が0に戻る時間（仮）
    firingSpeedMul: 0.6,   // 発射中（撃っている間）の移動速度の倍率（仮: 0.6 = −40%）。撃ち止めで回転と一緒に戻る
    coolSpeedMul: 0.5,     // オーバーヒート（クーリング）中の移動速度の倍率（仮: 0.5 = −50%）。熱が下がり切るまで続く
    range: 420,            // ねらいの射程（仮）
    // 手動ねらいの吸着（操作感）: ねらいから ±coneDeg の中で一番近い敵へ、弾の向きを strength の割合だけ寄せる
    aimAssist: {
      coneDeg: 12,         // 吸着する角度の幅（片側。目安 ±12度）
      strength: 0.5,       // 寄せる割合（1で完全に敵の方へ向く。0で吸着なし）
    },
    aimGuideLen: 90,       // 手動ねらいで撃っている間のガイドの長さ（px。短く薄く）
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
      art: 'normal',               // 絵（js/art.js の ART.mouse のキー）
      walkFps: 8,                  // 歩行コマ送り（毎秒）。見た目だけの設定
      knockPx: 3,                  // 毛玉が当たった時のノックバック（1コマあたりの押し幅・px）
      knockDecay: 0.75,            // ノックバックの減衰（1コマごとにこの割合で残る）
      contactDamage: 8, contactCooldown: 0.5,
    },
    fast: {
      name: '早ネズミ', hp: 10, speed: 90 * 1.5, radius: 12,   // 速さ: ネズミの1.5倍
      art: 'fast',
      walkFps: 13,                 // 走りのコマ送り（速いほど速く回す）。見た目だけの設定
      knockPx: 3,                  // ノックバック（ネズミと同じ。大ネズミ・隊長・ボスには無い）
      knockDecay: 0.75,
      contactDamage: 6, contactCooldown: 0.5,
    },
    large: {
      name: '大ネズミ', hp: 100, speed: 90 * 0.6, radius: 24,  // 速さ: ネズミの0.6倍
      art: 'big',
      walkFps: 5,                  // 歩行コマ送り（大きくて重いのでゆっくり）。見た目だけの設定
      contactDamage: 14, contactCooldown: 0.6,
    },
    captain: {
      name: '大ネズミ隊長', hp: 300, speed: 72, radius: 30,    // 速さは仮（ネズミの0.8倍）
      art: 'captain',
      walkFps: 5,                  // 歩行コマ送り（毎秒）。大きくて重いのでゆっくり（大ネズミと同じ）。見た目だけの設定
      contactDamage: 18, contactCooldown: 0.6,
    },
    // v1.1: タヌキ（強い敵）。速くて硬く、倒すとスコアが大きい。出るのはステージの出現表に入っている所だけ（今は雨の公園）
    // 体力はネズミの5倍・速さはネズミの1.8倍（猫の歩く速さより速い）。ノックバックなし
    // 絵は assets/tanuki.png（静止画）と assets/tanuki-walk-1〜8.png（歩行コマ）
    tanuki: {
      name: 'タヌキ', hp: 20 * 5, speed: 90 * 1.8, radius: 18,
      art: 'tanuki',
      walkFps: 20,                 // 歩行コマ送り（毎秒）。8コマで1周 0.4秒。速く走るので、足が見える範囲で速めにする
      contactDamage: 12, contactCooldown: 0.5,
      score: 400,                  // 倒したときのスコア（ふつうの敵は score.kill の 10）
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
      approachSec: 2.0,       // 猫へ近づく時間（突撃の前）
      windupSec: 0.6,         // 突撃の予備動作（赤い帯で予告。この間に向きを決めて固定する）
      telegraphAlpha: 0.3,    // 予告の赤い帯・吸引の範囲の濃さ（予備動作の間）
      phase2: {
        hpRatio: 0.5,         // HPがこの割合を切ったら第2フェーズ
        approachSpeedMul: 1.25, // 第2フェーズでは近づく速さが少し上がる
        chargeCount: 2,       // 第2フェーズでは突撃が2連続（休みの前まで）
        pulseSec: 1.2,        // 移行の時の赤い脈打ちの時間
        glowAlpha: 0.35,      // 脈打ちの一番濃い所（後も薄く残る）
        shakeSec: 0.3,        // 移行の時の小さな揺れ
        shakePx: 4,
      },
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

  // おやつの段階: 強い敵ほど良いおやつ（xp は経験値、size は絵の大きさ、glow は光る強さ 0〜1）
  snackTier: {
    fish:  { xp: 1,   size: 38, glow: 0 },                          // 小魚（今までどおり）
    big:   { xp: 3,   size: 50, glow: 0.7,  color: '#ffd9a0' },     // 大きめのおやつ（大ネズミ）
    feast: { xp: 10,  size: 68, glow: 0.9,  color: '#fff3a0' },     // 豪華なおやつ（大ネズミ隊長・仮）
    boss:  { xp: 100, size: 80, glow: 1,    color: '#ffffff' },     // ボスの落とし物（従来どおり 100）
  },
  // 倒した敵が落とすおやつの段階
  dropTier: { rat: 'fish', fast: 'fish', large: 'big', captain: 'feast', boss: 'boss', crow: 'big', tanuki: 'big' },
  // ちゅーる（大ネズミ隊長がたまに落とす。拾うと体力が回復）
  churu: {
    chance: 0.3,           // 隊長を倒したとき、落とす確率（仮）
    heal: 20,              // 拾ったときの回復量（仮）
    size: 34,              // 絵（コード描画）の長さ
  },

  // おやつポイント: 拾った経験値のおやつ 1 につき、このポイント（仮）
  points: { perXp: 1 },

  // 永続強化（おやつポイントで買う。買った分は次のプレイからずっと効く。素の数値は変えない）
  // v1.1: 上限を Lv10 へ。Lv1〜5 の値段・効果は今までどおり（返金額も変わらない）。
  //       Lv6〜10 は「値段の伸び」を緩やかにし（Lv5の値段から ×tier2.growth ずつ）、1段の効果は tier2.perMul 倍（半分）にする
  perm: {
    maxLevel: 10,
    tier2: { from: 5, growth: 1.25, perMul: 0.5 },   // from: ここまでが今までの段階（Lv6から2段目の伸び）
    boots:  { name: '肉球ブーツ', desc: '移動が速くなる', per: 0.04, base: 60, growth: 1.8 },          // 1段階で移動速度 +4%
    cool:   { name: '冷却性能', desc: 'オーバーヒートの回復が速くなる', per: 0.06, base: 60, growth: 1.8 }, // 冷却時間 −6%
    bullet: { name: '強い毛玉', desc: '毛玉の威力が上がる', per: 0.05, base: 80, growth: 1.8 },        // 威力 +5%
    magnet: { name: 'おやつ磁石', desc: 'おやつを引き寄せる範囲が広がる', per: 15, base: 50, growth: 1.7 }, // 範囲 +15（v1.2: 6 → 15）
    hp:     { name: '体力アップ', desc: '最大体力が増える', per: 5, base: 70, growth: 1.8 },          // 最大体力 +5
  },

  // v1.1: おやつポイントで買える「次のプレイへの持ち越し」（強化画面の一番下の行）
  // ちゅーる: 広告の報酬（B・ルーレット）と同じ save.carry.churu を1本増やす。使い方も同じ（体力が減ったら1回だけ自動で回復・1プレイ1本）
  // max は「持っていられる本数」の上限（ポイントで買えるのはここまで。広告の報酬は今までどおり上限なし）
  carryShop: {
    churu: { name: 'ちゅーる持ち越し', desc: '次のプレイで、ピンチの時に1回回復', price: 500, max: 3 },
  },

  // エンドレス（クリア後も続けられる）。rampSec ごとに、敵の出現が増え、体力が上がる（仮）
  endless: { rampSec: 60, spawnPerStep: 0.15, hpPerStep: 0.10 },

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
    subMax: 4,                                                    // サブ武器は最大4つ（v1.2: 2 → 4。全種）
    subLvMax: 3,                                                  // サブ武器の最大Lv
    // 終盤の候補枯れ対策: 何度でも取れる小アップ（常時候補。有限候補が尽きても3択がちゅーるだけにならない）
    minorPow: { name: '威力アップ（小）', add: 0.04 },            // 毛玉の威力 +4%（取るたびに重なる）
    minorSpd: { name: '移動アップ（小）', add: 0.03 },            // 移動速度 +3%（取るたびに重なる）
    minorHp:  { name: '体力アップ（小）', add: 5 },              // 最大体力 +5（今の体力も +5）
    // 毛玉の派生（それぞれ1回だけ取れる）
    static:  { name: '静電気毛玉', chainMul: 0.5, chainRange: 90 },  // 当たった先の近くの敵にも半分のダメージ
    giant:   { name: '巨大毛玉', sizeMul: 1.8, dmgMul: 1.5 },       // 大きく、ダメージ ×1.5
    long:    { name: '長毛毛玉', pierce: 1 },                        // 敵を1体すり抜ける
  },

  // サブ武器
  sub: {
    matatabi: {
      name: 'またたびボム', cd: 4, range: 380, radius: 70, damage: 15,   // 足元で爆発する（従来の効果。名前だけ変更）
      pullRadius: 120, pull: 40, perLvDamage: 0.3,   // Lvごとにダメージ+30%
    },
    // またたび弾（新）: 毛玉とは別に一定間隔で発射。一番近い敵へふらふら寄っていき、当たると小ダメージ＋敵が少しの間うっとり止まる
    tabi: {
      name: 'またたび弾', cd: 2.5, range: 420, speed: 320, turn: 5, wobble: 1.2,   // 発射の間隔・射程・速さ・曲がる速さ（rad/秒）・ふらふらの大きさ
      life: 4, radius: 9, damage: 6, stunSec: 1.2,                                // 寿命・当たり判定・ダメージ・うっとりの時間（秒）
      cdPerLv: 0.85, stunPerLv: 0.3, dmgPerLv: 0.2, maxLv: 5,                     // 段階ごと: 間隔×0.85・止まる時間+30%・ダメージ+20%。最大5段階
    },
    laser: {
      name: 'レーザーポインター', cd: 6, life: 3, lifePerLv: 1, reach: 200, lure: 260,
    },
    nekojarashi: {
      name: '猫じゃらし旋回', radius: 85, speed: 2.2, size: 22, damage: 8, hitCd: 0.5,
    },
  },

  // 絵の差し替え口（ファイル名を入れると絵で描く。null なら今のコード描画）
  // crow は羽ばたきの2コマ（上げた姿・下げた姿の順）。480×480・中心が絵の中心
  art: {
    bullet: 'assets/bullet-yarn.png',                      // 毛玉の弾（240×240）
    crow: ['assets/crow-1.png', 'assets/crow-2.png'],      // カラス（480×480・2コマ）
    tabi: 'assets/bullet-matatabi.png',                    // またたび弾（240×240）
  },

  // カラス（上空から来る敵）。まず影だけが地面に出て猫へ寄り、影が近づくと急降下して当たる。
  // 降下の後は少し地面で跳ね、そのあと飛び去る（倒さなくても消える。その時は数えない・おやつも落とさない）
  crow: {
    name: 'カラス', hp: 60, radius: 20,
    startSec: 180,         // 出始める時刻（3分から）
    spawnEverySec: 14,     // 出す間隔（秒）
    maxAlive: 2,           // 同時に出ている数の上限（少なめ）
    shadowSpeed: 120,      // 影が猫へ寄る速さ（px/秒）
    diveDistance: 60,      // 影がこの距離まで寄ると急降下に入る（降下の間も、影は猫の上へ寄り続ける）
    diveHeight: 280,       // 急降下を始める高さ（絵を地面から上げる量・px）
    diveSec: 0.5,          // 急降下にかかる時間（秒）
    contactDamage: 15,     // 降下で当たったときのダメージ（仮）
    hops: 2,               // 着地して跳ねる回数
    hopSec: 0.35,          // 1回の跳ねる時間（秒）
    hopHeight: 26,         // 跳ねる高さ（px）
    hopDist: 30,           // 1回の跳ねで進む距離（px）
    flySpeed: 260,         // 飛び去る速さ（px/秒）
    flySec: 2.5,           // 飛び去るまでの時間（秒。その前に部屋の外へ出れば消える）
    flyHeight: 220,        // 飛び去るときの高さ（px）
    hittableHeight: 60,    // この高さより低いときだけ、毛玉が当たる（影の間と高い所は当たらない）
  },

  // 体力0のとき・クリア時のスコア計算（仮）
  score: { kill: 10, boss: 500, clear: 1000, xp: 1 },

  // ハイスコアの保存先（localStorage のキー）
  storageKey: 'gatling-nyan.hiscore',   // 旧い保存（リビングのハイスコア）。今も、リビングの値を同じ場所に書く（互換）
  saveKey: 'gatling-nyan.save',          // ステージごとのハイスコア・解放の状態・選んでいるステージ

  // ステージ（上から順に解放される。最初はリビングだけ）
  // bg: 'art' = リビングの絵 / { image, color } = 絵（読めないときは color で塗る）
  // 家具・花壇・木などの判定は js/stage.js の STAGE_LAYOUTS にある
  // spawnMul: 敵の出現の多さ（間隔を割る倍率）。敵の数値（体力・速さ・ダメージ）は変えない
  // v1.1 で足した、ステージごとの上書き（書かなければ今までどおり。リビング・庭・夜の公園は何も変わらない）:
  //   spawn: { table, startInterval, minInterval, rampSec, captainAt, bossAt, maxAlive … } … CONFIG.spawn の項目を、このステージだけ置き換える（敵の顔ぶれ・出現の間隔・隊長とボスの時刻）
  //   hpMul: 敵の体力の倍率（難しさ。ボスにも掛かる）
  //   timeLimit: このステージの制限時間（秒）。書かなければ CONFIG.timeLimit（10分）
  //   targetScore: 目標スコア。制限時間になった時、これに届いていればクリア、届いていなければゲームオーバー（ボスを倒せば、届かなくてもクリア）
  //   rain: 雨の演出（drops = 雨粒の数、speed = 落ちる速さ px/秒、color）
  // dark / light: 夜の公園の暗い視界（dark は暗さ 0〜1、light は猫の周りの明るい円の半径（px））
  stages: [
    { id: 'living', name: 'リビング', bg: 'art', spawnMul: 1 },
    { id: 'garden', name: '庭', bg: { image: 'assets/stage-garden.png', color: '#3c6e3f' }, spawnMul: 1.6 },
    { id: 'park', name: '夜の公園', bg: { image: 'assets/stage-park-night.png', color: '#1b2446' }, spawnMul: 1,
      dark: 0.82, light: { inner: 150, outer: 340 } },
    // v1.1: ステージ4「雨の公園」。夜の公園をクリアすると開く。90秒の短期決戦で、タヌキが出る
    // 背景は雨の公園の絵（assets/stage-park-rain.png）。配置は夜の公園と同じなので、障害物の判定は夜の公園と共有。雨と暗さはコードでも重ねて描く
    { id: 'rainpark', name: '雨の公園', bg: { image: 'assets/stage-park-rain.png', color: '#1d2a3a' }, spawnMul: 1,
      dark: 0.55, light: { inner: 190, outer: 420 },
      rain: { drops: 260, speed: 900, color: 'rgba(170,200,255,0.35)' },
      hpMul: 2.2,                 // 難しさ ×2.2（敵の体力）
      timeLimit: 90,              // 90秒
      targetScore: 1500,          // 目標スコア
      spawn: {
        startInterval: 0.7,       // 出現の間隔は 0.7秒のまま（だんだん短くはならない）
        minInterval: 0.7,
        // 顔ぶれ: タヌキが 10%（重みの合計 1 のうち 0.1）
        table: [{ from: 0, weights: { rat: 0.55, fast: 0.25, large: 0.1, tanuki: 0.1 } }],
        captainAt: [],            // 隊長は出ない
        bossAt: 60,               // ボスは 1:00 に出る（残り30秒）
      } },
  ],

  // ランダムイベント（プレイ中に、一定間隔でどれか1つ。ボスがいる間は始めない）
  events: {
    gapMinSec: 90,           // 次のイベントまでの間隔（ランダム）の下限（秒）
    gapMaxSec: 150,          // 上限（秒）
    durationSec: 20,         // 続く時間（秒）
    bannerSec: 2.0,          // 始まりの帯を出す時間（秒）
    rush: { name: 'ネズミラッシュ', spawnMul: 3, color: '#ff7a6b' },      // 敵の出現が3倍くらい
    treat: { name: 'おやつフィーバー', dropMul: 3, color: '#ffd34e' },    // おやつが出る数が3倍くらい
    captain: { name: '隊長接近', count: 1, color: '#b99cff' },            // 大ネズミ隊長が追加で1体
  },

  // タイトル画面の演出（キービジュアルの銃口から、テロップが飛び出す）
  title: {
    stageHintSec: 3,           // ステージ名をタップした時の解放の吹き出しの表示時間（秒）
    // 猫の撃ち出し（catfire-1〜12、960×960。コマごとの銃口の座標・絵の中）
    // 1〜8=狙い（口を閉じて銃を構える） 9・10=咆哮と反動の最大 11・12=収まりかけ
    catMuzzle: [
      { x: 93, y: 738 },   // 1
      { x: 97, y: 778 },   // 2
      { x: 93, y: 741 },   // 3
      { x: 93, y: 739 },   // 4
      { x: 94, y: 743 },   // 5
      { x: 93, y: 671 },   // 6
      { x: 93, y: 757 },   // 7
      { x: 93, y: 672 },   // 8
      { x: 93, y: 686 },   // 9（打ち出しのコマ。テロップはここから打ち出す）
      { x: 93, y: 675 },   // 10
      { x: 93, y: 758 },   // 11
      { x: 94, y: 737 },   // 12
    ],
    // 撃ち出しの絵は、足元（下端 y=880）が今の絵より下にある。猫の位置は今と同じになるよう、描く位置をずらす
    catArtFeetY: 880,                // 撃ち出しの絵の接地線（絵の中の y）
    catFrameSec: 0.06,               // 狙い・撃ち出しのコマ送り（1コマ 60ms）
    catShotFrame: 9,                 // 打ち出すコマ（1始まり。9コマ目の開始で打ち出す）
    catBurstStepSec: 0.08,           // 待機中の短い連射で、コマを送る間隔（9→10→11→12→1）
    // 登場シークエンス: 右奥の遠くから駆けてくる(runSec) → 滑って急停止(stopSec) → 狙い（catfire 1〜8）→ 1文字ずつ連射（launchSec から）
    runSec: 1.25,                    // 走り。5コマの駆け足を4周（20コマ）
    runFps: 16,                      // 走りのコマ送り（毎秒）
    // 走りのコマ（assets/runfront-N.png の N・頭の中心 x・足元 y・頭の幅・宙に浮く高さ。絵の中の座標）
    // 絵ごとに猫の大きさが違うので、頭の幅（runHeadW）でそろえてから使う。伸びる → 前足が着く → 腰が上がる → 縮む → 蹴る
    runCycle: [
      { n: 5, x: 317, feet: 880, head: 135, hop: 46 },
      { n: 4, x: 293, feet: 880, head: 143, hop: 14 },
      { n: 6, x: 294, feet: 880, head: 178, hop: 0 },
      { n: 7, x: 237, feet: 872, head: 175, hop: 6 },
      { n: 8, x: 274, feet: 848, head: 192, hop: 22 },
    ],
    runHeadW: 160,                   // そろえる頭の幅（撃ち出しの絵の猫と同じ大きさ）
    runHeadX: 230,                   // 定位置での頭の中心 x（撃ち出しの絵の中の座標）
    runStartScale: 0.27,             // 走り始めの大きさ（遠くにいる）
    runFromX: 0.95,                  // 走り始めの位置: 画面の幅の、左から何割の所か（右の端）
    runFromY: -0.34,                 // 走り始めの位置: 定位置から、絵の一辺の何割ぶん上（奥）へ
    stopSec: 0.35,                   // 急停止（runfront-stop）の時間
    stopSlide: 0.2,                  // 急停止で滑る距離（絵の幅の割合）
    stopLean: 0.2,                   // 急停止で後ろへ反る強さ（止まると戻る）
    stopScale: 1.08,                 // 急停止の絵の大きさ（頭の大きさを撃ち出しの絵に合わせる）
    runFeetY: 880,                   // 急停止（runfront-stop）の接地線（絵の中の y）
    catFeetY: 726,                   // 猫の接地線（画面上。今の位置を保つ基準）。撃ち出し・待機の絵はここに足元を合わせる
    tapLockSec: 0.5,                 // 登場の最初の、タップ不可の時間（誤タップ防止）
    textFadeSec: 0.4,                // 登場が収まった後、文字・ボタンがふわっと出る時間
    launchSec: 2.08,                 // 最初の1文字を撃つ時刻（= runSec + stopSec + (catShotFrame-1) × catFrameSec。1.25 + 0.35 + 0.48）
    // 迫力の演出（控えめめに調整）
    zoomAmt: 0.06,                   // 猫が近づくと、画面がこれだけ寄る（倍率の増え分）
    stepKick: 2.2,                   // 足音ごとの画面の揺れ（px）
    dustEverySec: 0.06,              // 走りの土煙を出す間隔
    dustLifeSec: 0.5,                // 土煙が消えるまでの時間
    speedLines: 7,                   // 走りのスピード線の本数
    flashLightSec: 0.22,             // 撃った瞬間の画面の明るさの時間
    flashLight: [0.16, 0.34],        // その明るさ（最初の1発・最後の「にゃん」）。まぶしすぎないよう控えめ
    // ロゴの部品（assets/logo-1〜6.png）。ロゴ全体（1674×619）の中の置き場所。tools/logo/make_logo.js が出す数字を写す
    logoPieces: [
      { x: 51, y: 14, w: 378, h: 325 },      // ガ
      { x: 396, y: 21, w: 275, h: 302 },     // ト
      { x: 690, y: 10, w: 274, h: 302 },     // リ
      { x: 980, y: 11, w: 318, h: 296 },     // ン
      { x: 1292, y: 10, w: 364, h: 302 },    // グ
      { x: 313, y: 298, w: 1289, h: 316 },   // にゃん
    ],
    shotAt: [0, 0.12, 0.24, 0.36, 0.48, 0.82],  // 部品を撃つ時刻（最初の1発からの秒）。5文字を連射し、少しためて「にゃん」
    pieceFlySec: 0.34,               // 1文字が銃口から定位置へ飛ぶ時間（最後の「にゃん」は flySec まで）
    flySec: 1.27,                    // 最初の1発から、「にゃん」が収まってロゴが完成するまでの時間
    shotKick: 0.035,                 // 1発ごとに猫が後ろへ下がる量（絵の幅の割合）
    shotShake: 3,                    // 1発ごとの画面の揺れ（px）
    flashFrameSec: 0.06,             // 銃口フラッシュ（flash-1〜6）の1コマの時間
    smokeEverySec: 0.12,             // 硝煙を出す間隔（飛んでいる間）
    smokeLifeSec: 1.3,               // 硝煙が消えるまでの時間
    shellCount: 6,                   // 着地のときに飛び散る薬莢の数
    shellSec: 0.9,                   // 薬莢が飛んでいる時間
    shakeAmp: 6,                     // 着地の揺れの大きさ（px）
    shakeSec: 0.5,                   // 揺れる時間
    bounceH: 0.05,                   // 着地のあと、テロップが小さく1回弾む高さ（テロップの高さの割合）
    bounceScale: 0.03,               // 弾むときの大きさの増え分（割合）
    bounceSec: 0.45,                 // 弾んで落ち着くまでの時間
    idleSec: 0.6,                    // 着地の後、待機の動き（呼吸・揺れ）を始めるまでの時間
    idleBreathAmp: 0.012,            // 待機中の猫の呼吸（割合）
    idleBreathSec: 2.6,              // 呼吸の周期
    idleSwayRad: 0.008,             // 待機中の猫の小さな揺れ（ラジアン。約0.5度）
    idleSwaySec: 3.7,                // 揺れの周期
    glow: { alpha: 0.16, radius: 0.85 },  // 背景の明かり（猫の後ろ。弱くゆらぐ）
    bgDim: 0.68,                     // 背景（ステージ絵）を暗くする割合（文字・猫が読めるように）
    floatH: 0.012,                   // テロップの浮き沈み（テロップの高さの割合）
    floatSec: 3.2,                   // 浮き沈みの周期
    sweepEverySec: 4.5,              // テロップに光が流れる間隔（数秒に1回）
    sweepSec: 0.9,                   // 光が流れきるまでの時間
    sweepAlpha: 0.32,                // 光の一番明るい所の濃さ
    driftCount: 6,                   // 猫の周りに漂う薬莢・毛玉の数（少なめ）
    startPulseAmp: 0.025,            // 「はじめる」の誘いの脈打ち（大きさの割合。押していない間だけ）
    startPulseSec: 1.8,              // 脈打ちの周期
    sparkEverySec: 2.2,              // 小さなフラッシュと薬莢が出る間隔
  },

  // 画面の見た目（ボタン・3択）。トンマナ: 押せそうな厚み・押した時に沈む・コミカルに
  ui: {
    btnDepth: 6,                     // ボタンの下の厚み（px）。押すと、この厚みぶん沈む
    pressMs: 120,                    // 押した反応の長さ（ms）。3択は、この後に選ぶ
    appearMs: 260,                   // 3択カードが出てくる時間（ms）。終わりの画面の文字も同じ長さ
  },

  // 終わりの画面（結果）: 数え上げと称号。点数の計算は変えない（称号は表示だけ）
  result: {
    countStartMs: 350,     // 最初の数字（スコア）が数え始めるまで（ms）
    countStaggerMs: 260,   // 撃破・生きた時間は、この分ずつ遅れて数え始める（ms）
    countSec: 0.9,         // 1つの数字が 0 から本当の値まで数える時間（秒）
    clearCatPx: 220,       // クリアの猫の大きさ（最大。画面が低いときは縮む）
    overCatPx: 190,        // ゲームオーバーの猫の大きさ（最大）
    // 称号（点数が min 以上で付く。上から順に見て、最後に当たったものが付く）
    // ※ 仮の境目。実際のプレイの点数の分布が取れたら決め直す
    titles: [
      { min: 0,    name: '見習い' },
      { min: 1500, name: '一人前' },
      { min: 4000, name: 'ベテラン' },
      { min: 8000, name: '伝説' },
    ],
  },

  // BGM（曲のファイルと、効果音に対する音量）。曲を替えるときは url と name を書き換えるだけ
  // alt: OGG を鳴らせない端末（iOS 18.4 より前など）用の MP3。altLoop は、その中のループ位置（44100Hz のサンプル数）
  // MP3 は、ループの終わりの後ろにループの頭の2秒を継ぎ足して作ってある。頭に短い無音が入っても途切れないよう、始まりも終わりも 0.5秒（22050）後ろへずらす
  bgm: {
    volume: 0.1,          // 全体の音量（効果音より下。聴いて調整する値）
    fadeSec: 0.8,         // 曲の切り替えのフェード（秒）
    credit: 'BGM: MusMus', // タイトル画面の隅の表記（利用条件）
    main: { url: 'assets/bgm/battle-main.ogg', alt: 'assets/bgm/battle-main.mp3', altLoop: [663639 + 22050, 8540173 + 22050], name: 'イクスゲイナー' },        // 通常戦闘（MusMus・BGM-170）
    boss: { url: 'assets/bgm/battle-boss.ogg', alt: 'assets/bgm/battle-boss.mp3', altLoop: [0 + 22050, 4360320 + 22050], name: 'Edge of the galaxy' },   // ボス戦（MusMus・BGM-045）
    title: { url: 'assets/bgm/title.ogg', alt: 'assets/bgm/title.mp3', altLoop: [35286 + 22050, 2843093 + 22050], name: 'Sonorously Box' },   // タイトル画面（MusMus）
    result: { url: 'assets/bgm/result.ogg', alt: 'assets/bgm/result.mp3', altLoop: [987856 + 22050, 5298676 + 22050], name: 'Stardrops' },     // リザルト画面（クリア・ゲームオーバー。MusMus）
  },

  // スタンプ作者ページ（導線）
  // 今は「近日公開」で押せない（無効）。審査が通ったら enabled を true にすると、押せるボタンに戻る
  line: {
    enabled: false,
    disabledLabel: 'LINEスタンプ近日公開',        // 無効のときの文字
    enabledLabel: 'LINEスタンプ作者ページ（仮）',  // 有効のときの文字（審査後は個別セットの案内に変える）
    url: 'https://store.line.me/stickershop/author/1717696/ja',
  },
  // Game Center（アプリ版だけ）。リーダーボードのID（App Store Connect で作成済み・固定）。Web版では使わない
  gamecenter: {
    scoreBoard: 'gatlingnyan_endless_score',   // エンドレスのスコア
    timeBoard: 'gatlingnyan_endless_time',     // エンドレスの生存時間（秒）
    buttonLabel: 'ランキング',                  // ランキングを開くボタンの文字
  },
  // 演出だけの数値（ゲームの数値・難しさには影響しない）。グレード: 小＝当たりの数字など、中＝レベルアップ・被ダメ、大＝新記録・クリア
  feedback: {
    small: {
      popupLifeSec: 0.5,    // ダメージの数字が消えるまで
      popupRisePx: 22,      // 数字が浮かぶ高さ
      popupSize: 13,        // 数字の大きさ（小さく・短く）
      popupMax: 16,         // 同時に出す数字の上限（多い時は古いものから消す）
      hpBlinkSec: 0.5,      // HPバーの点滅時間
      hpBlinkHz: 12,
      heatBlinkSec: 1.2,    // オーバーヒート開始時の熱ゲージの点滅
      heatBlinkHz: 6,
      enemyFlashSec: 0.03,  // 毛玉が当たった敵が白く光る時間（約2コマ）
      trailPoints: 4,       // 毛玉の軌跡（残像）の点の数（多いほど長い）
      trailAlpha: 0.35,     // 軌跡の一番濃い所の濃さ
      squashSec: 0.1,       // 当たった瞬間の変形（つぶれて跳ねる）の時間。全部の敵に付く（当たり判定は変えない）
      squashAmp: 0.14,      // 変形の強さ（割合）。つぶれる横の広がり・縦の縮み
    },
    medium: {
      hurtSec: 0.35,        // 被ダメの画面の端の赤
      hurtAlpha: 0.5,
      sparkCount: 14,       // レベルアップのキラキラの数
      sparkLifeSec: 0.7,
      flashSec: 0.25,       // レベルアップの一瞬の明るさ
      flashAlpha: 0.35,
      popSec: 0.3,          // 撃破の破裂: 膨らんで消えるまで
      popScale: 1.3,        // 膨らむ大きさ（最大）
      popSparkCount: 10,    // 飛び散る粒・星の数
      popSparkLifeSec: 0.5,
      zoomSec: 0.2,         // レベルアップの一瞬の寄り（時間）
      zoomAmt: 0.02,        // 寄る量（倍率の増え分。2%）
      xpFlySec: 0.4,        // おやつの経験値の数字が、HUD へ吸い込まれる時間
      xpArcPx: 30,          // 飛ぶ途中の、山なりの高さ
      xpPopSec: 0.18,       // HUD に着いてから、数字が弾む時間
      xpPopScale: 1.35,     // 弾みの大きさ（最大）
      xpSize: 13,           // 数字の大きさ（px）
      xpLvSize: 18,         // レベルアップの時の数字の大きさ（少し大きく）
      xpLvPopScale: 1.6,    // レベルアップの時の弾みの大きさ
    },
    large: {
      sparkCount: 18,       // 新記録・クリアのキラキラ（中より多く、少し長く）
      sparkLifeSec: 0.8,
      flashSec: 0.3,
      flashAlpha: 0.3,
      warnSec: 2.2,         // ボス登場の WARNING の帯が出ている時間（操作は止まらない）
      warnSlideSec: 0.25,   // 帯が左から入ってくる時間
      shakeSec: 0.4,        // ボス登場の画面の揺れ
      shakePx: 5,           // 揺れの最大の大きさ
      slowSec: 0.4,         // 隊長・ボス撃破のスロー（実時間）。ボス撃破はクリア画面も同じ時間だけ待つ
      slowScale: 0.35,      // スロー中の時間の速さ（0.35 = 35%の速さ）
      zoomSec: 0.4,         // ボス撃破の一瞬の寄り（スローと同じ時間。組にして出す）
      zoomAmt: 0.04,        // 寄る量（倍率の増え分。4%）
      hitStopMs: 15,        // 隊長・ボスに毛玉が当たった時の凍結（両者とも。10〜20msの範囲）
    },
  },
};

// フォント（3役）: 見出し＝一番太い、本文＝丸い太字、数字＝濃く太い。
// Webフォントが読めない環境では、後ろの候補（今のフォント）に落ちる
const FONT_STACK = '"M PLUS Rounded 1c", "Hiragino Maru Gothic ProN", "Arial Rounded MT Bold", sans-serif';
const FONT_HEAD = 900;
const FONT_BODY = 700;
const FONT_NUM = 800;
