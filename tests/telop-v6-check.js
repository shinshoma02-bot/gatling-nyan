// 新テロップ（v6）の確認: 飛翔の最後のコマと、収まった後の静止ロゴが同じ位置・大きさにつながるか。
// スクショは docs/screenshots/telop-v6-*.png。実行: node tests/telop-v6-check.js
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
  for (const [w, h] of [[844, 390], [390, 844]]) {
    const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(url);
    await page.waitForTimeout(300);
    // 1) 飛翔の終わり（lt = flySec）の姿と、静止ロゴの箱が一致するか
    const j = await page.evaluate(() => {
      const L = titleLayout(innerWidth, innerHeight);
      const T = CONFIG.title;
      const end = telopPose(T.flySec, L, L.muzzle);
      return { cx: end.x, cy: end.y, scale: end.scale, which: end.which, fcx: L.telop.cx, fcy: L.telop.cy };
    });
    check(`${w}x${h}: 飛翔の最後のコマが、静止ロゴと同じ中心・大きさ（収まった姿）`,
      Math.abs(j.cx - j.fcx) < 0.5 && Math.abs(j.cy - j.fcy) < 0.5 && Math.abs(j.scale - 1) < 1e-9 && j.which === 'final',
      JSON.stringify(j));
    // 2) 静止ロゴの絵は v6、キャンバスの比と箱の比が一致
    const img = await page.evaluate(() => ({ src: TITLE_IMAGES.telop.src, nw: TITLE_IMAGES.telop.naturalWidth, nh: TITLE_IMAGES.telop.naturalHeight }));
    check(`${w}x${h}: 絵は v6（1674×619）`, img.src.endsWith('assets/title-telop-v6.png') && img.nw === 1674 && img.nh === 619, JSON.stringify(img));
    // 3) スクショ: 静止ロゴ（登場が終わってから）
    await page.evaluate(() => { game.screen = 'title'; game.titleT = 12; });
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(__dirname, '..', 'docs', 'screenshots', `telop-v6-final-${w}x${h}.png`) });
    // 4) スクショ: 飛翔の最後の少し前（つながりを見る）
    const launch = await page.evaluate(() => CONFIG.title.launchSec + CONFIG.title.flySec - 0.12);
    await page.evaluate((t) => { game.titleT = t; }, launch);
    await page.waitForTimeout(150);
    await page.screenshot({ path: path.join(__dirname, '..', 'docs', 'screenshots', `telop-v6-landing-${w}x${h}.png`) });
    check(`${w}x${h}: エラーなし`, errors.length === 0, errors.join(' | '));
    await page.close();
  }
  await browser.close();
  console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILED`);
  process.exit(failures === 0 ? 0 : 1);
})();
