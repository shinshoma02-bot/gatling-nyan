// ポーズの確認: node tests/pause.js
// 止まる・つづける・タイトルへ戻る（記録が残らない）・設定は次のプレイから効く・裏に回ると止まる・BGMが下がる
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
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto(url);
  await page.waitForTimeout(300);

  // 画面のボタンを、本当にクリックする（キャンバスの座標へマウスで）
  const clickAction = async (action) => {
    await page.waitForTimeout(80);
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
  const hasAction = (a) => page.evaluate((x) => game.buttons.some((b) => b.action === x), a);

  // 1 run を始める。敵は出さず、1体だけ置く（止まっているかを見るため）
  const startRun = (control) => page.evaluate((c) => {
    if (c) setControl(c);
    game.start();
    game.frozen = true;                 // 実時間で進めない（テストでは simulate で進める）
    game.enemies.timer = 1e9;
    game.enemies.list = [];
    const r = new Rat(game.player.x + 200, game.player.y); r.speed = 40; r.hp = 1e9;
    game.enemies.list.push(r);
    game.totalXp = 50;                  // 途中の経験値（終わったら、おやつポイントになる分）
    game.simulate(0.1);
  }, control);

  // ---------- 1. ポーズボタン・止まる・つづける ----------
  await startRun('twin');
  await page.waitForTimeout(120);
  check('プレイ中の右上にポーズボタンがある', await hasAction('pause'));
  const pbBox = await page.evaluate(() => game.buttons.find((b) => b.action === 'pause'));
  check('ポーズボタンはスコアの板の下（右上）', pbBox && pbBox.x > 844 * 0.7 && pbBox.y > 80 && pbBox.y < 100, JSON.stringify(pbBox));
  await clickAction('pause');
  await page.waitForTimeout(80);
  check('ポーズボタンを押すと、ポーズの画面', (await page.evaluate(() => game.screen)) === 'pause');
  const pauseBtns = await page.evaluate(() => game.buttons.map((b) => b.action));
  check('ポーズ中: つづける・設定・タイトルへもどる', ['resume', 'pauseSettings', 'pauseTitle'].every((a) => pauseBtns.includes(a)), pauseBtns.join(','));

  const before = await page.evaluate(() => ({ t: game.time, x: game.player.x, rx: game.enemies.list[0].x, ry: game.enemies.list[0].y }));
  await page.evaluate(() => game.simulate(2));
  const after = await page.evaluate(() => ({ t: game.time, x: game.player.x, rx: game.enemies.list[0].x, ry: game.enemies.list[0].y }));
  check('ポーズ中は時間が止まる', after.t === before.t, `${before.t} → ${after.t}`);
  check('ポーズ中は敵が動かない', after.rx === before.rx && after.ry === before.ry);
  check('ポーズ中は自分も動かない', after.x === before.x);
  await page.waitForTimeout(120);
  const bgmDuck = await page.evaluate(() => Bgm.duck);
  check('ポーズ中はBGMを下げる（0.25）', Math.abs(bgmDuck - 0.25) < 1e-9, String(bgmDuck));
  await page.evaluate(() => { game.frozen = true; });

  await clickAction('resume');
  await page.waitForTimeout(120);
  check('つづけるで、プレイに戻る', (await page.evaluate(() => game.screen)) === 'play');
  await page.evaluate(() => game.simulate(1));
  check('再開後は時間が進む', (await page.evaluate(() => game.time)) > before.t + 0.5);
  check('再開後はBGMが元の大きさに戻る（1）', (await page.evaluate(() => Bgm.duck)) === 1);

  // ---------- 2. タイトルへもどる: 確認が要る・記録は残らない ----------
  await page.evaluate(() => { game.endless = false; });
  const recBefore = await page.evaluate(() => ({ points: game.save.points, hi: JSON.stringify(game.save.hi), cleared: JSON.stringify(game.save.cleared) }));
  await page.evaluate(() => doAction('pause'));
  await page.waitForTimeout(80);
  await clickAction('pauseTitle');
  await page.waitForTimeout(120);
  const conf = await page.evaluate(() => ({ screen: game.screen, confirm: game.pauseConfirm, btns: game.buttons.map((b) => b.action) }));
  check('タイトルへもどるは、まず確認を出す（まだ戻らない）', conf.screen === 'pause' && conf.confirm === true && conf.btns.includes('pauseTitleYes') && conf.btns.includes('pauseTitleNo'), JSON.stringify(conf));
  await clickAction('pauseTitleNo');
  await page.waitForTimeout(80);
  check('確認で「やめる」なら、ポーズに残る', (await page.evaluate(() => game.screen === 'pause' && game.pauseConfirm === false)));
  await clickAction('pauseTitle');
  await page.waitForTimeout(80);
  await clickAction('pauseTitleYes');
  await page.waitForTimeout(120);
  const after2 = await page.evaluate(() => ({ screen: game.screen, points: game.save.points, hi: JSON.stringify(game.save.hi), cleared: JSON.stringify(game.save.cleared) }));
  check('タイトルへ戻る', after2.screen === 'title', after2.screen);
  check('戻ったランの記録は残らない（おやつポイント・ハイスコア・クリアとも変わらない）',
    after2.points === recBefore.points && after2.hi === recBefore.hi && after2.cleared === recBefore.cleared,
    `points ${recBefore.points}→${after2.points}`);

  // ---------- 3. 設定（ポーズ側）: 変えた操作方法は次のプレイから ----------
  await startRun('twin');
  await page.waitForTimeout(80);
  await clickAction('pause');
  await page.waitForTimeout(80);
  await clickAction('pauseSettings');
  await page.waitForTimeout(80);
  const sp = await page.evaluate(() => ({ screen: game.screen, from: game.settingsFrom }));
  check('ポーズの設定を開く（もどる先はポーズ）', sp.screen === 'settings' && sp.from === 'pause', JSON.stringify(sp));
  await clickAction('settingsPage:control');
  await page.waitForTimeout(80);
  await clickAction('ctrl:full');
  await page.waitForTimeout(80);
  const mid = await page.evaluate(() => ({ save: game.save.control, inputMode: input.mode, run: game.runControl }));
  check('ポーズ中に方式を変えると、今のランにもその場で反映される（R21）', mid.inputMode === 'full' && mid.run === 'full' && mid.save === 'full', JSON.stringify(mid));
  await clickAction('settingsBack');
  await page.waitForTimeout(80);
  await clickAction('settingsBack');
  await page.waitForTimeout(80);
  check('設定からもどると、ポーズの画面へ戻る', (await page.evaluate(() => game.screen)) === 'pause');
  await clickAction('resume');
  await page.waitForTimeout(80);
  check('再開後も、変えた方式（完全自動）で続く', (await page.evaluate(() => input.mode === 'full' && game.runControl === 'full')));
  // 次のプレイから効く
  await page.evaluate(() => { game.screen = 'title'; });
  await startRun(null);
  await page.waitForTimeout(80);
  const nxt = await page.evaluate(() => ({ inputMode: input.mode, run: game.runControl }));
  check('次のプレイから、変えた「完全自動」で始まる', nxt.inputMode === 'full' && nxt.run === 'full', JSON.stringify(nxt));
  // 後片付けの設定に戻す（次の確認のため）
  await page.evaluate(() => { setControl('twin'); });

  // ---------- 4. 画面が裏に回ったら、自動でポーズ ----------
  await startRun('twin');
  await page.waitForTimeout(80);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    document.dispatchEvent(new Event('visibilitychange'));
    delete document.hidden;
  });
  await page.waitForTimeout(80);
  check('画面が裏に回ると、自動でポーズに入る', (await page.evaluate(() => game.screen)) === 'pause');

  check('エラーなし', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILED`);
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
