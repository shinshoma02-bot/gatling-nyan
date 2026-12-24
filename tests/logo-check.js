// タイトルロゴの確認: 1文字ずつ撃ち出した部品が、収まった後のロゴ全体と同じ位置・大きさにつながるか。
// スクショは docs/screenshots/logo-*.png。実行: node tests/logo-check.js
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
    // 1) 部品の順番と、終わりの姿（置き場所は、ロゴ全体の中の位置と一致）
    const j = await page.evaluate(() => {
      const L = titleLayout(innerWidth, innerHeight);
      const T = CONFIG.title;
      const k = L.telop.w / 1674;
      const m = L.muzzles[T.catShotFrame - 1];
      return T.logoPieces.map((b, i) => {
        const s = logoPiecePose(i, T.shotAt[i], L);
        const e = logoPiecePose(i, T.flySec, L);
        return {
          before: logoPiecePose(i, T.shotAt[i] - 0.001, L) === null,
          fromMuzzle: Math.hypot(s.x - m.x, s.y - m.y) < 0.5 && s.scale < 0.1,
          off: Math.hypot(e.x - (L.telop.cx - L.telop.w / 2 + (b.x + b.w / 2) * k), e.y - (L.telop.cy - L.telop.h / 2 + (b.y + b.h / 2) * k)),
          scale: e.scale, rot: e.rot, p: e.p,
        };
      });
    });
    check(`${w}x${h}: 6つの部品が、撃つまでは出ず、銃口から小さく飛び出す`, j.length === 6 && j.every((q) => q.before && q.fromMuzzle), JSON.stringify(j));
    check(`${w}x${h}: 完成の瞬間、全部の部品がロゴ全体と同じ場所・大きさ・向き`, j.every((q) => q.p === 1 && q.off < 0.5 && Math.abs(q.scale - 1) < 0.01 && Math.abs(q.rot) < 1e-9), JSON.stringify(j));
    // 2) 絵の大きさが、config の置き場所と一致（ロゴを作り直した時の写し忘れを見つける）
    await page.waitForFunction(() => [TITLE_IMAGES.telop, ...TITLE_IMAGES.pieces].every((i) => i.complete && i.naturalWidth > 0));
    const img = await page.evaluate(() => ({ full: [TITLE_IMAGES.telop.naturalWidth, TITLE_IMAGES.telop.naturalHeight].join('x'), ok: CONFIG.title.logoPieces.every((b, i) => TITLE_IMAGES.pieces[i].naturalWidth === b.w && TITLE_IMAGES.pieces[i].naturalHeight === b.h) }));
    check(`${w}x${h}: ロゴ全体は 1674×619、部品の大きさは config と一致`, img.full === '1674x619' && img.ok, JSON.stringify(img));
    // 3) スクショ: 完成したロゴ（登場が終わってから）
    await page.evaluate(() => { game.screen = 'title'; game.titleT = 12; });
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(__dirname, '..', 'docs', 'screenshots', `logo-final-${w}x${h}.png`) });
    // 4) スクショ: 完成の少し前（つながりを見る）
    const launch = await page.evaluate(() => CONFIG.title.launchSec + CONFIG.title.flySec - 0.12);
    await page.evaluate((t) => { game.titleT = t; }, launch);
    await page.waitForTimeout(150);
    await page.screenshot({ path: path.join(__dirname, '..', 'docs', 'screenshots', `logo-landing-${w}x${h}.png`) });
    check(`${w}x${h}: エラーなし`, errors.length === 0, errors.join(' | '));
    await page.close();
  }
  await browser.close();
  console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILED`);
  process.exit(failures === 0 ? 0 : 1);
})();
