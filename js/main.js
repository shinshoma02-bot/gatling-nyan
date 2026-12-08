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
  hiscore: loadHiscore(),
  titleCat: new Player(0, 0),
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
    if (this.snacks.length >= CONFIG.snack.max) return;
    this.snacks.push(new Snack(e.x, e.y, CONFIG.enemies[e.kind].xp));
    Sound.play('kill');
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
    let s = this.enemies.kills * S.kill + Math.floor(this.totalXp) * S.xp;
    if (this.bossDown) s += S.boss;
    if (this.screen === 'clear') s += S.clear;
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

// 1回分のプレイの状態を作り直す
function newRun() {
  game.up = { n: {} };
  game.player = new Player(CONFIG.room.w / 2, CONFIG.room.h * 0.75);
  game.player.gatling = new Gatling(game.up.n);
  game.enemies = new EnemyManager();
  game.bullets = [];
  game.snacks = [];
  game.subs = new SubWeapons();
  game.time = 0;
  game.dying = null;      // やられアニメの経過時間（null = 倒れていない）
  game.level = 1;
  game.xp = 0;
  game.totalXp = 0;
  game.pendingLevels = 0;
  game.levelUp = null;
  game.bossDown = false;
  game.bossDownT = 0;   // ボスを倒してからの時間（クリア画面までの待ち）
  game.lastShots = 0;
  game.lastOverheats = 0;
  game.lastHp = game.player.hp;
  game.buttons = [];
  game.ended = false;
  Feedback.reset();
}
newRun();
game.screen = 'title';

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
    if (game.dying >= downTotalSec()) endRun('over');
    return;
  }
  game.time += dt;

  // 1. 移動（回転による減速・肉球ブーツを含む）
  const p = game.player;
  p.update(dt, input.move(), stage);

  // 2. ガトリング: 射程内で最も近い敵をねらって撃つ
  const target = game.enemies.nearest(p.x, p.y, CONFIG.gatling.range);
  const shotsBefore = p.gatling.shots;
  const manualAim = manualAimFrom(p);
  p.gatling.assistTo = manualAim === null ? null : aimAssistAngle(p, manualAim, game.enemies.list);
  p.gatling.update(dt, target, p, game.bullets, input.fire(), manualAim);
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
    const n = s.update(dt, p, magnet);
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
  Bgm.setMode(game.bossDown ? null : (game.enemies.list.some((e) => e.kind === 'boss') ? 'boss' : 'main'));

  // 5. 体力の減りと、レベルアップ・終わりの判定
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
  if ((game.bossDown && game.bossDownT >= CONFIG.feedback.large.slowSec) || game.time >= CONFIG.timeLimit) {
    endRun('clear');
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

// 手動ねらいの角度（猫の位置から、指・マウスの位置へ）。ねらっていなければ null
function manualAimFrom(p) {
  // スマホ: 右スティックを倒した向き（猫から見た方向）をそのまま狙う
  const ang = input.touchAngle();
  if (ang !== null) return ang;
  // PC: マウスの位置から、猫から見た方向を求める
  const a = input.aim();
  if (!a) return null;
  // 画面の位置 → 世界の位置（カメラの左上と、画面の倍率から求める）
  const cam = cameraOrigin();
  const wx = cam.x + a.x / viewScale;
  const wy = cam.y + a.y / viewScale;
  return Math.atan2(wy - p.y, wx - p.x);
}

// プレイの終わり（'over' = 体力0、'clear' = ボス撃破か10分生き残り）
function endRun(kind) {
  game.screen = kind;
  game.buttons = [];
  // 新記録かどうかは、保存する前の記録と比べて決める
  game.newRecord = game.score() > game.hiscore;
  game.endFxSpawned = false;
  game.endAt = performance.now();
  Bgm.setMode(null);
  if (game.newRecord) {
    game.hiscore = game.score();
    saveHiscore(game.hiscore);
  }
  Sound.play(kind === 'clear' ? 'clear' : 'over');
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
  if (game.screen === 'play') {
    game.player.draw(ctx);
    game.player.fx.draw(ctx, game.player);
  }
  drawAimGuide(ctx, game.player);
  Feedback.drawWorld(ctx);

  // 画面座標の物（HUD・仮想スティック・3択・終わりの画面）
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  Feedback.drawScreen(ctx, screenW, screenH);
  input.drawControls(ctx, screenW, screenH);
  drawHud(ctx, game, screenW, screenH);
  Feedback.drawFlies(ctx);             // 経験値の数字（HUD の上を飛ぶ）
  if (game.levelUp) drawLevelUp(ctx, game, screenW, screenH);
  if (game.screen === 'over' || game.screen === 'clear') drawEnd(ctx, game, screenW, screenH);
}

// 画面のボタン・3択をタップしたときの処理
// 外のページを開く。アプリ（Capacitor）ではアプリ内のブラウザで開き、Web版は今までどおり新しいタブ
function openExternal(url) {
  const Browser = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Browser;
  if (Browser) Browser.open({ url });
  else window.open(url, '_blank', 'noopener');
}

function doAction(action) {
  // 押せないボタン（無効）は、押しても何も起きない（沈みも音もなし）
  const b = game.buttons.find((r) => r.action === action);
  if (b && b.disabled) return;
  // 押した反応（ボタンが沈む）。音は、動作のあと（音をOFFにしたときは鳴らない）
  if (b) b.pressedAt = performance.now();
  if (action === 'start') { game.start(); Bgm.setMode('main'); }
  else if (action === 'title') { game.screen = 'title'; game.titleT = 0; }
  else if (action === 'line') openExternal(CONFIG.line.url);
  else if (action === 'sound') Sound.enabled = !Sound.enabled;
  Sound.play('click');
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
  if (game.levelUp) {
    const i = levelUpHit(game, x, y);
    if (i >= 0) game.pressUpgrade(i);
    return;
  }
  if (titleIntroInput()) return;
  if (game.screen !== 'play') {
    const b = game.buttons.find((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h);
    if (b) doAction(b.action);
  }
});

// キーボード: 3択は 1〜3、タイトル・終わりは Enter / R
window.addEventListener('keydown', (e) => {
  Sound.ensure();
  if (game.levelUp) {
    const n = { Digit1: 0, Digit2: 1, Digit3: 2 }[e.code];
    if (n !== undefined) game.pressUpgrade(n);
    return;
  }
  if (game.screen === 'title' && (e.code === 'Enter' || e.code === 'Space')) {
    // 登場中のキーはスキップ（最初の短い間は無視）。終わった後に、はじめるを押す
    if (!titleIntroInput()) doAction('start');
  }
  if ((game.screen === 'over' || game.screen === 'clear') && e.code === 'KeyR') doAction('start');
});

let last = performance.now();
function frame(now) {
  // タブ切り替え直後などの大きな時間差は0.1秒までに抑える
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  Bgm.update();   // 音量（音OFFなら0）
  if (!game.frozen) {
    // 大物撃破のスロー中は、ゲームの時間をゆっくり進める（演出の時間は実時間で進む）
    game.simulate(dt * CONFIG.timeScale * Feedback.slowScale());
    Feedback.update(dt);
  }
  // 3択の押した反応が終わったら、選ぶ
  if (game.levelUp && game.levelUp.pressAt && performance.now() - game.levelUp.pressAt >= CONFIG.ui.pressMs) {
    game.chooseUpgrade(game.levelUp.pressI);
  }
  render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
