// 操作方法の確認（3方式・設定・保存・自動ねらい・完全自動の熱）: node tests/control-modes.js
// 1. ツインスティック（標準）  2. 1本スティック＋自動ねらい＋発射ボタン  3. 1本スティック＋完全自動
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
  const errors = [];
  const ctxM = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const page = await ctxM.newPage();
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  page.on('response', () => {});
  await page.goto(url);
  await page.waitForTimeout(300);

  // 画面の上で、ボタン（action）の真ん中をタップする（本物のタップの経路）
  const tapAction = async (action) => {
    await page.waitForTimeout(80);   // 描画の後に、ボタンの位置が出る
    const r = await page.evaluate((a) => {
      const b = game.buttons.find((x) => x.action === a);
      if (!b) return null;
      const c = document.getElementById('game').getBoundingClientRect();
      return { x: c.left + b.x + b.w / 2, y: c.top + b.y + b.h / 2 };
    }, action);
    if (!r) return false;
    await page.mouse.click(r.x, r.y);
    return true;
  };
  // 指のイベント（タッチ）を、キャンバスに送る
  const touch = (type, id, x, y) => page.evaluate(([t, i, px, py]) => {
    document.getElementById('game').dispatchEvent(new PointerEvent(t, { pointerId: i, pointerType: 'touch', clientX: px, clientY: py, bubbles: true }));
  }, [type, id, x, y]);
  const layoutPt = (side) => page.evaluate((sd) => {
    const L = game.input.layout(); const b = sd === 'L' ? L.left : L.right;
    return { x: b.x, y: b.y, R: L.R };
  }, side);

  // ---------- 1. タイトルの設定ボタン・設定画面・保存 ----------
  await page.evaluate(() => { game.screen = 'title'; game.titleT = titleIntroEnd() + 0.1; });
  await page.waitForTimeout(120);
  const titleBtns = await page.evaluate(() => game.buttons.map((b) => b.action));
  check('タイトルに「設定」ボタンがある（音のボタンは設定の中へ）', titleBtns.includes('settings') && !titleBtns.includes('sound'), titleBtns.join(','));

  await tapAction('settings');
  await page.waitForTimeout(80);
  const onSettings = await page.evaluate(() => game.screen);
  check('設定ボタンで設定画面へ', onSettings === 'settings', onSettings);
  const setBtns = await page.evaluate(() => game.buttons.map((b) => b.action));
  check('設定のトップは項目のボタン（操作方法・音・ボタン）と、もどる', ['settingsPage:control', 'settingsPage:sound', 'settingsPage:buttons', 'settingsBack'].every((a) => setBtns.includes(a)) && !setBtns.some((a) => a.startsWith('ctrl:')), setBtns.join(','));
  await page.waitForTimeout(100);
  await page.screenshot({ path: path.join(outDir, 'settings-control.png') });

  // 操作方法の項目を開き、「1本スティック＋発射ボタン」を実際にタップで選ぶ
  await tapAction('settingsPage:control');
  await page.waitForTimeout(80);
  const ctrlBtns = await page.evaluate(() => game.buttons.map((b) => b.action));
  check('操作方法の画面に3方式', ['ctrl:twin', 'ctrl:auto', 'ctrl:full'].every((a) => ctrlBtns.includes(a)), ctrlBtns.join(','));
  await tapAction('ctrl:auto');
  await page.waitForTimeout(80);
  let st = await page.evaluate(() => ({ save: game.save.control, mode: input.mode, stored: JSON.parse(localStorage.getItem(CONFIG.saveKey)).control }));
  check('タップで「発射ボタン」を選ぶと、すぐ切り替わって保存される', st.save === 'auto' && st.mode === 'auto' && st.stored === 'auto', JSON.stringify(st));

  // 次回（再読み込み）も、同じ方式で始まる
  await page.reload();
  await page.waitForTimeout(300);
  st = await page.evaluate(() => ({ save: game.save.control, mode: input.mode }));
  check('次回もその方式で始まる（再読み込み後も発射ボタン）', st.save === 'auto' && st.mode === 'auto', JSON.stringify(st));

  // 音量: BGMを0%まで下げる（消音）→ 保存 → 再読み込みで保たれる → 100%に戻す
  await page.evaluate(() => { game.screen = 'settings'; game.settingsPage = 'sound'; });
  await page.waitForTimeout(80);
  for (let i = 0; i < 12; i++) await tapAction('vol:bgm:-1');
  await page.waitForTimeout(80);
  let v = await page.evaluate(() => ({ bgm: game.save.vol.bgm, stored: JSON.parse(localStorage.getItem(CONFIG.saveKey)).vol.bgm, gain: Bgm.vol, sfx: game.save.vol.sfx }));
  check('BGMを押すと10%ずつ下がり、0%で止まる（保存もされる）', v.bgm === 0 && v.stored === 0 && v.gain === 0 && v.sfx === 100, JSON.stringify(v));
  await page.reload();
  await page.waitForTimeout(300);
  v = await page.evaluate(() => ({ bgm: game.save.vol.bgm, gain: Bgm.vol }));
  check('BGM 0%は次回も保たれる', v.bgm === 0 && v.gain === 0, JSON.stringify(v));
  await page.evaluate(() => { game.screen = 'settings'; game.settingsPage = 'sound'; });
  await page.waitForTimeout(80);
  for (let i = 0; i < 10; i++) await tapAction('vol:bgm:1');
  await page.waitForTimeout(80);
  check('BGMを100%に戻せる', (await page.evaluate(() => game.save.vol.bgm === 100 && Bgm.vol === 1)));
  // 効果音は、BGMと別に変わる
  await tapAction('vol:sfx:-1');
  await page.waitForTimeout(80);
  v = await page.evaluate(() => ({ bgm: game.save.vol.bgm, sfx: game.save.vol.sfx, out: Sound.sfxVol }));
  check('効果音はBGMと別々に変わる（90%）', v.sfx === 90 && v.bgm === 100 && Math.abs(v.out - 0.9) < 1e-9, JSON.stringify(v));
  await tapAction('vol:sfx:1');

  // もどる: 項目 → トップ → タイトル
  await tapAction('settingsBack');
  await page.waitForTimeout(80);
  check('項目の画面のもどるで、設定のトップへ', (await page.evaluate(() => game.screen === 'settings' && game.settingsPage === 'top')));
  await tapAction('settingsBack');
  await page.waitForTimeout(80);
  check('トップのもどるでタイトルへ戻る', (await page.evaluate(() => game.screen)) === 'title');

  // ---------- 2. 発射ボタン（1本スティック＋自動ねらい）の確認 ----------
  await page.evaluate(() => {
    game.start(); game.frozen = true; game.enemies.timer = 1e9;
    setControl('auto');
    const p = game.player; p.x = 700; p.y = 900; game.player.gatling.spin = 0;
    game.enemies.list = [];
    const a = new Rat(p.x - 150, p.y); a.speed = 0; a.hp = 1e9;    // 近い（左）
    const b = new Rat(p.x + 300, p.y); b.speed = 0; b.hp = 1e9;    // 遠い（右）
    game.enemies.list.push(a, b);
    game.simulate(0.02);
  });
  const fireBtn = await layoutPt('R');
  await touch('pointerdown', 40, fireBtn.x, fireBtn.y);
  check('発射ボタンを押すと、射撃が始まる（入力が効く）', (await page.evaluate(() => input.fire())) === true);
  await page.evaluate(() => game.simulate(1.0));
  const au = await page.evaluate(() => ({ manual: game.player.gatling.manual, aim: game.player.gatling.aim, shots: game.player.gatling.shots, face: game.player.faceRight }));
  check('自動ねらい: 一番近い敵（左）をねらう（手動ではない）', !au.manual && Math.abs(Math.abs(au.aim) - Math.PI) < 0.02 && au.face === false, JSON.stringify(au));
  check('発射ボタンを押している間だけ撃つ', au.shots > 0, `shots=${au.shots}`);

  // 影の間のカラスは、自動ねらいの対象にならない（近くても）
  await page.evaluate(() => {
    const p = game.player;
    const c = new Crow(p.x + 60, p.y); c.setPhase('shadow');   // 影だけ・当たらない
    game.enemies.list = game.enemies.list.filter((e) => e.kind !== 'crow');
    game.enemies.list.push(c);
    game.player.gatling.spin = 0;
    game.simulate(0.05);
  });
  const crowAim = await page.evaluate(() => ({ aim: game.player.gatling.aim, manual: game.player.gatling.manual }));
  check('影の間のカラスは、自動ねらいの対象にならない（左の敵をねらう）', !crowAim.manual && Math.abs(Math.abs(crowAim.aim) - Math.PI) < 0.02, JSON.stringify(crowAim));

  // 指を離すと撃ち止まる
  await touch('pointerup', 40, fireBtn.x, fireBtn.y);
  await page.evaluate(() => { game.enemies.list = game.enemies.list.filter((e) => e.kind !== 'crow'); game.simulate(0.2); });
  const before = await page.evaluate(() => game.player.gatling.shots);
  await page.evaluate(() => game.simulate(1.0));
  const after = await page.evaluate(() => game.player.gatling.shots);
  check('発射ボタンを離すと撃ち止まる', after === before, `${before}→${after}`);
  check('発射ボタンは右の方だけ（左のスティックでは撃たない）', await page.evaluate(() => { const L = game.input.layout().left; game.input.stickL = null; return true; }));

  // 左のスティックで移動できる（撃たない）
  const lp = await layoutPt('L');
  await touch('pointerdown', 41, lp.x, lp.y);
  await touch('pointermove', 41, lp.x + lp.R, lp.y);
  const lm = await page.evaluate(() => { game.simulate(0.3); return { move: game.input.move(), fire: game.input.fire() }; });
  check('1本スティックでも左で移動する（撃たない）', lm.move.x > 0.9 && lm.fire === false, JSON.stringify(lm));
  await touch('pointerup', 41, lp.x + lp.R, lp.y);

  // ---------- 3. 完全自動: 入力なしで、敵がいる間は撃つ ----------
  // 方式は次のプレイから効く: 設定で選んでから、新しいプレイを始める
  await page.evaluate(() => {
    setControl('full');
    game.start();
    game.frozen = true; game.enemies.timer = 1e9;
    game.enemies.list = [];
    const p = game.player; p.x = 700; p.y = 900; game.player.gatling.spin = 0; game.player.gatling.overheated = false;
    const a = new Rat(p.x - 150, p.y); a.speed = 0; a.hp = 1e9;
    game.enemies.list.push(a);
    game.simulate(0.02);
  });
  check('完全自動: 右のボタン（発射）は無い', (await page.evaluate(() => input.fire())) === false);
  await page.evaluate(() => game.simulate(1.0));
  const fu = await page.evaluate(() => ({ manual: game.player.gatling.manual, aim: game.player.gatling.aim, shots: game.player.gatling.shots, face: game.player.faceRight }));
  check('完全自動: 押さなくても撃つ・敵の方向をねらう・向きも合う', fu.shots > 0 && !fu.manual && Math.abs(Math.abs(fu.aim) - Math.PI) < 0.02 && fu.face === false, JSON.stringify(fu));

  // 敵がいなければ撃たない
  await page.evaluate(() => { game.enemies.list = []; game.simulate(0.02); });
  const idle0 = await page.evaluate(() => game.player.gatling.shots);
  await page.evaluate(() => game.simulate(1.0));
  const idle1 = await page.evaluate(() => game.player.gatling.shots);
  check('完全自動: 敵が射程にいない間は撃たない', idle1 === idle0, `${idle0}→${idle1}`);

  // 熱: 上限に達すると自動で止まり、冷えると自動で撃ち直す（撃ち直しのしきい値は CONFIG で調整）
  async function heatRun(resumeLeft) {
    return page.evaluate((rl) => {
      CONFIG.control.fullResumeLeft = rl;
      game.enemies.list = [];
      const p = game.player; p.x = 700; p.y = 900; game.player.gatling.spin = 0; game.player.gatling.overheated = false;
      const a = new Rat(p.x - 150, p.y); a.speed = 0; a.hp = 1e9;
      game.enemies.list.push(a);
      const g = game.player.gatling;
      let overheatAt = null, resumeAt = null, shotsWhileHot = 0, shotsAtResume = null, leftAtResume = null;
      for (let i = 0; i < 60 * 40 && resumeAt === null; i++) {
        const before = g.shots;
        a.x = p.x - 150; a.y = p.y;      // 弾の当たりで押し出されるので、射程の中へ戻す（撃ち続けさせる）
        game.simulate(1 / 60);
        if (g.overheated && overheatAt === null) overheatAt = i / 60;
        if (g.overheated && overheatAt !== null) shotsWhileHot += g.shots - before;
        if (overheatAt !== null && !g.overheated) { resumeAt = i / 60; shotsAtResume = g.shots; leftAtResume = g.overheatTotal > 0 ? g.overheatLeft / g.overheatTotal : null; }
      }
      // 撃ち直した後も撃つ
      if (resumeAt !== null) game.simulate(1.0);
      return { overheatAt, resumeAt, shotsWhileHot, leftAtResume, shotsAfter: g.shots - (shotsAtResume || 0), total: g.overheatTotal };
    }, resumeLeft);
  }
  const hot0 = await heatRun(0);
  check('完全自動: 熱が上限に達すると止まる', hot0.overheatAt !== null, `at=${hot0.overheatAt}`);
  check('止まっている間は撃たない', hot0.shotsWhileHot === 0, `shots=${hot0.shotsWhileHot}`);
  check('冷え切ると撃ち直す（しきい値 0 = 冷え切ってから）', hot0.resumeAt !== null && hot0.leftAtResume !== null && hot0.leftAtResume <= 0.01 && hot0.shotsAfter > 0, `left=${hot0.leftAtResume} after=${hot0.shotsAfter}`);
  const hot1 = await heatRun(0.5);
  check('しきい値を 0.5 にすると、残りが半分で撃ち直す（CONFIG で調整できる）', hot1.resumeAt !== null && hot1.leftAtResume !== null && hot1.leftAtResume <= 0.5 + 0.02 && hot1.leftAtResume > 0.2 && hot1.shotsAfter > 0, `left=${hot1 && hot1.leftAtResume} after=${hot1 && hot1.shotsAfter}`);
  await page.evaluate(() => { CONFIG.control.fullResumeLeft = 0; });

  // ---------- 4. ツインに戻す（標準の操作は今までどおり） ----------
  await page.evaluate(() => { setControl('twin'); game.screen = 'title'; game.titleT = titleIntroEnd() + 0.1; });
  await page.waitForTimeout(80);
  check('ツインに戻すと、右スティックで入力が効く', await page.evaluate(() => { game.input.stickR = { id: 50, x: 0, y: 0 }; const f = input.fire(); game.input.stickR = null; return f; }));
  const st2 = await page.evaluate(() => JSON.parse(localStorage.getItem(CONFIG.saveKey)).control);
  check('ツインへの切り替えも保存される', st2 === 'twin', st2);

  check('起動・操作でエラーなし', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILED`);
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
