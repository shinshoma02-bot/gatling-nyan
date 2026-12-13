// ポーズ中の操作方法の変更が、その場のランに反映されるか: node tests/mid-run-control.js
// 1) ツイン → ポーズで「1本スティック＋発射ボタン」へ → 再開後、発射ボタンで撃てる（右スティックは効かない）
// 2) ポーズで「完全自動」へ → 再開後、押さなくても撃つ（熱の途中でも、冷えると撃ち直す）
// 3) 完全自動 → ポーズで「ツイン」へ → 再開後、右スティックで撃てる。押しっぱなしの指は離した扱い
// 4) 設定の「（使用中）」は、変えた方式を指す。タイトル画面での変更と、次のランへの引き継ぎも従来どおり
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
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await page.goto(url);
  await page.waitForTimeout(300);

  // 1. ツインで、プレイを始める（敵は置かない。撃つかどうかだけ見る）
  await page.evaluate(() => {
    setControl('twin');
    game.start();
    game.enemies.timer = 1e9;
    game.enemies.list = [];
  });
  await page.evaluate(() => game.simulate(0.02));

  // ---- ポーズ → 設定 → 1本スティックへ → 再開 ----
  await page.evaluate(() => { pauseRun(); openSettings('pause'); game.settingsPage = 'control'; });
  await page.evaluate(() => doAction('ctrl:auto'));
  const a1 = await page.evaluate(() => ({ screen: game.screen, mode: input.mode, run: game.runControl, saved: game.save.control }));
  check('ポーズ中に変えると、入力の方式と今のランの方式が両方とも変わる', a1.mode === 'auto' && a1.run === 'auto' && a1.saved === 'auto', JSON.stringify(a1));

  await page.evaluate(() => { settingsBack(); settingsBack(); resumeRun(); });
  // 再開後、右スティックは効かない（1本スティックの方式）。発射ボタンを押すと撃つ
  await page.evaluate(() => { game.enemies.list = []; const a = new Rat(game.player.x + 150, game.player.y); a.speed = 0; a.hp = 1e9; game.enemies.list.push(a); game.input.stickR = { id: 60, x: 0, y: 0 }; });
  const f1 = await page.evaluate(() => { const r = input.fire(); game.input.stickR = null; return r; });
  check('再開後、右スティックでは撃てない（発射ボタン方式）', f1 === false);
  const shots0 = await page.evaluate(() => game.player.gatling.shots);
  await page.evaluate(() => { input.fireBtn = { id: 61 }; game.simulate(0.6); input.fireBtn = null; });
  const shots1 = await page.evaluate(() => game.player.gatling.shots);
  check('再開後、発射ボタンを押している間は撃つ', shots1 > shots0, `${shots0}→${shots1}`);
  // 押していない時は、敵がいても撃たない
  const shots2 = await page.evaluate(() => { game.simulate(0.6); return game.player.gatling.shots; });
  check('再開後、発射ボタンを離すと撃たない（完全自動ではない）', shots2 === shots1, `${shots1}→${shots2}`);

  // ---- ポーズ → 完全自動へ → 再開。押さなくても撃つ ----
  await page.evaluate(() => { pauseRun(); openSettings('pause'); game.settingsPage = 'control'; input.stickL = { id: 70, x: 0, y: 0 }; });
  await page.evaluate(() => doAction('ctrl:full'));
  const stL = await page.evaluate(() => input.stickL);
  check('方式を変えると、押しっぱなしの左スティックは離した扱いになる', stL === null, JSON.stringify(stL));
  await page.evaluate(() => { settingsBack(); settingsBack(); resumeRun(); game.enemies.list = []; const a = new Rat(game.player.x - 150, game.player.y); a.speed = 0; a.hp = 1e9; game.enemies.list.push(a); });
  const fullShots0 = await page.evaluate(() => game.player.gatling.shots);
  await page.evaluate(() => game.simulate(1.0));
  const fu = await page.evaluate(() => ({ shots: game.player.gatling.shots, manual: game.player.gatling.manual, fireInput: input.fire() }));
  check('完全自動に変えて再開すると、押さなくても撃つ', fu.shots > fullShots0 && fu.fireInput === false, `${fullShots0}→${fu.shots}`);

  // 熱の途中で完全自動にしても、冷えると撃ち直す（完全自動の撃ち直しのしきい値で）
  await page.evaluate(() => {
    const g = game.player.gatling;
    g.overheated = true; g.overheatTotal = 1.0; g.overheatLeft = 1.0; g.spin = 0;
  });
  let resumed = false;
  for (let i = 0; i < 60 * 3 && !resumed; i++) {
    await page.evaluate(() => { const a = game.enemies.list[0]; if (a) { a.x = game.player.x - 150; a.y = game.player.y; } game.simulate(1 / 60); });
    resumed = await page.evaluate(() => !game.player.gatling.overheated);
  }
  check('完全自動: 熱の途中でも、冷えると撃ち直す', resumed);

  // ---- ポーズ → ツインへ → 再開。右スティックで撃つ ----
  await page.evaluate(() => { pauseRun(); openSettings('pause'); game.settingsPage = 'control'; input.fireBtn = { id: 80 }; });
  await page.evaluate(() => doAction('ctrl:twin'));
  const fb = await page.evaluate(() => input.fireBtn);
  check('ツインに変えると、押していた発射ボタンも離した扱いになる', fb === null, JSON.stringify(fb));
  await page.evaluate(() => { settingsBack(); settingsBack(); resumeRun(); game.enemies.list = []; const a = new Rat(game.player.x + 150, game.player.y); a.speed = 0; a.hp = 1e9; game.enemies.list.push(a); });
  const tw = await page.evaluate(() => { game.input.stickR = { id: 81, x: 0, y: 0 }; const f = input.fire(); game.input.stickR = null; return f; });
  check('再開後、ツインでは右スティックで撃てる', tw === true);
  const usesFull = await page.evaluate(() => game.runControl);
  check('ツインに戻ったら、今のランの方式もツイン', usesFull === 'twin', usesFull);

  // ---- 設定の「（使用中）」が、変えた方式を指す ----
  await page.evaluate(() => { pauseRun(); openSettings('pause'); game.settingsPage = 'control'; });
  await page.evaluate(() => { doAction('ctrl:auto'); render(); });
  const labels = await page.evaluate(() => game.buttons.filter((b) => b.action && b.action.startsWith('ctrl:')).map((b) => `${b.action}=${b.label}`));
  check('設定の「（使用中）」は、変えた方式に付く', labels.some((l) => l.startsWith('ctrl:auto=') && l.includes('（使用中）')) && labels.filter((l) => l.includes('（使用中）')).length === 1, labels.join(' | '));
  await page.evaluate(() => { settingsBack(); settingsBack(); resumeRun(); game.screen = 'title'; game.titleT = titleIntroEnd() + 0.1; });

  // ---- タイトルで変えた方式が、次のランへ引き継がれる ----
  await page.evaluate(() => { doAction('ctrl:full'); });
  const tt = await page.evaluate(() => ({ mode: input.mode, run: game.runControl, saved: game.save.control }));
  check('タイトルで変えると、入力の方式も保存も変わる', tt.mode === 'full' && tt.saved === 'full', JSON.stringify(tt));
  await page.evaluate(() => { game.start(); game.enemies.timer = 1e9; game.enemies.list = []; });
  const next = await page.evaluate(() => ({ mode: input.mode, run: game.runControl }));
  check('次のランは、タイトルで選んだ方式で始まる', next.mode === 'full' && next.run === 'full', JSON.stringify(next));

  // 最後にツインへ戻して、保存も戻す
  await page.evaluate(() => { setControl('twin'); });
  const back = await page.evaluate(() => JSON.parse(localStorage.getItem(CONFIG.saveKey)).control);
  check('ツインに戻すと、保存も戻る', back === 'twin', back);

  check('エラーなし', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILED`);
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
