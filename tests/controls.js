// 操作の確認（タッチだけ）: node tests/controls.js
// 移動と射撃を分けた入力を確かめる（スマホ: タッチで左スティック移動・右スティックの長押しで射撃 / PC: マウスのドラッグで同じスティックを動かす）。キーボードは使わない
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

  // ================= PC（マウスのドラッグでスティックを動かす） =================
  const pc = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 });
  pc.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  pc.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await pc.goto(url);
  await pc.waitForTimeout(200);
  await pc.evaluate(SETUP);

  // 画面（クライアント座標）の、スティックの中心と半径
  const stick = (side) => pc.evaluate((sd) => {
    const r = document.getElementById('game').getBoundingClientRect();
    const L = game.input.layout();
    const b = sd === 'L' ? L.left : L.right;
    return { x: r.left + b.x, y: r.top + b.y, R: L.R };
  }, side);
  const SL = await stick('L');
  const SR = await stick('R');
  const pcAim = () => pc.evaluate(() => ({ aim: game.player.gatling.aim, manual: game.player.gatling.manual, face: game.player.faceRight }));

  // 何も押さなければ撃たない（敵がいても）。ねらいは合っている
  await pc.evaluate(() => game.simulate(1));
  let s = await pc.evaluate(() => ({ shots: game.player.gatling.shots, hasTarget: game.player.gatling.hasTarget, aim: game.player.gatling.aim }));
  check('スティックを押さなければ撃たない', s.shots === 0, `shots=${s.shots}`);
  check('押していなくても、敵があれば狙いは合う', s.hasTarget && Math.abs(s.aim) < 0.01, `aim=${s.aim.toFixed(3)}`);

  // キーボードは使わない: 移動キー・スペースを押しても、動かず撃たない
  const x0 = await pc.evaluate(() => game.player.x);
  await pc.keyboard.down('KeyD');
  await pc.keyboard.down('Space');
  await pc.evaluate(() => game.simulate(1));
  await pc.keyboard.up('KeyD');
  await pc.keyboard.up('Space');
  const kb = await pc.evaluate(() => ({ dx: game.player.x - 0, shots: game.player.gatling.shots }));
  check('キーボード（移動キー・スペース）では動かず、撃たない', Math.abs(kb.dx - x0) < 0.01 && kb.shots === 0, `dx=${(kb.dx - x0).toFixed(2)} shots=${kb.shots}`);

  // 右スティックをマウスで押している間だけ撃つ
  await pc.mouse.move(SR.x, SR.y);
  await pc.mouse.down();
  await pc.evaluate(() => game.simulate(1));
  const shotsHold = await pc.evaluate(() => game.player.gatling.shots);
  await pc.mouse.up();
  check('右スティックをマウスで押している間は撃つ', shotsHold > 0, `shots=${shotsHold}`);
  const shotsBefore = await pc.evaluate(() => game.player.gatling.shots);
  await pc.evaluate(() => game.simulate(1));
  const shotsAfter = await pc.evaluate(() => game.player.gatling.shots);
  check('マウスを離すと1発も増えない', shotsAfter === shotsBefore, `${shotsBefore}→${shotsAfter}`);

  // 右スティックを右上へ倒す → 右上を狙う（手動）。その方向へ弾が飛ぶ
  await pc.evaluate(() => { game.enemies.list.forEach((e) => { e.x = game.player.x - 250; e.y = game.player.y; }); game.bullets = []; game.simulate(0.02); });
  await pc.mouse.move(SR.x, SR.y);
  await pc.mouse.down();
  await pc.mouse.move(SR.x + SR.R * 0.8, SR.y - SR.R * 0.6);
  await pc.evaluate(() => game.simulate(1.0));   // 回転が上がってから撃つ（約0.3秒）
  let a = await pcAim();
  check('右スティックを右上へ倒すと、その方向を狙う（手動・左の敵より優先）', a.manual && Math.abs(a.aim - Math.atan2(-0.6, 0.8)) < 0.02 && a.face === true, `aim=${a.aim.toFixed(3)} face=${a.face}`);
  const pcDirs = await pc.evaluate(() => game.bullets.map((b) => Math.atan2(b.vy, b.vx)));
  check('狙った方向へ弾が飛ぶ', pcDirs.length > 0 && pcDirs.every((d) => Math.abs(d - Math.atan2(-0.6, 0.8)) < 0.02), `bullets=${pcDirs.length}`);

  // わずかな傾け（15%以内）は、ねらいに反映しない（押している間は撃つ）
  await pc.mouse.move(SR.x + 5, SR.y);
  await pc.evaluate(() => game.simulate(0.05));
  const pcDead = await pc.evaluate(() => ({ manual: game.player.gatling.manual, fire: game.input.fire() }));
  check('右スティックの小さな傾き（15%以内）はねらいにならない', pcDead.manual === false, `manual=${pcDead.manual}`);
  check('わずかな傾けでも、押している間は撃つ', pcDead.fire === true);

  // 離すと撃ち止める・自動ねらいに戻る（マウスを画面の上で動かしても、ねらいは変わらない）
  await pc.mouse.up();
  await pc.mouse.move(100, 100);
  await pc.evaluate(() => {   // 自動ねらいの確かめ用: 左に、倒れない敵を1体置く
    const p = game.player; const l = new Rat(p.x - 250, p.y); l.speed = 0; l.hp = 1e9;
    game.enemies.list = [l]; game.simulate(0.05);
  });
  check('離すと撃ち止める', (await pc.evaluate(() => game.input.fire())) === false);
  a = await pcAim();
  const pcWant = await pc.evaluate(() => { const p = game.player; const n = game.enemies.nearest(p.x, p.y, CONFIG.gatling.range); return n ? Math.atan2(n.y - p.y, n.x - p.x) : null; });
  check('離すと自動ねらいに戻る（マウスを動かしても手動にならない）', !a.manual && pcWant !== null && Math.abs(a.aim - pcWant) < 0.02, `aim=${a.aim.toFixed(3)} want=${pcWant}`);

  // 左スティックをマウスで倒すと移動する（撃たない）
  await pc.evaluate(() => { game.player.gatling.spin = 0; game.player.x = 600; game.player.y = 900; game.enemies.list.forEach((e) => { e.x = 1000; e.y = 300; }); });
  const lx0 = await pc.evaluate(() => game.player.x);
  const shotsL0 = await pc.evaluate(() => game.player.gatling.shots);
  await pc.mouse.move(SL.x, SL.y);
  await pc.mouse.down();
  await pc.mouse.move(SL.x + SL.R, SL.y);
  await pc.evaluate(() => game.simulate(0.5));
  const pcLm = await pc.evaluate(() => ({ move: game.input.move(), fire: game.input.fire(), x: game.player.x, shots: game.player.gatling.shots }));
  await pc.mouse.up();
  check('左スティックをマウスで倒すと移動する', pcLm.move.x > 0.9 && pcLm.x - lx0 > 70, `dx=${(pcLm.x - lx0).toFixed(1)}`);
  check('左スティックでは撃たない', pcLm.fire === false && pcLm.shots === shotsL0, `shots=${pcLm.shots}`);

  // スティックの外（判定の外）を押しても、どちらも動かない
  await pc.mouse.move(640, 360);
  await pc.mouse.down();
  await pc.mouse.move(700, 380);
  const pcOutside = await pc.evaluate(() => ({ l: game.input.stickL, r: game.input.stickR, fire: game.input.fire() }));
  check('スティックの外を押しても、どちらも動かない', pcOutside.l === null && pcOutside.r === null && pcOutside.fire === false);
  await pc.mouse.up();

  // 射撃の絵: 撃っている間は威嚇版（threat）、離すと base、フラッシュか硝煙が出る
  await pc.evaluate(() => { const r = new Rat(game.player.x + 250, game.player.y); r.speed = 0; r.hp = 1e9; game.enemies.list = [r]; game.simulate(0.02); });
  await pc.mouse.move(SR.x, SR.y);
  await pc.mouse.down();
  let fxSeen = false;
  for (let i = 0; i < 30; i++) {
    const seen = await pc.evaluate(() => { game.simulate(1 / 60); return game.player.fx.flashT > 0 || game.player.fx.puffs.length > 0; });
    if (seen) fxSeen = true;
  }
  const st1 = await pc.evaluate(() => game.player.state());
  await pc.mouse.up();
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
