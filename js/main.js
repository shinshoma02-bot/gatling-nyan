// ゲームの起点: 画面サイズ・カメラ・画面の切り替え（タイトル→プレイ→クリア/ゲームオーバー）・ゲームループ
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

let screenW = 0;   // CSSピクセル
let screenH = 0;
let dpr = 1;
let viewScale = 1; // ワールド単位 → CSSピクセルの倍率

const stage = new Stage();
const input = new Input(canvas);

// ゲーム全体の状態（デバッグ・テストからも参照する）
const game = {
  screen: 'title',   // 'title' | 'play' | 'over' | 'clear'
  frozen: false,     // テスト用。true の間は時間を進めず、描画だけ行う
  titleT: 0,         // タイトル画面の演出の時間（秒）
  stage,
  input,
  save: null,        // ステージごとの記録（下で読む）
  stageId: null,     // 今選んでいるステージ
  hiscore: 0,        // 今のステージのハイスコア
  event: null,       // 起きているランダムイベント { kind, left }
  eventTimer: 0,     // 次のイベントまでの時間（秒）
  eventBanner: null, // 始まりの帯 { kind, t }
  spawnRate: 1,      // 敵の出現の速さの倍率（ステージ・イベント）
  endless: false,    // エンドレス（クリア後に続けている）
  endlessRun: false, // このプレイでエンドレスに入ったか（結果の表示に使う）
  endlessT: 0,       // エンドレスで続けている時間（秒）
  clearedOnce: false,// 一度クリアしたか（クリアの点は、続けても残る）
  earned: 0,         // 今の結果で増えたおやつポイント
  pointsCounted: 0,  // このプレイで、おやつポイントに数え終わった経験値（重ねて数えない）
  titleCat: new Player(0, 0),
  settingsPage: 'top',   // 設定の画面: 'top' | 'control' | 'sound' | 'buttons' | 'credit'
  settingsFrom: 'title', // 設定を開いた元（もどる先）: 'title' | 'pause'
  settingsPreview: null, // 試し場の矩形（描いた時に決まる）
  trial: { L: null, R: null, F: null },   // 試し場で触っている指
  pauseConfirm: false,   // ポーズの「タイトルへもどる」の確認中か
  doubled: false,        // このランで、広告でおやつポイントを2倍にしたか（1ランに1回）
  doubling: false,       // 広告を見ている途中か（二重に出さない）
  adWatched: false,      // このリザルトで広告を見たか（見たら、報酬を選ぶ。ボタンは出さない）
  adPanel: null,         // 報酬の選択の画面（{ runId, stage: 'pick' | 'roulette' }）。null = 出していない
  roulette: null,        // ルーレット（{ runId, item, spinAt }）。結果は回す前に決める
  stageHintAt: null,     // ステージ名をタップした時刻（performance.now）。解放の吹き出しを出す時間に使う
  revivedThisRun: false, // このランで復活を使ったか（1ランに1回）
  reviving: false,       // 復活の広告を見ている途中か
  dailyBusy: false,      // タイトルの1日1回ボーナスの広告を見ている途中か
  churuCarried: 0,       // 次のランから持ち越したちゅーる（今のランで、まだ使っていない分）
  runId: 0,              // ラン（1回のプレイ）の番号。広告の途中でランが変わっても、別のランに付けない
  guide: { cat: 'enemy', scroll: 0, max: 0, drag: null },   // ガイドの画面（カテゴリ・スクロール）
  runControl: 'twin',    // 今のプレイの操作方法（ポーズ中に変えたら、その場で今のランにも反映する。setControl で更新）
  buttons: [],       // 画面のボタン（画面座標の矩形）
  get over() { return this.screen === 'over'; },

  // 新しいプレイを始める（タイトル・終わりの画面から）
  start() {
    newRun();
    this.screen = 'play';
  },

  // 1フレーム分の時間を進める（テストでは描画せずに呼ぶ）
  simulate(seconds) {
    // 大きな時間幅でも壁のすり抜けが起きないよう、1/60秒ずつ区切って進める
    let left = seconds;
    while (left > 1e-9) {
      const step = Math.min(left, 1 / 60);
      update(step);
      left -= step;
    }
  },

  // 敵を倒したとき: おやつを落とす
  dropSnack(e) {
    // 敵の強さで、おやつの段階が決まる（強い敵ほど良いおやつ）
    const tier = CONFIG.dropTier[e.kind] || 'fish';
    const T = CONFIG.snackTier[tier];
    // おやつフィーバー中は、同じ場所に出る数が増える（1つあたりの経験値は変えない）
    const n = this.event && this.event.kind === 'treat' ? CONFIG.events.treat.dropMul : 1;
    for (let i = 0; i < n; i++) {
      if (this.snacks.length >= CONFIG.snack.max) break;
      const jx = i === 0 ? 0 : (Math.random() - 0.5) * 60;
      const jy = i === 0 ? 0 : (Math.random() - 0.5) * 60;
      this.snacks.push(new Snack(e.x + jx, e.y + jy, T.xp, { tier }));
    }
    // 大ネズミ隊長は、たまにちゅーるも落とす（確率は CONFIG）
    if (e.kind === 'captain' && this.snacks.length < CONFIG.snack.max && Math.random() < CONFIG.churu.chance) {
      this.snacks.push(new Churu(e.x, e.y + 24));
    }
    Sound.play('kill');
  },

  // ちゅーるで体力を回復（最大体力を超えない）
  healPlayer(n) {
    const p = this.player;
    p.hp = Math.min(p.maxHp, p.hp + n);
    Sound.play('heal');
  },

  // 経験値を入れる。レベルが上がったら、3択を出す順番を増やす
  addXp(n) {
    this.xp += n;
    this.totalXp += n;
    while (this.xp >= this.xpNeed()) {
      this.xp -= this.xpNeed();
      this.level += 1;
      this.pendingLevels += 1;
    }
  },

  xpNeed() {
    return CONFIG.xp.first + (this.level - 1) * CONFIG.xp.step;
  },

  xpRatio() {
    return this.xp / this.xpNeed();
  },

  // スコア: 撃破・経験値・ボス・クリアで決まる（仮の計算式）
  score() {
    const S = CONFIG.score;
    let s = this.enemies.kills * S.kill + (this.enemies.bonusScore || 0) + Math.floor(this.totalXp) * S.xp;
    if (this.bossDown) s += S.boss;
    if (this.screen === 'clear' || this.clearedOnce) s += S.clear;
    return s;
  },

  // タイトルの登場をスキップ: 終わった状態（テロップ収納・文字とボタン）へ一気に進める
  // 進めるだけなので、飛ばした部分の音は鳴らない（update は今の時刻から先だけ音を出す）
  skipTitle() {
    this.titleT = Math.max(this.titleT, titleIntroEnd());
  },

  // 3択の中から選ぶ（i は 0〜2）
  chooseUpgrade(i) {
    if (!this.levelUp) return;
    const choice = this.levelUp.choices[i];
    if (!choice) return;
    applyChoice(this, choice);
    this.levelUp = null;
  },
};
window.game = game;

// ---- ステージの記録（ハイスコア・クリア・解放）。1つの保存にまとめる ----
const STAGE_IDS = CONFIG.stages.map((s) => s.id);

function loadSave() {
  let s = null;
  try { s = JSON.parse(localStorage.getItem(CONFIG.saveKey)); } catch (e) { s = null; }
  if (!s || typeof s !== 'object') {
    // 初めての保存: 旧い保存（リビングのハイスコア）を引き継ぐ
    s = { hi: { [STAGE_IDS[0]]: loadHiscore() }, cleared: {}, unlocked: {}, selected: STAGE_IDS[0] };
  }
  s.hi = s.hi || {};
  s.cleared = s.cleared || {};
  s.unlocked = s.unlocked || {};
  STAGE_IDS.forEach((id, i) => {
    if (!(id in s.hi)) s.hi[id] = 0;
    // 解放: 最初のステージは最初から。次は、前のステージをクリアしたら開く
    if (i === 0 || s.cleared[STAGE_IDS[i - 1]]) s.unlocked[id] = true;
    s.unlocked[id] = !!s.unlocked[id];
  });
  if (!s.unlocked[s.selected]) s.selected = STAGE_IDS[0];
  // おやつポイント・永続強化・エンドレスの最長（古い保存には無いので、ここで足す）
  s.points = Number(s.points) || 0;
  s.perm = s.perm || {};
  for (const id of PERM_IDS) s.perm[id] = Math.min(CONFIG.perm.maxLevel, Math.max(0, Number(s.perm[id]) || 0));
  s.endless = s.endless || {};
  // 操作方法（設定）と音のON/OFF。古い保存には無いので、ここで既定を入れる
  s.control = CONFIG.control.modes.includes(s.control) ? s.control : CONFIG.control.default;
  // 音量（BGM・効果音を別々に 0〜100%）。古い保存の「音ON/OFF」は、OFFなら0%、ONなら100%にする
  const V = CONFIG.settings;
  const snap = (v) => Math.min(100, Math.max(0, Math.round(Number(v) / V.volStep) * V.volStep));
  const legacy = s.sound === false ? 0 : V.volDefault;
  s.vol = { bgm: snap(s.vol?.bgm ?? legacy), sfx: snap(s.vol?.sfx ?? legacy) };
  delete s.sound;
  s.btnSize = V.sizeIds.includes(s.btnSize) ? s.btnSize : V.sizeDefault;
  // 広告を消す（買い切り）を買ったか。買っていれば、リワード広告のボタンは出さない
  s.adsRemoved = !!s.adsRemoved;
  // 次のランへ持ち越すもの（ちゅーるの本数・最初の経験値）と、タイトルの1日1回ボーナスを受け取った日（'YYYY-MM-DD'）
  s.carry = { churu: Math.max(0, Math.floor(Number(s.carry?.churu) || 0)), xp: Math.max(0, Number(s.carry?.xp) || 0) };
  s.dailyDate = typeof s.dailyDate === 'string' ? s.dailyDate : '';
  return s;
}

function writeSave() {
  try {
    localStorage.setItem(CONFIG.saveKey, JSON.stringify(game.save));
    // 旧い保存の場所にも、リビングのハイスコアを書く（古い版と数字が食い違わないように）
    localStorage.setItem(CONFIG.storageKey, String(game.save.hi[STAGE_IDS[0]] || 0));
  } catch (e) {
    // 保存できない環境（プライベートモードなど）は、今回だけの記録にする
  }
}

function stageCfg(id) {
  return CONFIG.stages.find((s) => s.id === id);
}

// 今のステージの制限時間（秒）。ステージに timeLimit が無ければ、今までどおり CONFIG.timeLimit（10分）
function stageTimeLimit() {
  const st = stageCfg(game.stageId);
  return (st && st.timeLimit) || CONFIG.timeLimit;
}

// 今のステージの目標スコア（無ければ null）
function stageTargetScore() {
  const st = stageCfg(game.stageId);
  return (st && st.targetScore) || null;
}

// ステージを選ぶ（タイトルで）。ハイスコアは、そのステージのものに切り替える
function selectStage(id) {
  game.stageId = id;
  game.save.selected = id;
  game.hiscore = game.save.hi[id];
  stage.setStage(id);
  writeSave();
}

game.save = loadSave();
input.setMode(game.save.control);   // 保存してある操作方法で始まる
applySettings();                     // 保存してある音量・ボタンの大きさ
GameCenter.init();                   // アプリ版のみ: Game Center へ静かにサインイン（Web版は何もしない）
Ads.startWhenReady();                // アプリ版のみ: タイトルが出て前面に来たら、ATT の確認 → 広告の初期化（Web版は何もしない）
game.stageId = game.save.selected;
game.hiscore = game.save.hi[game.stageId];
stage.setStage(game.stageId);

// 1回分のプレイの状態を作り直す
// takeCarry: 持ち越し（ちゅーる・最初の経験値）を、このランで使うか。起動直後の下準備（タイトルの裏）では使わない
//            （使うと、アプリを開き直しただけで、持ち越しのちゅーるが消えてしまうため）
function newRun(takeCarry = true) {
  game.runId += 1;
  game.doubled = false;
  game.doubling = false;
  game.adWatched = false;
  game.adPanel = null;
  game.roulette = null;
  game.revivedThisRun = false;
  game.reviving = false;
  // このプレイの操作方法は、ここで決めて固定する（プレイ中に設定で変えても、今のランは変わらない）
  input.setMode(game.save.control);
  game.runControl = game.save.control;
  game.up = { n: {} };
  game.player = new Player(CONFIG.room.w / 2, CONFIG.room.h * 0.75);
  game.player.gatling = new Gatling(game.up.n);
  game.player.invulT = 0;         // 復活の直後の無敵（秒）
  game.enemies = new EnemyManager();
  game.bullets = [];
  game.snacks = [];
  game.subs = new SubWeapons();
  game.time = 0;
  game.dying = null;      // やられアニメの経過時間（null = 倒れていない）
  game.level = 1;
  if (takeCarry) {
    game.xp = takeCarryAtStart();   // 次のランへ持ち越した経験値（最初のレベルアップが早くなる。点数には数えない）
  } else {
    game.xp = 0;
    game.churuCarried = 0;
  }
  game.totalXp = 0;
  game.pendingLevels = 0;
  game.levelUp = null;
  game.bossDown = false;
  game.bossDownT = 0;   // ボスを倒してからの時間（クリア画面までの待ち）
  game.lastShots = 0;
  game.lastOverheats = 0;
  // 体力: 素の体力＋永続強化（体力アップの分）
  game.player.maxHp = CONFIG.player.hp + permFx().hp;
  game.player.hp = game.player.maxHp;
  game.endless = false;
  game.endlessRun = false;
  game.endlessT = 0;
  game.clearedOnce = false;
  game.missedTarget = false;   // 目標スコアに届かずに時間切れで終わったか（結果の文に使う）
  game.earned = 0;
  game.pointsCounted = 0;
  game.lastHp = game.player.hp;
  game.buttons = [];
  game.ended = false;
  game.event = null;
  game.eventBanner = null;
  game.eventTimer = randBetween(CONFIG.events.gapMinSec, CONFIG.events.gapMaxSec);
  stage.setStage(game.stageId);
  Feedback.reset();
}
newRun(false);   // 起動直後の下準備。持ち越しは、はじめるを押した時のランで使う
game.screen = 'title';
Bgm.setMode('title');   // 最初はタイトル曲（ブラウザは最初のタップまで音を出せないので、タップしてから鳴る）

function randBetween(a, b) {
  return a + Math.random() * (b - a);
}

// ランダムイベント: 一定間隔で1つ起きる。ボスがいる間は始めない。敵の出現の速さも、ここで決める
const EVENT_KINDS = ['rush', 'treat', 'captain'];
function updateEvents(dt) {
  const E = CONFIG.events;
  if (game.endless) game.endlessT += dt;
  if (game.eventBanner) {
    game.eventBanner.t += dt;
    if (game.eventBanner.t > E.bannerSec) game.eventBanner = null;
  }
  if (game.event) {
    game.event.left -= dt;
    if (game.event.left <= 0) game.event = null;
  } else {
    game.eventTimer -= dt;
    if (game.eventTimer <= 0) {
      if (game.enemies.list.some((e) => e.kind === 'boss')) {
        game.eventTimer = 1;   // ボスがいる間は始めない（少し後で、もう一度）
      } else {
        startEvent(EVENT_KINDS[Math.floor(Math.random() * EVENT_KINDS.length)]);
      }
    }
  }
  const rush = game.event && game.event.kind === 'rush' ? E.rush.spawnMul : 1;
  game.spawnRate = stageCfg(game.stageId).spawnMul * rush * endlessSpawnMul();
}

function startEvent(kind) {
  const E = CONFIG.events;
  game.event = { kind, left: E.durationSec };
  game.eventBanner = { kind, t: 0 };
  game.eventTimer = randBetween(E.gapMinSec, E.gapMaxSec);
  Sound.play('event');
  if (kind === 'captain') {
    for (let i = 0; i < E.captain.count; i++) game.enemies.spawn('captain', game.player, stage, game.time);
  }
}

function update(dt) {
  if (game.screen === 'title') {
    const prev = game.titleT;
    game.titleT += dt;   // タイトル画面の演出の時間
    titleSoundsBetween(prev, game.titleT);
    return;
  }
  if (game.screen !== 'play') return;
  if (game.levelUp) return; // 3択の間は時間を止める
  // 倒れている間: 世界は止めて、やられアニメを進める。終わったら結果の画面へ
  if (game.dying !== null) {
    game.dying += dt;
    game.player.downT = game.dying;
    if (game.dying >= downTotalSec()) afterDown();   // 復活できるなら復活の画面へ。そうでなければ結果へ
    return;
  }
  if (game.player.invulT > 0) game.player.invulT = Math.max(0, game.player.invulT - dt);
  game.time += dt;
  updateEvents(dt);

  // 1. 移動（回転による減速・肉球ブーツを含む）
  const p = game.player;
  p.update(dt, input.move(), stage);

  // 2. ガトリング: 射程内で最も近い敵をねらって撃つ
  // ねらう敵: ツインは射程（gatling.range）内で一番近い。1本スティックの2方式は自動ねらいの射程（control.autoRange）内で一番近い
  const control = game.runControl;
  const target = game.enemies.nearest(p.x, p.y, control === 'twin' ? CONFIG.gatling.range : CONFIG.control.autoRange);
  const shotsBefore = p.gatling.shots;
  const manualAim = manualAimFrom(p);
  p.gatling.assistTo = manualAim === null ? null : aimAssistAngle(p, manualAim, game.enemies.list);
  // 撃つかどうか: 完全自動は、敵が射程にいる間は撃つ（熱くなった後の撃ち直しは、ガトリング側で決まる）。他は指で決める
  let trigger = input.fire();
  let resumeLeft = 0;
  if (control === 'full') {
    trigger = target !== null;
    resumeLeft = CONFIG.control.fullResumeLeft;
  }
  p.gatling.update(dt, target, p, game.bullets, trigger, manualAim, resumeLeft);
  p.fx.update(dt, p, p.gatling.shots - shotsBefore); // 銃口フラッシュ・硝煙
  if (p.gatling.shots !== game.lastShots) {
    game.lastShots = p.gatling.shots;
    Sound.play('shot');
  }
  if (p.gatling.overheatCount !== game.lastOverheats) {
    game.lastOverheats = p.gatling.overheatCount;
    Sound.play('overheat');
    Feedback.overheatStart();
  }

  // 3. 毛玉・サブ武器・敵
  for (const b of game.bullets) b.update(dt, stage, game.enemies);
  game.bullets = game.bullets.filter((b) => !b.dead);
  game.subs.update(dt, p, game.enemies, stage);
  const bossBefore = game.enemies.bossSpawned;
  game.enemies.update(dt, p, stage, game);
  if (!bossBefore && game.enemies.bossSpawned) {
    Sound.play('boss');
    Sound.play('warning');
    Feedback.warning();   // WARNING の帯・揺れ（操作は止めない）
  }

  // 4. おやつ（磁石で引き寄せ、取ると経験値）
  const magnet = upgradeEffects(p.gatling.n).magnet;
  for (const s of game.snacks) {
    const wasDead = s.dead;
    const n = s.update(dt, p, magnet);
    if (!wasDead && s.dead && s.heal) game.healPlayer(s.heal);   // ちゅーるを拾った
    if (n > 0) {
      const lv0 = game.level;
      game.addXp(n);
      // 拾った数字は、画面の上の経験値バーへ飛ぶ（レベルが上がったら大きく）
      const a = worldToScreen(s.x, s.y);
      const b = hudXpTarget(screenW);
      Feedback.xpFly(a.x, a.y, b.x, b.y, n, game.level > lv0);
    }
  }
  game.snacks = game.snacks.filter((s) => !s.dead);

  // BGM: ボスがいる間はボス曲、いなくなったら（撃破後）止めてクリア画面へ
  Bgm.setMode(game.bossDown && !game.endless ? null : (game.enemies.list.some((e) => e.kind === 'boss') ? 'boss' : 'main'));

  // 5. 体力の減りと、レベルアップ・終わりの判定
  // 無敵（復活の直後）: この間は体力が減らない
  if ((p.invulT || 0) > 0 && p.hp < game.lastHp) p.hp = game.lastHp;
  // 持ち越したちゅーる: 体力がこの割合以下になったら、1本だけ自動で回復する（やられる前に）
  if (game.churuCarried > 0 && p.hp > 0 && p.hp <= p.maxHp * CONFIG.ads.carryChuru.triggerFrac) {
    game.churuCarried = 0;
    game.healPlayer(p.maxHp * CONFIG.ads.carryChuru.healFrac);
  }
  if (p.hp < game.lastHp) { Sound.play('hurt'); Feedback.hurt(); p.hurt(); }
  game.lastHp = p.hp;
  if (p.hp <= 0) {
    // 体力0: すぐ終わらず、倒れるアニメを見せてから結果へ（次の更新から上の処理で進む）
    p.hp = 0;
    game.dying = 0;
    p.downT = 0;
    return;
  }
  // ボス撃破の後は、スロー（0.4秒）の間だけ待ってからクリア画面へ（破裂とスローが見えるように）
  if (game.bossDown) game.bossDownT += dt;
  // エンドレス中は、ボス撃破・制限時間では終わらない（体力0で終わる）
  if (!game.endless && game.bossDown && game.bossDownT >= CONFIG.feedback.large.slowSec) {
    endRun('clear');
    return;
  }
  if (!game.endless && game.time >= stageTimeLimit()) {
    // 目標スコアのあるステージ（雨の公園）: 時間切れの時に届いていなければゲームオーバー
    const target = stageTargetScore();
    if (target !== null && game.score() < target) {
      game.missedTarget = true;
      endRun('over');
    } else {
      endRun('clear');
    }
    return;
  }
  if (game.pendingLevels > 0) {
    game.pendingLevels -= 1;
    game.levelUp = { choices: buildChoices(game), appearAt: performance.now() };
    Sound.play('levelup');
    Feedback.levelUp(p.x, p.y - 40);
  }
}

// ワールドの点 → 画面の点（CSS px。カメラの位置と倍率から。揺れ・寄りは含めない）
function worldToScreen(x, y) {
  const cam = cameraOrigin();
  return { x: (x - cam.x) * viewScale, y: (y - cam.y) * viewScale };
}

// 手動ねらいの角度（右スティックを倒した向き）。倒していなければ null（自動ねらい）
function manualAimFrom(p) {
  return input.aimAngle();
}

// プレイの終わり（'over' = 体力0、'clear' = ボス撃破か10分生き残り）
function endRun(kind) {
  if (kind === 'clear') game.clearedOnce = true;
  game.screen = kind;
  game.buttons = [];
  // 新記録かどうかは、保存する前の記録と比べて決める
  game.newRecord = game.score() > game.hiscore;
  game.endFxSpawned = false;
  game.endAt = performance.now();
  Bgm.setMode('result');   // リザルト曲（クリア・ゲームオーバーの両方）
  if (game.newRecord) {
    game.hiscore = game.score();
    game.save.hi[game.stageId] = game.hiscore;
  }
  // おやつポイント: 拾った経験値のおやつの分を、まだ数えていない分だけ貯める（続けても二重に数えない）
  const total = Math.floor(game.totalXp);
  game.earned = Math.max(0, total - game.pointsCounted) * CONFIG.points.perXp;
  game.pointsCounted = total;
  game.save.points += game.earned;
  // エンドレスの最長生存時間（ステージごと）
  if (game.endlessRun) {
    const sec = Math.floor(game.endlessT);
    game.save.endless[game.stageId] = Math.max(game.save.endless[game.stageId] || 0, sec);
    // Game Center へ、スコアと生存時間を送る（アプリ版のみ。Web版・未サインインでは何もしない）
    GameCenter.submitEndless(game.score(), sec);
  }
  if (kind === 'clear') {
    // クリアで、このステージを「クリア済み」にして、次のステージを開く
    game.save.cleared[game.stageId] = true;
    const i = STAGE_IDS.indexOf(game.stageId);
    if (i + 1 < STAGE_IDS.length) game.save.unlocked[STAGE_IDS[i + 1]] = true;
  }
  writeSave();
  Sound.play(kind === 'clear' ? 'clear' : 'over');
}

// クリア後の「エンドレスで続ける」: 同じ場で、敵が少しずつ強くなりながら続ける
function startEndless() {
  // エンドレスで続けるのは、新しいランの分（おやつ2倍は、続けた分の中で、また選べる）
  game.doubled = false;
  game.adWatched = false;
  game.adPanel = null;
  game.roulette = null;
  game.endless = true;
  game.endlessRun = true;
  game.endlessT = 0;
  game.screen = 'play';
  game.buttons = [];
  game.endFxSpawned = false;
  Bgm.setMode('main');
  Sound.play('click');
}

function loadHiscore() {
  try {
    return Number(localStorage.getItem(CONFIG.storageKey)) || 0;
  } catch (e) {
    return 0;
  }
}

function saveHiscore(v) {
  try {
    localStorage.setItem(CONFIG.storageKey, String(v));
  } catch (e) {
    // 保存できない環境（プライベートモードなど）は、今回だけの記録にする
  }
}

function resize() {
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  // 画面の大きさは、キャンバス（安全領域の中）の大きさ。ノッチ側は描かない
  screenW = canvas.clientWidth;
  screenH = canvas.clientHeight;
  canvas.width = Math.floor(screenW * dpr);
  canvas.height = Math.floor(screenH * dpr);
  viewScale = Math.min(screenW / CONFIG.view.minW, screenH / CONFIG.view.minH);
}
window.addEventListener('resize', resize);
resize();

// カメラ: 猫を中心に映す。部屋の外は映さない（部屋より画面が広ければ部屋を中央に置く）
function cameraOrigin() {
  const p = game.player;
  const viewW = screenW / viewScale;
  const viewH = screenH / viewScale;
  const { w: rw, h: rh } = CONFIG.room;
  let cx = p.x - viewW / 2;
  let cy = p.y - viewH / 2;
  cx = viewW >= rw ? (rw - viewW) / 2 : Math.min(Math.max(cx, 0), rw - viewW);
  cy = viewH >= rh ? (rh - viewH) / 2 : Math.min(Math.max(cy, 0), rh - viewH);
  return { x: cx, y: cy };
}

function render() {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (game.screen === 'shop') {
    drawShop(ctx, game, screenW, screenH);
    return;
  }
  if (game.screen === 'settings') {
    drawSettings(ctx, game, screenW, screenH);
    return;
  }
  if (game.screen === 'guide') {
    drawGuide(ctx, game, screenW, screenH);
    return;
  }
  if (game.screen === 'title') {
    drawTitle(ctx, game, screenW, screenH);
    return;
  }

  // 画面全体を黒で塗る（部屋の外側）
  ctx.fillStyle = '#07060d';
  ctx.fillRect(0, 0, screenW, screenH);

  // ワールド座標を描く
  const cam = cameraOrigin();
  const k = dpr * viewScale;
  const sh = Feedback.shakeOffset();   // ボス登場の揺れ（ワールドだけ揺れる。HUDは揺れない）
  // 寄り（ズームの打撃）: 画面の真ん中を中心に、ワールドだけ一瞬大きくする（HUDは寄らない）
  const z = Feedback.zoomScale();
  const cdx = (screenW * dpr) / 2;
  const cdy = (screenH * dpr) / 2;
  ctx.setTransform(k * z, 0, 0, k * z,
    (-cam.x + sh.x) * k * z + (1 - z) * cdx,
    (-cam.y + sh.y) * k * z + (1 - z) * cdy);
  stage.draw(ctx);
  game.enemies.draw(ctx, game.player);
  for (const s of game.snacks) s.draw(ctx);
  for (const b of game.bullets) b.draw(ctx);
  game.subs.draw(ctx, game.player);
  // 終わりの画面では猫の絵を描かない（結果の文字の後ろに透けないように）
  if (game.screen === 'play' || game.screen === 'pause' || game.screen === 'revive') {
    game.player.draw(ctx);
    game.player.fx.draw(ctx, game.player);
  }
  drawAimGuide(ctx, game.player);
  drawStageLight(ctx, game);
  Feedback.drawWorld(ctx);

  // 画面座標の物（HUD・仮想スティック・3択・終わりの画面）
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  Feedback.drawScreen(ctx, screenW, screenH);
  if (game.screen === 'play') input.drawControls(ctx, screenW, screenH);
  drawHud(ctx, game, screenW, screenH);
  drawEventHud(ctx, game, screenW, screenH);
  Feedback.drawFlies(ctx);             // 経験値の数字（HUD の上を飛ぶ）
  if (game.levelUp) drawLevelUp(ctx, game, screenW, screenH);
  // ポーズボタン（プレイ中だけ。3択・やられの間は出さない）
  if (game.screen === 'play') {
    if (!game.levelUp && game.dying === null) {
      const pb = pauseButtonRect(screenW);
      game.buttons = [pb];
      drawButton(ctx, pb);
    } else {
      game.buttons = [];
    }
  }
  if (game.screen === 'pause') drawPause(ctx, game, screenW, screenH);
  if (game.screen === 'revive') drawRevive(ctx, game, screenW, screenH);
  if (game.screen === 'over' || game.screen === 'clear') drawEnd(ctx, game, screenW, screenH);
}

// 画面のボタン・3択をタップしたときの処理
// 外のページを開く。アプリ（Capacitor）ではアプリ内のブラウザで開き、Web版は今までどおり新しいタブ
function openExternal(url) {
  const Browser = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Browser;
  if (Browser) Browser.open({ url });
  else window.open(url, '_blank', 'noopener');
}

// メールを開く（アプリ版・Web版とも、mailto: へ移る。メールアプリが開く）
function mailtoUrl(addr) {
  return 'mailto:' + addr;
}
function openMail(addr) {
  window.location.href = mailtoUrl(addr);
}

function doAction(action) {
  // 押せないボタン（無効）は、押しても何も起きない（沈みも音もなし）
  const b = game.buttons.find((r) => r.action === action);
  if (b && b.disabled) return;
  // 押した反応（ボタンが沈む）。音は、動作のあと（音をOFFにしたときは鳴らない）
  if (b) b.pressedAt = performance.now();
  if (action === 'start') { game.start(); Bgm.setMode('main'); }
  else if (action === 'title') { game.screen = 'title'; game.titleT = 0; Bgm.setMode('title'); }
  else if (action === 'line') openExternal(CONFIG.line.url);
  else if (action === 'contactMail') openMail(CONFIG.credit.contact);
  else if (action === 'settings') openSettings('title');
  else if (action === 'guide') { game.screen = 'guide'; game.guide.scroll = 0; game.guide.drag = null; }
  else if (action === 'guideBack') { game.screen = 'title'; game.titleT = titleIntroEnd(); Bgm.setMode('title'); }
  else if (action.startsWith('guideCat:')) { game.guide.cat = action.slice(9); game.guide.scroll = 0; }
  else if (action === 'pause') pauseRun();
  else if (action === 'resume') resumeRun();
  else if (action === 'pauseSettings') openSettings('pause');
  else if (action === 'pauseTitle') game.pauseConfirm = true;
  else if (action === 'pauseTitleNo') game.pauseConfirm = false;
  else if (action === 'pauseTitleYes') { game.screen = 'title'; game.titleT = 0; game.pauseConfirm = false; game.buttons = []; Bgm.setMode('title'); }
  else if (action === 'settingsBack') settingsBack();
  else if (action.startsWith('settingsPage:')) { game.settingsPage = action.slice(13); game.trial = { L: null, R: null, F: null }; }
  else if (action.startsWith('ctrl:')) setControl(action.slice(5));
  else if (action.startsWith('size:')) setBtnSize(action.slice(5));
  else if (action.startsWith('vol:')) { const [, k, d] = action.split(':'); changeVolume(k, Number(d)); }
  else if (action === 'shop') game.screen = 'shop';
  else if (action === 'shopBack') { game.screen = 'title'; game.titleT = titleIntroEnd(); game.permConfirm = false; Bgm.setMode('title'); }
  else if (action === 'endless') startEndless();
  else if (action === 'gcBoards') GameCenter.openBoards();
  else if (action === 'adDouble') watchResultAd();
  else if (action === 'pickDouble') pickResultReward('double');
  else if (action === 'pickChuru') pickResultReward('churu');
  else if (action === 'pickRoulette') pickResultReward('roulette');
  else if (action === 'rouletteSpin') rouletteSpin();
  else if (action === 'rouletteGet') rouletteReceive();
  else if (action === 'reviveAd') watchRevive();
  else if (action === 'reviveSkip') { if (game.screen === 'revive') endRun('over'); }
  else if (action === 'dailyAd') watchDaily();
  else if (action.startsWith('buy:')) buyPerm(action.slice(4));
  else if (action === 'carry:churu') buyCarryChuru();
  // 初期化は、押した直後には実行しない（確認を挟む）
  else if (action === 'permReset') game.permConfirm = true;
  else if (action === 'permResetNo') game.permConfirm = false;
  else if (action === 'permResetYes') { resetPerm(); game.permConfirm = false; }
  else if (action === 'stage') {
    // ステージは、解放済みのものだけを順に選ぶ
    const open = CONFIG.stages.filter((s) => game.save.unlocked[s.id]);
    // 切り替え先が無い（開いているのが1つだけ）時は、何も変えない（見た目だけ押せる）
    if (open.length >= 2) {
      const i = open.findIndex((s) => s.id === game.stageId);
      selectStage(open[(i + 1) % open.length].id);
    }
    // 解放の案内を、吹き出しで少しだけ出す（次に開くステージが残っている時だけ。タイトル画面で描く）
    game.stageHintAt = performance.now();
  }
  Sound.play('click');
}

// 操作方法を変えて、保存する（次のプレイからも、この方法で始まる）
// プレイ中（ポーズ中・ポーズの設定を含む）でも、その場で今のランに反映する（再開したら新しい方式で動く）
function setControl(mode) {
  if (!CONFIG.control.modes.includes(mode)) return;
  game.save.control = mode;
  input.setMode(mode);             // 入力の方式（発射ボタンの表示・右スティックの有無）。押している指は離した扱い
  input.stickL = null;             // 左スティックも、pauseRun と同じく離した扱い
  game.runControl = mode;          // 射撃・ねらいの判定が読む方式（次のプレイでも、この方式で始まる）
  writeSave();
}

// 音量と、ボタンの大きさを、実際の出力へ反映する
function applySettings() {
  Sound.setSfxVolume(game.save.vol.sfx / 100);
  Bgm.vol = game.save.vol.bgm / 100;
  input.setSize(game.save.btnSize);
}

// 音量を 10% ずつ変える（0〜100%）。押した後の効果音で、大きさが分かる
function changeVolume(kind, dir) {
  game.save.vol[kind] = Math.min(100, Math.max(0, game.save.vol[kind] + dir * CONFIG.settings.volStep));
  applySettings();
  writeSave();
}

function setBtnSize(id) {
  if (!CONFIG.settings.sizeIds.includes(id)) return;
  game.save.btnSize = id;
  applySettings();
  writeSave();
}

// ポーズ: プレイ中だけ入れる。時間・敵・タイマーは update が止める（画面が play でないため）
function pauseRun() {
  if (game.screen !== 'play') return;
  game.screen = 'pause';
  game.pauseConfirm = false;
  game.buttons = [];
  // 押しっぱなしのスティック・ボタンは、いったん離す（離した指の通知が来ない場合に備える）
  input.stickL = null;
  input.stickR = null;
  input.fireBtn = null;
}

function resumeRun() {
  if (game.screen !== 'pause') return;
  game.screen = 'play';
  game.pauseConfirm = false;
  game.buttons = [];
}

// 設定を開く（from = 元の画面。もどる先になる）
function openSettings(from) {
  game.settingsFrom = from;
  game.settingsPage = 'top';
  game.trial = { L: null, R: null, F: null };
  game.screen = 'settings';
}

// もどる: 項目の画面なら設定のトップへ。トップなら、開いた元の画面へ
function settingsBack() {
  if (game.settingsPage && game.settingsPage !== 'top') {
    game.settingsPage = 'top';
    game.trial = { L: null, R: null, F: null };
    return;
  }
  if (game.settingsFrom === 'pause') { game.screen = 'pause'; game.buttons = []; return; }
  game.screen = 'title';
  game.titleT = titleIntroEnd();
  Bgm.setMode('title');
}

// 3択を選ぶ: 押した反応のあと（pressMs）に選ぶ。二重に押しても1回だけ
game.pressUpgrade = function (i) {
  if (!this.levelUp || this.levelUp.pressAt || !this.levelUp.choices[i]) return;
  this.levelUp.pressI = i;
  this.levelUp.pressAt = performance.now();
  Sound.play('click');
};

// タイトルの登場中のタップ・キー: 最初の短い間は無視、その後は登場をスキップする（ボタンは押さない）
// 返り値: true なら、ここで処理を終える
function titleIntroInput() {
  if (game.screen !== 'title') return false;
  if (game.titleT < CONFIG.title.tapLockSec) return true;
  if (game.titleT < titleIntroEnd()) {
    game.skipTitle();
    return true;
  }
  return false;
}

canvas.addEventListener('pointerdown', (e) => {
  Sound.ensure();
  const pt = canvasPoint(canvas, e);
  const x = pt.x;
  const y = pt.y;
  if (game.screen === 'play' && game.levelUp) {
    const i = levelUpHit(game, x, y);
    if (i >= 0) game.pressUpgrade(i);
    return;
  }
  if (titleIntroInput()) return;
  const b = game.buttons.find((r) => {
    const p = r.hitPad || 0;
    return x >= r.x - p && x <= r.x + r.w + p && y >= r.y - p && y <= r.y + r.h + p;
  });
  if (b) { doAction(b.action); return; }
  // 設定の試し場: 触ったスティック・発射ボタンを動かす
  if (game.screen === 'settings') settingsTrialDown(game, x, y, e.pointerId);
  // ガイドの一覧: ドラッグでスクロール
  if (game.screen === 'guide') guideDown(game, x, y, e.pointerId);
});


let last = performance.now();
function frame(now) {
  // 画面の大きさが変わったら（回転・安全領域の確定が遅れた時など）、描く大きさと触った位置の計算を、その場で合わせ直す
  if (canvas.clientWidth !== screenW || canvas.clientHeight !== screenH) resize();
  // タブ切り替え直後などの大きな時間差は0.1秒までに抑える
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  // ポーズ中のBGMは小さく（設定の画面では、そのままの大きさで確かめられる）
  Bgm.duck = game.screen === 'pause' ? CONFIG.pause.bgmDuck : 1;
  Bgm.update();   // 音量（音OFFなら0）
  if (!game.frozen) {
    // 大物撃破のスロー中は、ゲームの時間をゆっくり進める（演出の時間は実時間で進む）
    game.simulate(dt * CONFIG.timeScale * Feedback.slowScale());
    // ポーズ中は、演出の時間も止める
    if (game.screen !== 'pause') Feedback.update(dt);
  }
  // 3択の押した反応が終わったら、選ぶ（プレイ中だけ）
  if (game.screen === 'play' && game.levelUp && game.levelUp.pressAt && performance.now() - game.levelUp.pressAt >= CONFIG.ui.pressMs) {
    game.chooseUpgrade(game.levelUp.pressI);
  }
  render();
  Ads.drawNotice(ctx, screenW, screenH);   // 広告を用意できない時などの短い文（アプリ版で広告を押した時だけ）
  Ads.drawDiag(ctx, screenW, screenH);   // アプリ版の診断表示（CONFIG.ads.diag.show が true の時だけ。Web版では何も出ない）
  requestAnimationFrame(frame);
}
// 画面が裏に回った（アプリを閉じた・別のタブへ行った）時は、自動でポーズに入る
document.addEventListener('visibilitychange', () => { if (document.hidden) pauseRun(); else Sound.wake(); });
// 電話・通知・広告などから戻った時に、音を起こす（指を離した時にも試す。iPhone は、触った後でないと鳴らせないことがある）
for (const ev of ['focus', 'pageshow', 'pointerup']) window.addEventListener(ev, () => Sound.wake());
requestAnimationFrame(frame);
