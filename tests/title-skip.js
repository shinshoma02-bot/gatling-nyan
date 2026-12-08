// タイトルの登場スキップ・イーズアウト・演出のグレードの確認: node tests/title-skip.js
// 最初のタップ不可の時間、登場中のタップ（キー）はスキップになり「はじめる」は押さないこと、
// スキップ後はボタンが押せること、イーズアウトの形、グレード分けの有無を確かめる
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
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await page.goto(url);
  await page.waitForTimeout(300);
  await page.evaluate(() => { game.frozen = true; game.titleT = 0; });

  // 1) 最初の短い間はタップが効かない（登場も進まない・ボタンも押せない）
  await page.evaluate(() => { game.titleT = 0.2; });
  await page.mouse.click(640, 360);
  const lock = await page.evaluate(() => ({ t: game.titleT, screen: game.screen }));
  check('最初の0.5秒はタップ不可（スキップもしない）', lock.t === 0.2 && lock.screen === 'title', JSON.stringify(lock));

  // 2) 登場中のタップ: 終わった状態まで一気に進む。プレイは始まらない
  await page.evaluate(() => { game.titleT = 1.0; });
  await page.mouse.click(640, 360);
  const skip = await page.evaluate(() => ({ t: game.titleT, end: titleIntroEnd(), screen: game.screen }));
  check('登場中のタップで、登場が終わった状態へ進む', Math.abs(skip.t - skip.end) < 1e-9, JSON.stringify(skip));
  check('スキップのタップでは「はじめる」は押されない', skip.screen === 'title', skip.screen);

  // 3) スキップ後、ボタンが出て押せる
  await page.waitForTimeout(60);
  const btn = await page.evaluate(() => game.buttons.find((b) => b.action === 'start'));
  check('スキップ後は「はじめる」ボタンが出ている', !!btn);
  await page.mouse.click(btn.x + btn.w / 2, btn.y + btn.h / 2);
  const started = await page.evaluate(() => game.screen);
  check('スキップの後のボタンは押せる', started === 'play', started);

  // 4) キーボードでは何も起きない（操作はタッチだけ）: 登場中も、終わった後も、Enter・スペースは効かない
  await page.evaluate(() => { doAction('title'); game.titleT = 1.0; });
  await page.keyboard.press('Enter');
  await page.keyboard.press('Space');
  const keyNone = await page.evaluate(() => ({ t: game.titleT, screen: game.screen }));
  check('キー（Enter・スペース）では登場もスキップも開始もしない', keyNone.t === 1.0 && keyNone.screen === 'title', JSON.stringify(keyNone));

  // 5) イーズアウトの形（最初が速く、後は減速）
  const ease = await page.evaluate(() => ({
    a: easeOut(0), b: easeOut(1), mid: easeOut(0.5), q1: easeOut(0.25), q3: easeOut(0.75),
  }));
  check('イーズアウト: 0→0、1→1', ease.a === 0 && ease.b === 1, JSON.stringify(ease));
  check('イーズアウト: 最初が速い（半分の時点で半分より先に進む）', ease.mid > 0.5 && ease.q1 > 0.25, JSON.stringify(ease));
  check('イーズアウト: 後半は減速（0.75→1 より 0→0.25 の方が大きく進む）', (ease.q1 - 0) > (1 - ease.q3), JSON.stringify(ease));

  // 6) グレード分け（小・中・大）
  const grades = await page.evaluate(() => ({
    keys: Object.keys(CONFIG.feedback),
    small: Object.keys(CONFIG.feedback.small).length,
    medium: Object.keys(CONFIG.feedback.medium).length,
    large: Object.keys(CONFIG.feedback.large).length,
    largeCount: CONFIG.feedback.large.sparkCount > CONFIG.feedback.medium.sparkCount,
  }));
  check('演出の設定は 小・中・大 に分かれている', grades.keys.join() === 'small,medium,large' && grades.largeCount, JSON.stringify(grades));

  check('エラーなし', errors.length === 0, errors.join(' / '));
  await browser.close();
  console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILED`);
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
