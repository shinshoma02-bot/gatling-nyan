// 設定（ボタンの大きさ・試し場・保存）の確認: node tests/settings.js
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
  await page.goto(url);
  await page.waitForTimeout(300);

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

  // 既定は「中」（土台の半径 60）
  await page.evaluate(() => { game.screen = 'settings'; game.settingsPage = 'buttons'; game.settingsFrom = 'title'; });
  await page.waitForTimeout(120);
  let r = await page.evaluate(() => ({ size: game.save.btnSize, R: input.layout().R }));
  check('ボタンの大きさの既定は「中」（半径60）', r.size === 'mid' && r.R === 60, JSON.stringify(r));

  // 大にすると、すぐ大きくなって保存される
  await clickAction('size:large');
  await page.waitForTimeout(80);
  r = await page.evaluate(() => ({ size: game.save.btnSize, R: input.layout().R, stored: JSON.parse(localStorage.getItem(CONFIG.saveKey)).btnSize }));
  check('「大」を選ぶと、すぐ大きくなって保存される', r.size === 'large' && r.R === 75 && r.stored === 'large', JSON.stringify(r));
  // 当たり判定（操作の範囲）も同じ大きさに合う
  const hit = await page.evaluate(() => input.layout().hitR);
  check('判定の範囲も、大きさに合わせて広がる', Math.abs(hit - 75 * 1.4) < 1e-9, String(hit));

  // 次回も「大」で始まる
  await page.reload();
  await page.waitForTimeout(300);
  r = await page.evaluate(() => ({ size: game.save.btnSize, R: input.layout().R }));
  check('次回も「大」で始まる（再読み込み後も）', r.size === 'large' && r.R === 75, JSON.stringify(r));

  // 試し場: 触ったスティックが動く（試し場の中の左のスティックへ指を置いて、動かす）
  await page.evaluate(() => { game.screen = 'settings'; game.settingsPage = 'control'; });
  await page.waitForTimeout(150);
  const pv = await page.evaluate(() => {
    const r = game.settingsPreview;
    const pos = { x: r.x + r.w * 0.25, y: r.y + r.h / 2 + 10 };
    const c = document.getElementById('game').getBoundingClientRect();
    return { x: pos.x, y: pos.y, cx: c.left, cy: c.top, R: input.layout().R };
  });
  const dispatch = (type, id, x, y) => page.evaluate(([t, i, px, py]) => {
    document.getElementById('game').dispatchEvent(new PointerEvent(t, { pointerId: i, pointerType: 'touch', clientX: px, clientY: py, bubbles: true }));
  }, [type, id, x, y]);
  await dispatch('pointerdown', 21, pv.x, pv.y);
  await page.waitForTimeout(40);
  check('試し場の左のスティックに触れると、その指で動かせる', (await page.evaluate(() => !!game.trial.L)));
  await dispatch('pointermove', 21, pv.x + pv.R * 0.8, pv.y);
  await page.waitForTimeout(40);
  const moved = await page.evaluate(() => game.trial.L && game.trial.L.x);
  check('指を動かすと、試し場のつまみが動く', moved !== null && moved > pv.x + 1, `x=${moved}`);
  await dispatch('pointerup', 21, pv.x + pv.R * 0.8, pv.y);
  await page.waitForTimeout(40);
  check('指を離すと、試し場のつまみは戻る', (await page.evaluate(() => game.trial.L === null)));

  // 試し場の外に触れても、何も起きない（設定の他の動きを邪魔しない）
  await dispatch('pointerdown', 22, 2, 2);
  await page.waitForTimeout(40);
  check('試し場の外に触れても何も起きない', (await page.evaluate(() => game.trial.L === null && game.trial.R === null)));
  await dispatch('pointerup', 22, 2, 2);

  // 自動の方式では、右は発射ボタン（試し場で押すと、発射ボタンの色が変わる）
  await page.evaluate(() => { setControl('auto'); });
  await page.waitForTimeout(120);
  const pv2 = await page.evaluate(() => {
    const r = game.settingsPreview;
    const pos = { x: r.x + r.w * 0.75, y: r.y + r.h / 2 + 10 };
    return { x: pos.x, y: pos.y };
  });
  await dispatch('pointerdown', 23, pv2.x, pv2.y);
  await page.waitForTimeout(40);
  check('発射ボタンの方式では、試し場の発射ボタンを押せる', (await page.evaluate(() => !!game.trial.F)));
  await dispatch('pointerup', 23, pv2.x, pv2.y);
  await page.waitForTimeout(40);
  check('試し場の発射ボタンは、指を離すと戻る', (await page.evaluate(() => game.trial.F === null)));

  // 保存: 音量（BGM・効果音）は、次回も保たれる
  await page.evaluate(() => { game.screen = 'settings'; game.settingsPage = 'sound'; });
  await page.waitForTimeout(80);
  await clickAction('vol:sfx:-1');
  await clickAction('vol:sfx:-1');
  await page.waitForTimeout(60);
  await page.reload();
  await page.waitForTimeout(300);
  const vol = await page.evaluate(() => ({ sfx: game.save.vol.sfx, bgm: game.save.vol.bgm, out: Sound.sfxVol }));
  check('効果音 80% は次回も保たれる（BGMは100%のまま）', vol.sfx === 80 && vol.bgm === 100 && Math.abs(vol.out - 0.8) < 1e-9, JSON.stringify(vol));

  // 古い保存（音ON/OFFだけ）からの移行: OFFなら0%、ONなら100%
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem(CONFIG.saveKey));
    delete s.vol; delete s.btnSize; s.sound = false;
    localStorage.setItem(CONFIG.saveKey, JSON.stringify(s));
  });
  await page.reload();
  await page.waitForTimeout(300);
  const mig = await page.evaluate(() => ({ vol: game.save.vol, size: game.save.btnSize, sound: game.save.sound }));
  check('古い保存の「音OFF」は、音量0%（BGM・効果音とも）に移る', mig.vol.bgm === 0 && mig.vol.sfx === 0 && mig.sound === undefined, JSON.stringify(mig));
  check('古い保存には、ボタンの大きさ「中」を入れる', mig.size === 'mid', String(mig.size));

  check('エラーなし', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILED`);
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
