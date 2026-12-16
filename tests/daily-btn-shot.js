// タイトルの1日1回ボーナスのボタン（横画面）: 文字が枠に収まり、他と重ならないことを確かめる。スクショは docs/screenshots/daily-btn-*.png
// 実行: node tests/daily-btn-shot.js
const path = require('path');
const { chromium } = require('playwright');
const url = 'file://' + path.join(__dirname, '..', 'index.html');
let failures = 0;
(async () => {
  const browser = await chromium.launch();
  for (const [w, h] of [[844, 390], [956, 440]]) {
    const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(() => {
      window.Capacitor = { isNativePlatform: () => true, Plugins: { Browser: { open() {} }, GameCenter: { signIn: async () => ({ signedIn: false }) },
        LevelPlay: { initialize: async () => ({ sdkVersion: '9.6.1' }), loadRewarded: async () => {}, isReady: async () => ({ ready: true }), showRewarded: async () => ({ shown: true, rewarded: true }), requestTrackingAuthorization: async () => ({ status: 'authorized' }) } } };
    });
    await page.goto(url);
    await page.waitForFunction(() => game.buttons.some((b) => b.action === 'dailyAd'), null, { timeout: 15000 });
    await page.waitForTimeout(400);
    const r = await page.evaluate(() => {
      const d = game.buttons.find((b) => b.action === 'dailyAd');
      const others = game.buttons.filter((b) => b !== d);
      const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
      const chips = titleLayout(innerWidth, innerHeight).chips;
      const overlapChips = chips.some((c) => hit(d, { x: c.x, y: c.y, w: c.w, h: c.h }));
      const overlapBtn = others.filter((o) => hit(d, o)).map((o) => o.label);
      return { overlapChips, overlapBtn };
    });
    // 実際に描いた文字の幅を、描画後に測る（btnFont を通した後の font）
    const drawn = await page.evaluate(() => {
      const d = game.buttons.find((b) => b.action === 'dailyAd');
      const c = document.createElement('canvas').getContext('2d');
      btnFont(c, d.label, d.w);
      return { font: c.font, width: c.measureText(d.label).width, box: d.w };
    });
    const ok = drawn.width <= drawn.box - 16 + 0.5 && !r.overlapChips && r.overlapBtn.length === 0;
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${w}x${h}: ボーナスの文字が枠に収まり、チップ・他のボタンと重ならない  (${drawn.font}, 文字幅 ${drawn.width.toFixed(1)} / 枠 ${drawn.box}, 重なり: ${r.overlapChips ? 'チップ' : ''} ${r.overlapBtn.join('・') || 'なし'})`);
    if (!ok) failures++;
    await page.screenshot({ path: path.join(__dirname, '..', 'docs', 'screenshots', `daily-btn-${w}x${h}.png`) });
    if (errors.length) { console.log('FAIL  エラー: ' + errors.join(' | ')); failures++; }
    await page.close();
  }
  await browser.close();
  console.log(failures === 0 ? 'ALL PASS' : `${failures} FAILED`);
  process.exit(failures ? 1 : 0);
})();
