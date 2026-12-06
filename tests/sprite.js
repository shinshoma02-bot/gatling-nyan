// 猫の絵の確認: node tests/sprite.js
// 画像が読めているか・状態で絵が切り替わるか・狙いの左右で反転するか・毛玉が銃口から出るか・スクリーンショット
const path = require('path');
const { chromium } = require('playwright');

const url = 'file://' + path.join(__dirname, '..', 'index.html');
const outDir = path.join(__dirname, '..', 'docs', 'screenshots');
let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`);
  if (!ok) failures++;
}

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 });
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await page.goto(url);
  await page.waitForTimeout(300);
  await page.evaluate(() => { game.frozen = true; game.start(); game.enemies.timer = 1e9; game.input.fire = () => true; });

  // ---- 画像が読めている（3枚とも 480×480） ----
  const imgs = await page.evaluate(() => Object.fromEntries(Object.entries(PLAYER_IMAGES).map(([k, im]) => [k, [im.complete, im.naturalWidth, im.naturalHeight]])));
  for (const k of ['base', 'firing', 'overheat']) {
    const [done, w, h] = imgs[k];
    check(`画像 player-${k}.png が読める（480×480）`, done && w === 480 && h === 480, `${done} ${w}x${h}`);
  }

  // ---- 状態で絵が切り替わる ----
  const st = await page.evaluate(() => {
    game.enemies.list = [];
    game.simulate(0.1);
    const idle = game.player.state();
    const r = new Rat(game.player.x + 200, game.player.y);
    r.speed = 0;
    game.enemies.list.push(r);
    game.simulate(0.1);
    const firing = game.player.state();
    game.player.gatling.overheated = true;
    game.player.gatling.overheatLeft = 2;
    const oh = game.player.state();
    game.player.gatling.overheated = false;
    return { idle, firing, oh };
  });
  check('止まっている時は base（立ち絵）', st.idle === 'base', st.idle);
  check('射撃中は firing', st.firing === 'firing', st.firing);
  check('オーバーヒート中は overheat', st.oh === 'overheat', st.oh);

  const walkImgs = await page.evaluate(() => WALK_IMAGES.map((im) => [im.complete, im.naturalWidth, im.naturalHeight]));
  check('歩行コマ walk-1〜8 が読める（480×480）', walkImgs.length === 8 && walkImgs.every(([d, w, h]) => d && w === 480 && h === 480));

  // ---- 歩行: 移動中はコマが進み（毎秒約11コマ）、止まると立ち絵に戻る。射撃中は射撃の絵 ----
  const anim = await page.evaluate(() => {
    game.enemies.list = [];
    game.input.fire = () => false;             // 撃たずに歩く
    const p = game.player;
    p.x = 600; p.y = 900; p.gatling.overheated = false;
    game.input.keys.add('right');
    const idxOf = () => WALK_IMAGES.indexOf(p.spriteInfo().img);
    let changes = 0; let prev = idxOf(); const seen = new Set();
    let movingState = '';
    for (let i = 0; i < 60; i++) {             // 1秒間
      game.simulate(1 / 60);
      const idx = idxOf();
      if (idx !== prev && idx >= 0) { changes++; prev = idx; seen.add(idx); }
      movingState = p.state();
    }
    game.input.keys.delete('right');
    game.simulate(0.3);
    const stopped = p.state();
    // 撃ちながら歩く → 射撃の絵（歩行コマは使わない）
    game.input.fire = () => true;
    const r = new Rat(p.x + 250, p.y); r.speed = 0; r.hp = 1e9; game.enemies.list = [r];
    game.input.keys.add('right');
    game.simulate(0.3);
    const firingWhileWalking = p.state();
    game.input.keys.delete('right');
    game.input.fire = () => false;
    game.enemies.list = [];
    return { changes, distinct: seen.size, movingState, stopped, firingWhileWalking };
  });
  check('移動中は歩行コマが進む（毎秒約11コマ）', anim.changes >= 9 && anim.changes <= 13, `changes/s=${anim.changes}`);
  check('歩行は8コマすべてを使う', anim.distinct === 8, `distinct=${anim.distinct}`);
  check('移動中の状態は walk', anim.movingState === 'walk', anim.movingState);
  check('止まると立ち絵（base）に戻る', anim.stopped === 'base', anim.stopped);
  check('撃ちながら歩くと射撃の絵（firing）', anim.firingWhileWalking === 'firing', anim.firingWhileWalking);

  // ---- 狙いの左右で反転（右を狙う → 右向き、左を狙う → 左向き） ----
  const flip = await page.evaluate(() => {
    game.enemies.list = [];
    const p = game.player;
    p.x = 600; p.y = 900;
    const right = new Rat(p.x + 250, p.y); right.speed = 0;
    game.enemies.list.push(right);
    game.simulate(0.05);
    const faceR = p.faceRight;
    const mR = p.muzzlePos();
    game.enemies.list = [];
    const left = new Rat(p.x - 250, p.y); left.speed = 0;
    game.enemies.list.push(left);
    game.simulate(0.05);
    const faceL = p.faceRight;
    const mL = p.muzzlePos();
    game.enemies.list = [];
    return { faceR, faceL, mR, mL, px: p.x };
  });
  check('右を狙うと右向き', flip.faceR === true);
  check('左を狙うと左向き', flip.faceL === false);
  check('銃口は狙いの側にある（右: 猫より右、左: 猫より左）', flip.mR.x > flip.px && flip.mL.x < flip.px, `R=${flip.mR.x.toFixed(1)} L=${flip.mL.x.toFixed(1)} px=${flip.px}`);

  // ---- 向きは回転しない（移動で向きが変わっても、角度は0のまま） ----
  // 絵は drawImage だけで描く。回転の命令が無いことは、ソースの確認で行う（下のテスト）
  const src = await page.evaluate(() => Player.prototype.draw.toString());
  check('絵の描画に回転（rotate）を使っていない', !/rotate\(/.test(src));

  // ---- 毛玉は銃口から出る ----
  const bullet = await page.evaluate(() => {
    game.enemies.list = [];
    game.bullets = [];
    const p = game.player;
    p.x = 600; p.y = 900;
    const r = new Rat(p.x + 300, p.y); r.speed = 0;
    game.enemies.list.push(r);
    game.input.fire = () => true;             // 射撃ボタンを押したまま
    game.player.gatling.update = Gatling.prototype.update; // 通常
    game.simulate(0.6);   // 撃ち始めから最初の1発まで約0.5秒
    const b = game.bullets[0];
    const m = p.muzzlePos();
    return { b: b ? { x: b.x, y: b.y } : null, m };
  });
  // 毛玉は発射後に進むので、「銃口の高さから、敵の方（右）へ飛んでいる」を確かめる
  check('毛玉が銃口の位置から出て、敵の方へ飛ぶ', !!bullet.b && bullet.b.x > bullet.m.x && bullet.b.x - bullet.m.x < 260 && Math.abs(bullet.b.y - bullet.m.y) < 5, JSON.stringify(bullet));

  // ---- スクリーンショット（待機・射撃（右）・射撃（左）・オーバーヒート） ----
  const shot = async (name, setup) => {
    await page.evaluate(setup);
    await page.waitForTimeout(80);
    await page.screenshot({ path: path.join(outDir, name) });
  };
  await shot('m6-normal.png', () => { game.enemies.list = []; game.player.gatling.overheated = false; game.player.gatling.spin = 0; game.player.x = 600; game.player.y = 900; game.player.faceRight = false; game.simulate(0.02); });
  await shot('m6-firing-right.png', () => {
    game.enemies.list = [];
    const r = new Rat(game.player.x + 230, game.player.y); r.speed = 0; game.enemies.list.push(r);
    game.player.gatling.spin = 1; game.simulate(0.05);
  });
  await shot('m6-firing-left.png', () => {
    game.enemies.list = [];
    const r = new Rat(game.player.x - 230, game.player.y); r.speed = 0; game.enemies.list.push(r);
    game.simulate(0.05);
  });
  await shot('m6-overheat.png', () => {
    game.enemies.list = [];
    game.player.gatling.overheated = true; game.player.gatling.overheatLeft = 2; game.simulate(0.02);
  });

  // ---- 歩行中のスクリーンショット（立ち絵と足元をそろえて見る） ----
  await page.evaluate(() => { game.enemies.list = []; game.input.fire = () => false; game.player.gatling.overheated = false; game.player.gatling.spin = 0; game.player.x = 600; game.player.y = 900; game.input.keys.add('right'); game.simulate(0.3); });
  await page.waitForTimeout(80);
  await page.screenshot({ path: path.join(outDir, 'm7-walk.png') });
  await page.evaluate(() => { game.input.keys.delete('right'); game.simulate(0.3); });
  await page.waitForTimeout(80);
  await page.screenshot({ path: path.join(outDir, 'm7-base.png') });

  // ---- タイトル画面（通常の絵） ----
  await page.evaluate(() => { game.screen = 'title'; game.simulate(0.01); });
  await page.waitForTimeout(80);
  await page.screenshot({ path: path.join(outDir, 'm6-title.png') });

  check('起動・描画でエラーなし', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILED`);
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
