// 移動速度の3状態: 通常・発射中・クーリング中。発射中とクーリング中は、通常より遅いこと（肉球ブーツと重ねがけ）
// 実行: node tests/move-slow.js
const path = require('path');
const { chromium } = require('playwright');
const url = 'file://' + path.join(__dirname, '..', 'index.html');
let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`);
  if (!ok) failures++;
}
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 844, height: 390 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(url);
  await page.waitForTimeout(300);
  const r = await page.evaluate(() => {
    game.start();
    game.enemies.timer = 1e9;
    const p = game.player;
    p.gatling.n = 0;   // 肉球ブーツ（bootsMul）の強化は、ここでは影響しない状態
    // 3状態を作る（gatling の状態を直接置く）
    const set = (st) => {
      const g = p.gatling;
      g.overheated = st === 'cool';
      g.firing = st === 'fire';
      g.spin = st === 'fire' ? 1 : 0;
    };
    // 実際に歩いた距離（px）を、一定時間で測る。壁に当たらないように中央から、横向きに歩く
    const walk = (st) => {
      set(st);
      p.x = CONFIG.room.w / 2; p.y = CONFIG.room.h * 0.5;
      const x0 = p.x;
      for (let i = 0; i < 20; i++) p.update(1 / 60, { x: 1, y: 0 }, game.stage);   // 0.33秒
      return Math.abs(p.x - x0);
    };
    const out = {};
    for (const st of ['normal', 'fire', 'cool']) { out[st] = { factor: (set(st), p.speedFactor()), speed: (set(st), p.speed()), dist: walk(st) }; }
    // 撃ち止め: 回転が戻るほど、倍率も通常へ戻る（途中は中間、0になったら1）
    set('normal'); p.gatling.spin = 0.5; p.gatling.firing = false;
    out.releasing = p.speedFactor();
    p.gatling.spin = 0;
    out.released = p.speedFactor();
    return out;
  });
  const base = r.normal.speed;
  check('通常時の速さが取れる', base > 0, `speed=${base.toFixed(1)}`);
  check('発射中は通常より遅い（倍率 ' + r.fire.factor.toFixed(2) + '）', r.fire.speed < base * 0.9, `${r.fire.speed.toFixed(1)} < ${(base * 0.9).toFixed(1)}`);
  check('クーリング中は通常より遅い（倍率 ' + r.cool.factor.toFixed(2) + '）', r.cool.speed < base * 0.9, `${r.cool.speed.toFixed(1)} < ${(base * 0.9).toFixed(1)}`);
  check('クーリング中は発射中より遅い', r.cool.speed < r.fire.speed, `cool=${r.cool.speed.toFixed(1)} fire=${r.fire.speed.toFixed(1)}`);
  check('実際に歩いた距離も、発射中・クーリング中は短い', r.fire.dist < r.normal.dist * 0.9 && r.cool.dist < r.normal.dist * 0.9, `normal=${r.normal.dist.toFixed(1)} fire=${r.fire.dist.toFixed(1)} cool=${r.cool.dist.toFixed(1)}`);
  check('撃ち止めで回転が戻るにつれ、倍率が通常へ戻る', r.releasing > r.fire.factor && r.releasing < 1 && r.released === 1, `半分=${r.releasing.toFixed(2)} 戻った=${r.released.toFixed(2)}`);
  check('エラーなし', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILED`);
  process.exit(failures === 0 ? 0 : 1);
})();
