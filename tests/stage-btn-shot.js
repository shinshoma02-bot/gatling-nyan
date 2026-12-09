// タイトルのステージ名ボタン: 開いているのが1つだけの時も、グレーアウトに見えない・押しても何も変わらない。
// 2つ以上開いたら、従来どおり切り替わる。スクショは docs/screenshots/stage-btn-*.png。実行: node tests/stage-btn-shot.js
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
  for (const [w, h] of [[844, 390], [956, 440]]) {
    const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
    await page.goto(url);
    await page.evaluate(() => { game.save.unlocked = { living: true, garden: false, park: false }; game.stageId = 'living'; });
    await page.waitForFunction(() => game.buttons.some((b) => b.action === 'stage'), null, { timeout: 15000 });
    await page.waitForTimeout(400);
    const one = await page.evaluate(() => {
      const b = game.buttons.find((x) => x.action === 'stage');
      doAction('stage');
      return { label: b.label, disabled: !!b.disabled, stageId: game.stageId };
    });
    check(`${w}x${h}: 開いているのが1つだけでも、ステージ名ボタンはグレーアウトしない`, one.disabled === false && one.label === 'リビング', JSON.stringify(one));
    check(`${w}x${h}: 押しても何も変わらない（リビングのまま）`, one.stageId === 'living', one.stageId);
    await page.screenshot({ path: path.join(__dirname, '..', 'docs', 'screenshots', `stage-btn-one-${w}x${h}.png`) });
    // 2つ以上開くと、従来どおり切り替わる
    const two = await page.evaluate(() => {
      game.save.unlocked = { living: true, garden: true, park: false };
      game.buttons = [];
      return true;
    });
    await page.waitForTimeout(150);
    const sw = await page.evaluate(() => {
      const b = game.buttons.find((x) => x.action === 'stage');
      const before = game.stageId;
      doAction('stage');
      return { label: b.label, before, after: game.stageId };
    });
    check(`${w}x${h}: 2つ以上開くと、押して庭へ切り替わる`, sw.after === 'garden' && sw.before === 'living', JSON.stringify(sw));
    await page.waitForTimeout(150);
    await page.screenshot({ path: path.join(__dirname, '..', 'docs', 'screenshots', `stage-btn-two-${w}x${h}.png`) });
    await page.close();
  }
  await browser.close();
  console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILED`);
  process.exit(failures ? 1 : 0);
})();
