// タイトル（横画面）のスクショ: node tests/title-chips-shot.js → docs/screenshots/title-chips-*.png
const path = require('path');
const { chromium } = require('playwright');
const url = 'file://' + path.join(__dirname, '..', 'index.html');
(async () => {
  const browser = await chromium.launch();
  for (const [w, h] of [[844, 390], [956, 440]]) {
    const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
    await page.addInitScript(() => {
      const s = JSON.parse(localStorage.getItem('gatling-nyan-save') || 'null');
    });
    await page.goto(url);
    await page.evaluate(() => { game.save.points = 325; game.hiscore = 1830; });
    await page.waitForFunction(() => game.buttons.length > 0, null, { timeout: 15000 });
    await page.waitForTimeout(600);
    await page.screenshot({ path: path.join(__dirname, '..', 'docs', 'screenshots', `title-chips-${w}x${h}.png`) });
    await page.close();
  }
  await browser.close();
})();
