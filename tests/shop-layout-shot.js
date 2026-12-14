// 強化画面（横画面）のスクショと、6行（強化5つ＋ちゅーる持ち越し）が画面内に収まるかの確認: node tests/shop-layout-shot.js
const path = require('path');
const { chromium } = require('playwright');
const url = 'file://' + path.join(__dirname, '..', 'index.html');
let failures = 0;
(async () => {
  const browser = await chromium.launch();
  for (const [w, h] of [[844, 390], [956, 440]]) {
    const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
    await page.goto(url);
    await page.waitForTimeout(300);
    await page.evaluate(() => { game.save.points = 571; game.save.perm = { boots: 1, cool: 0, bullet: 2, magnet: 0, hp: 0 }; game.screen = 'shop'; });
    await page.waitForTimeout(300);
    // 買うボタンの位置で、6行が画面の中に収まり重ならないかを見る
    const box = await page.evaluate(() => game.buttons.filter((b) => b.action && (b.action.startsWith('buy:') || b.action === 'carry:churu')).map((b) => ({ y: b.y, bottom: b.y + b.h, x: b.x, right: b.x + b.w })));
    const rows = box.map((b) => b.y);
    const fit = box.length === 6 && box.every((b) => b.y >= 0 && b.bottom <= h) && rows.every((y, i) => i === 0 || y >= rows[i - 1] + 40);
    console.log(`${fit ? 'PASS' : 'FAIL'}  ${w}x${h}: 6行が画面内に収まる  ${JSON.stringify(box.map((b) => [b.y, b.bottom]))}`);
    if (!fit) failures++;
    await page.screenshot({ path: path.join(__dirname, '..', 'docs', 'screenshots', `shop-${w}x${h}.png`) });
    await page.close();
  }
  await browser.close();
  process.exit(failures ? 1 : 0);
})();
