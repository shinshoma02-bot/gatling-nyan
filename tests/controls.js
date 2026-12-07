// 操作の確認: node tests/controls.js
// 移動と射撃を分けた入力（PC: キー・マウス長押し・スペース長押し / スマホ: 左半分で移動・右半分の長押しで射撃）を確かめる
const path = require('path');
const { chromium } = require('playwright');

const url = 'file://' + path.join(__dirname, '..', 'index.html');
const outDir = path.join(__dirname, '..', 'docs', 'screenshots');
let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`);
  if (!ok) failures++;
}

// 画面の中に敵を1体置き、猫を止めておく（射撃の確認用）
const SETUP = () => {
  game.frozen = true; game.start(); game.enemies.timer = 1e9;
  game.enemies.list = [];
  const p = game.player; p.x = 700; p.y = 900;   // 家具（ランプ・テーブル）から離れた所
  const r = new Rat(p.x + 250, p.y); r.speed = 0;
  game.enemies.list.push(r);
  game.player.gatling.spin = 0;
};

(async () => {
  const browser = await chromium.launch();
  const errors = [];

  // ================= PC =================
  const pc = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 });
  pc.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  pc.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await pc.goto(url);
  await pc.waitForTimeout(200);
  await pc.evaluate(SETUP);

  // 何も押さなければ撃たない（敵がいても）。ねらいは合っている
  await pc.evaluate(() => game.simulate(1));
  let s = await pc.evaluate(() => ({ shots: game.player.gatling.shots, hasTarget: game.player.gatling.hasTarget, aim: game.player.gatling.aim }));
  check('射撃ボタンを押さなければ撃たない', s.shots === 0, `shots=${s.shots}`);
  check('押していなくても、敵があれば狙いは合う', s.hasTarget && Math.abs(s.aim) < 0.01, `aim=${s.aim.toFixed(3)}`);

  // スペースキーを長押しの間だけ撃つ
  await pc.keyboard.down('Space');
  await pc.evaluate(() => game.simulate(1));
  const shotsHold = await pc.evaluate(() => game.player.gatling.shots);
  await pc.keyboard.up('Space');
  check('スペース長押しの間は撃つ', shotsHold > 0, `shots=${shotsHold}`);
  const spinAfter = await pc.evaluate(() => { game.simulate(0.5); return game.player.gatling.spin; });
  check('スペースを離すと撃ち止まる（回転は下がる）', spinAfter < 0.6 && (await pc.evaluate(() => game.player.gatling.firing)) === false, `spin=${spinAfter.toFixed(2)}`);
  const shotsBefore = await pc.evaluate(() => game.player.gatling.shots);
  await pc.evaluate(() => game.simulate(1));
  const shotsAfter = await pc.evaluate(() => game.player.gatling.shots);
  check('離している間は1発も増えない', shotsAfter === shotsBefore, `${shotsBefore}→${shotsAfter}`);

  // マウス左長押しで撃つ（キャンバスの上で押して、離す）
  await pc.evaluate(() => game.simulate(0.01));
  await pc.mouse.move(640, 360);
  await pc.mouse.down();
  await pc.evaluate(() => game.simulate(0.5));
  const mouseShots = await pc.evaluate(() => game.player.gatling.shots);
  await pc.mouse.up();
  check('マウス長押しの間は撃つ', mouseShots > 0, `shots=${mouseShots}`);

  // ---- 手動ねらい（PC）: マウスの位置の方向を狙う。マウスを画面の外へ出すと自動ねらいに戻る ----
  await pc.mouse.up();
  await pc.evaluate(() => {
    // マウスを画面の外へ出した状態にして、そこから始める
    game.input.mouseAim = null;
    game.enemies.list = [];
    const p = game.player; p.x = 700; p.y = 900;   // 家具（ランプ・テーブル）から離れた所 p.gatling.spin = 0; p.gatling.overheated = false;
    const l = new Rat(p.x - 250, p.y); l.speed = 0; l.hp = 1e9; game.enemies.list.push(l);   // 自動ねらいは左の敵
    game.simulate(0.02);
  });
  const catScreen = await pc.evaluate(() => { const cam = cameraOrigin(); const p = game.player; return { sx: (p.x - cam.x) * viewScale, sy: (p.y - cam.y) * viewScale }; });
  const aimNow = () => pc.evaluate(() => ({ aim: game.player.gatling.aim, manual: game.player.gatling.manual, face: game.player.faceRight }));
  let a = await aimNow();
  check('マウスを使っていないときは自動ねらい（左の敵）', !a.manual && Math.abs(Math.abs(a.aim) - Math.PI) < 0.02, `aim=${a.aim.toFixed(3)}`);

  // マウスを右上へ動かす → 右上を狙い、右向きになる（敵は左なので、自動なら左向き）
  await pc.mouse.move(catScreen.sx + 100, catScreen.sy - 100);
  await pc.evaluate(() => game.simulate(0.05));
  a = await aimNow();
  check('マウスを右上に動かすと、その方向を狙う（手動）', a.manual && Math.abs(a.aim - (-Math.PI / 4)) < 0.02 && a.face === true, `aim=${a.aim.toFixed(3)} face=${a.face}`);

  // 押している間、その方向へ弾が飛ぶ（弾の向きを確かめる）
  await pc.evaluate(() => { game.bullets = []; });   // 前の射撃の弾は数えない
  await pc.mouse.down();
  await pc.evaluate(() => game.simulate(0.5));
  await pc.mouse.up();
  const dirs = await pc.evaluate(() => game.bullets.map((b) => Math.atan2(b.vy, b.vx)));
  check('手動ねらいで狙った方向へ弾が飛ぶ', dirs.length > 0 && dirs.every((d) => Math.abs(d - (-Math.PI / 4)) < 0.02), `bullets=${dirs.length} dir=${dirs[0] ? dirs[0].toFixed(3) : '-'}`);

  // スペースで撃つときも、狙いはマウスの位置（左上へ動かして確かめる）
  await pc.mouse.move(catScreen.sx - 100, catScreen.sy - 100);
  await pc.keyboard.down('Space');
  await pc.evaluate(() => game.simulate(0.3));
  await pc.keyboard.up('Space');
  a = await aimNow();
  check('スペースで撃つときも、狙いはマウスの位置', a.manual && Math.abs(a.aim - (-3 * Math.PI / 4)) < 0.02 && a.face === false, `aim=${a.aim.toFixed(3)} face=${a.face}`);

  await pc.waitForTimeout(80);
  await pc.screenshot({ path: path.join(outDir, 'manual-aim-pc.png') });   // 手動ねらい（左上）の場面

  // マウスを画面の外へ出すと、手動ねらいをやめて自動ねらい（左の敵）に戻る
  await pc.evaluate(() => { const c = document.getElementById('game'); c.dispatchEvent(new PointerEvent('pointerleave', { pointerId: 1, pointerType: 'mouse', bubbles: false })); game.simulate(0.05); });
  a = await aimNow();
  check('マウスを外すと自動ねらいに戻る（左の敵）', !a.manual && Math.abs(Math.abs(a.aim) - Math.PI) < 0.02 && a.face === false, `aim=${a.aim.toFixed(3)} manual=${a.manual}`);

  // 移動キーは射撃と無関係（移動しながら、撃たずに動ける）
  await pc.evaluate(() => { game.player.gatling.spin = 0; game.player.x = 600; game.player.y = 900; game.enemies.list.forEach((e) => { e.x = 1000; e.y = 300; }); });
  await pc.evaluate(() => game.enemies.list.forEach((e) => { e.x = 1000; e.y = 300; }));
  const before = await pc.evaluate(() => ({ x: game.player.x, shots: game.player.gatling.shots }));
  await pc.keyboard.down('KeyD');
  await pc.evaluate(() => game.simulate(0.5));
  await pc.keyboard.up('KeyD');
  const mv = await pc.evaluate(() => game.player.x - 0);
  check('移動キーで動ける（射撃ボタンは押していない）', mv - before.x > 70, `dx=${(mv - before.x).toFixed(1)}`);

  // 狙いの向き: 右の敵を狙うと右向き（押していなくても合わせる）
  await pc.evaluate(() => { game.enemies.list.forEach((e) => { e.x = game.player.x + 250; e.y = game.player.y; }); game.simulate(0.02); });
  const face = await pc.evaluate(() => game.player.faceRight);
  check('押していなくても、右の敵を狙えば右向き', face === true);

  // 射撃の絵: 撃っている間は威嚇版（threat）。前の射撃で敵が倒れているので、敵を出し直す
  await pc.evaluate(() => { const r = new Rat(game.player.x + 250, game.player.y); r.speed = 0; r.hp = 1e9; game.enemies.list = [r]; game.simulate(0.02); });
  await pc.keyboard.down('Space');
  let fxSeen = false;
  for (let i = 0; i < 30; i++) {
    const seen = await pc.evaluate(() => { game.simulate(1 / 60); return game.player.fx.flashT > 0 || game.player.fx.puffs.length > 0; });
    if (seen) fxSeen = true;
  }
  const st1 = await pc.evaluate(() => game.player.state());
  await pc.keyboard.up('Space');
  await pc.evaluate(() => game.simulate(0.05));
  const st2 = await pc.evaluate(() => game.player.state());
  check('射撃中は威嚇版（threat）、離すと base、フラッシュか硝煙が出る', st1 === 'threat' && st2 === 'base' && fxSeen, `${st1}/${st2} fx=${fxSeen}`);

  // タイトル画面の説明文（スクリーンショット用）
  await pc.evaluate(() => { game.screen = 'title'; game.simulate(0.01); });
  await pc.waitForTimeout(80);
  await pc.screenshot({ path: path.join(outDir, 'controls-title-pc.png') });
  await pc.close();

  // ================= スマホ =================
  const ctxM = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const mob = await ctxM.newPage();
  mob.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  mob.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await mob.goto(url);
  await mob.waitForTimeout(200);
  await mob.evaluate(SETUP);

  const touch = (type, id, x, y) => mob.evaluate(([t, i, px, py]) => {
    document.getElementById('game').dispatchEvent(new PointerEvent(t, { pointerId: i, pointerType: 'touch', clientX: px, clientY: py, bubbles: true }));
  }, [type, id, x, y]);
  const L = await mob.evaluate(() => game.input.layout());   // 左下・右下の固定のスティック（土台の中心）
  const LX = L.left.x, LY = L.left.y, RX = L.right.x, RY = L.right.y, R = L.R;
  const clearEnemies = () => mob.evaluate(() => { game.enemies.list = []; });

  // 画面の真ん中を触っても、何も起きない（移動も射撃もねらいもしない）
  await touch('pointerdown', 20, 195, 450);
  await touch('pointermove', 20, 260, 450);
  await mob.evaluate(() => game.simulate(0.5));
  const none = await mob.evaluate(() => ({ move: game.input.move(), fire: game.input.fire(), manual: game.player.gatling.manual, shots: game.player.gatling.shots }));
  check('スティック以外（画面の真ん中）を触っても何も起きない', none.move.x === 0 && none.move.y === 0 && !none.fire && !none.manual && none.shots === 0, JSON.stringify(none));
  await touch('pointerup', 20, 260, 450);

  // 右スティックの中心を押している間だけ撃つ（動かない・移動しない）
  await clearEnemies();
  await mob.evaluate(() => { game.player.gatling.shots = 0; game.player.x = 600; game.player.y = 900; const r = new Rat(600 + 250, 900); r.speed = 0; r.hp = 1e9; game.enemies.list.push(r); });   // 撃つ相手（倒れない敵）
  await touch('pointerdown', 21, RX, RY);
  await mob.evaluate(() => game.simulate(1.0));
  const fireM = await mob.evaluate(() => ({ fire: game.input.fire(), shots: game.player.gatling.shots, move: game.input.move() }));
  check('右スティックを押している間は撃つ', fireM.fire === true && fireM.shots > 0, `shots=${fireM.shots}`);
  check('右スティックでは移動しない', fireM.move.x === 0 && fireM.move.y === 0);

  // 右スティックを倒した方向がねらいになる（猫から見て、倒した方向）
  await clearEnemies();
  const ang = Math.atan2(-0.6, 0.8);                // 右上へ倒す
  await touch('pointermove', 21, RX + R * 0.8, RY - R * 0.6);
  await mob.evaluate(() => game.simulate(0.05));
  const dirAim = await mob.evaluate(() => ({ aim: game.player.gatling.aim, manual: game.player.gatling.manual }));
  check('右スティックを倒した方向を狙う（手動ねらい）', dirAim.manual && Math.abs(dirAim.aim - ang) < 0.02, `aim=${dirAim.aim.toFixed(3)} want=${ang.toFixed(3)}`);
  await mob.waitForTimeout(80);
  await mob.screenshot({ path: path.join(outDir, 'controls-mobile-both.png') });   // 右で撃ちながら、右上を狙う

  // わずかな傾け（15%以内）は、ねらいに反映しない
  await touch('pointermove', 21, RX + 5, RY);
  await mob.evaluate(() => game.simulate(0.05));
  const dead = await mob.evaluate(() => ({ manual: game.player.gatling.manual, fire: game.input.fire() }));
  check('右スティックの小さな傾き（15%以内）はねらいにならない', dead.manual === false, `manual=${dead.manual}`);
  check('わずかな傾けでも、押している間は撃つ', dead.fire === true);

  // 離すと撃ち止める・自動ねらいに戻る
  await touch('pointerup', 21, RX + 5, RY);
  check('右スティックを離すと撃ち止める', (await mob.evaluate(() => game.input.fire())) === false);
  const back = await mob.evaluate(() => {
    game.enemies.list = []; const r = new Rat(game.player.x + 250, game.player.y); r.speed = 0; r.hp = 1e9; game.enemies.list.push(r);
    game.simulate(0.02);
    const p = game.player; const n = game.enemies.nearest(p.x, p.y, CONFIG.gatling.range);
    return { manual: p.gatling.manual, aim: p.gatling.aim, want: n ? Math.atan2(n.y - p.y, n.x - p.x) : null };
  });
  check('離すと自動ねらいに戻る（一番近い敵）', !back.manual && back.want !== null && Math.abs(back.aim - back.want) < 0.02, `manual=${back.manual}`);

  // 左スティックで移動（撃たない）・小さな傾けは無視
  await mob.evaluate(() => { game.player.gatling.spin = 0; game.player.gatling.shots = 0; });
  await touch('pointerdown', 22, LX, LY);
  await touch('pointermove', 22, LX + R, LY);      // 右いっぱい
  const lm = await mob.evaluate(() => { game.simulate(0.3); return { move: game.input.move(), fire: game.input.fire(), shots: game.player.gatling.shots }; });
  check('左スティックを倒すと移動する', lm.move.x > 0.9, JSON.stringify(lm.move));
  check('左スティックでは撃たない', lm.fire === false && lm.shots === 0, `shots=${lm.shots}`);
  await touch('pointermove', 22, LX + 6, LY);      // 15%以内
  const lsmall = await mob.evaluate(() => game.input.move());
  check('左スティックの小さな傾き（15%以内）は動かない', lsmall.x === 0 && lsmall.y === 0, JSON.stringify(lsmall));
  await touch('pointermove', 22, LX + R, LY);
  await mob.waitForTimeout(80);
  await mob.screenshot({ path: path.join(outDir, 'controls-mobile-stick.png') });   // 左で移動中の両スティック

  // 左で移動しながら、右で撃つ（同時に）
  await clearEnemies();
  await mob.evaluate(() => { game.player.x = 600; game.player.y = 900; });
  await touch('pointerdown', 23, RX, RY);
  const both = await mob.evaluate(() => { const r = new Rat(game.player.x + 250, game.player.y); r.speed = 0; r.hp = 1e9; game.enemies.list.push(r); game.simulate(1.0); return { move: game.input.move(), fire: game.input.fire(), shots: game.player.gatling.shots }; });
  check('左で移動しながら右で撃てる（同時）', both.move.x > 0.9 && both.fire === true && both.shots > 0, `shots=${both.shots}`);
  await touch('pointerup', 22, LX + R, LY);
  await touch('pointerup', 23, RX, RY);

  // 土台の外（判定の外）に触れても、どちらのスティックにもならない
  await touch('pointerdown', 24, 170, 700);
  const outside = await mob.evaluate(() => ({ l: game.input.stickL, r: game.input.stickR, fire: game.input.fire() }));
  check('スティックの外に触れても、どちらも動かない', outside.l === null && outside.r === null && outside.fire === false);
  await touch('pointerup', 24, 170, 700);

  // タイトル（スマホの説明文）
  await mob.evaluate(() => { game.screen = 'title'; game.titleT = titleIntroEnd() + 0.1; game.simulate(0.01); });   // 導入の演出が終わった画面で撮る
  await mob.waitForTimeout(80);
  await mob.screenshot({ path: path.join(outDir, 'controls-title-mobile.png') });
  await ctxM.close();

  check('起動・操作でエラーなし', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILED`);
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
