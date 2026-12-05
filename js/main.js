// ゲームの起点: 画面サイズ・カメラ・ゲームループ
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

let screenW = 0;   // CSSピクセル
let screenH = 0;
let dpr = 1;
let viewScale = 1; // ワールド単位 → CSSピクセルの倍率

const stage = new Stage();
const input = new Input(canvas);
const player = new Player(CONFIG.room.w / 2, CONFIG.room.h * 0.75);
const enemies = new EnemyManager();
const bullets = [];

// ゲーム全体の状態（デバッグ・テストからも参照する）
const game = {
  time: 0,        // 経過時間（秒・timeScale込み）
  over: false,    // 体力が0になったら true
  player,
  stage,
  input,
  enemies,
  bullets,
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
};
window.game = game;

function update(dt) {
  if (game.over) return;
  game.time += dt;

  // 1. 移動（回転による減速を含む）
  player.update(dt, input.move(), stage);

  // 2. ガトリング: 射程内で最も近い敵をねらって撃つ
  const target = enemies.nearest(player.x, player.y, CONFIG.gatling.range);
  player.gatling.update(dt, target, player, bullets);

  // 3. 毛玉・敵
  for (const b of bullets) b.update(dt, stage, enemies);
  for (let i = bullets.length - 1; i >= 0; i--) {
    if (bullets[i].dead) bullets.splice(i, 1);
  }
  enemies.update(dt, player, stage);

  if (player.hp <= 0) {
    player.hp = 0;
    game.over = true;
  }
}

function resize() {
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  screenW = window.innerWidth;
  screenH = window.innerHeight;
  canvas.width = Math.floor(screenW * dpr);
  canvas.height = Math.floor(screenH * dpr);
  viewScale = Math.min(screenW / CONFIG.view.minW, screenH / CONFIG.view.minH);
}
window.addEventListener('resize', resize);
resize();

// カメラ: 猫を中心に映す。部屋の外は映さない（部屋より画面が広ければ部屋を中央に置く）
function cameraOrigin() {
  const viewW = screenW / viewScale;
  const viewH = screenH / viewScale;
  const { w: rw, h: rh } = CONFIG.room;
  let cx = player.x - viewW / 2;
  let cy = player.y - viewH / 2;
  cx = viewW >= rw ? (rw - viewW) / 2 : Math.min(Math.max(cx, 0), rw - viewW);
  cy = viewH >= rh ? (rh - viewH) / 2 : Math.min(Math.max(cy, 0), rh - viewH);
  return { x: cx, y: cy };
}

function render() {
  // 画面全体を黒で塗る（部屋の外側）
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#07060d';
  ctx.fillRect(0, 0, screenW, screenH);

  // ワールド座標を描く
  const cam = cameraOrigin();
  const k = dpr * viewScale;
  ctx.setTransform(k, 0, 0, k, -cam.x * k, -cam.y * k);
  stage.draw(ctx);
  enemies.draw(ctx, player);
  for (const b of bullets) b.draw(ctx);
  player.draw(ctx);

  // 画面座標の物（HUD・仮想スティック）
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  input.drawStick(ctx);
  drawHud(ctx, game, screenW);
  if (game.over) drawGameOver(ctx, screenW, screenH);
}

// 仮のゲームオーバー表示（本実装はM5）
function drawGameOver(ctx, w, h) {
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.6)';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 32px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('やられた…（仮）', w / 2, h / 2 - 20);
  ctx.font = '16px sans-serif';
  ctx.fillText('タップ か R キーで再開', w / 2, h / 2 + 20);
  ctx.restore();
}

// ゲームオーバーからの再開（仮）
window.addEventListener('keydown', (e) => { if (game.over && e.code === 'KeyR') location.reload(); });
canvas.addEventListener('pointerdown', () => { if (game.over) location.reload(); });

let last = performance.now();
function frame(now) {
  // タブ切り替え直後などの大きな時間差は0.1秒までに抑える
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  // frozen: テスト用。true の間は時間を進めず、描画だけ行う
  if (!game.frozen) game.simulate(dt * CONFIG.timeScale);
  render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
