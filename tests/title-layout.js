// タイトル画面の下半分の配置の確認: node tests/title-layout.js
// 操作の説明・LINE・ボタン（はじめる・強化・ステージ・ガイド・設定）が、重ならず、画面の中に収まること。
const path = require('path');
const { chromium } = require('playwright');
const url = 'file://' + path.join(__dirname, '..', 'index.html');
let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`);
  if (!ok) failures++;
}

const SIZES = [[844, 390], [956, 440], [1024, 600]];

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  for (const [w, h] of SIZES) {
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
    await page.goto(url);
    await page.waitForTimeout(300);
    await page.evaluate(() => { game.screen = 'title'; game.titleT = titleIntroEnd() + 0.5; });
    await page.waitForTimeout(300);
    const box = await page.evaluate(() => ({ buttons: game.buttons.map((b) => ({ a: b.action, x: b.x, y: b.y, w: b.w, h: b.h })), help: game.titleHelpBox, W: screenW, H: screenH }));
    const tag = `${w}x${h}`;
    const overlap = (p, q) => p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h;

    const shown = box.buttons.filter((b) => ['start', 'shop', 'stage', 'line'].includes(b.a));
    check(`${tag}: 主なボタン（はじめる・強化・ステージ・LINE）が出ている`, shown.length === 4, shown.map((b) => b.a).join(','));
    const inside = (b) => b.x >= 0 && b.y >= 0 && b.x + b.w <= box.W && b.y + b.h <= box.H;
    check(`${tag}: ボタンが全部、画面の中に収まる`, box.buttons.every(inside), box.buttons.filter((b) => !inside(b)).map((b) => b.a).join(','));

    // ボタン同士
    let bad = [];
    for (let i = 0; i < box.buttons.length; i++) for (let j = i + 1; j < box.buttons.length; j++) {
      if (overlap(box.buttons[i], box.buttons[j])) bad.push(box.buttons[i].a + '/' + box.buttons[j].a);
    }
    check(`${tag}: ボタン同士が重ならない`, bad.length === 0, bad.join(' '));

    // 操作の説明とボタン
    // 操作の説明は、タイトルには出さない（操作方法は設定・ガイドで見られる）
    check(`${tag}: 操作の説明は出していない`, box.help === null);
    // タイトルロゴ: 左右端が、画面の中に収まる（弾みの大きさを含めても）。絵の枠で切れていないこと。右上のボタンに重ならないこと
    // 画面で読み込みが済んでから見る（絵が読めていないと、薄くする処理は動かない）
    await page.waitForFunction(() => TITLE_IMAGES.telop.complete && TITLE_IMAGES.telop.naturalWidth > 0);
    const telop = await page.evaluate(() => {
      const L = titleLayout(screenW, screenH);
      const cv = document.createElement('canvas'); cv.width = 1674; cv.height = 619;
      const g = cv.getContext('2d'); g.drawImage(TITLE_IMAGES.telop, 0, 0);
      let edge = 0;
      try { const d = g.getImageData(0, 0, 1674, 619).data; for (let y = 0; y < 619; y++) for (const x of [0, 1673]) edge = Math.max(edge, d[(y * 1674 + x) * 4 + 3]); } catch (e) { edge = -1; }
      const guide = game.buttons.find((b) => b.action === 'guide');
      return {
        cx: L.telop.cx, tw: L.telop.w, W: screenW, scaleMax: 1 + CONFIG.title.bounceScale + 0.12,
        edge, right: L.telop.cx + L.telop.w / 2, guideX: guide.x,
      };
    });
    const halfW = (telop.tw * telop.scaleMax) / 2;
    check(`${tag}: タイトルロゴの装飾（弾みを含む）が、画面の左右の内側に収まる`, telop.cx - halfW >= 0 && telop.cx + halfW <= telop.W, `${Math.round(telop.cx - halfW)}..${Math.round(telop.cx + halfW)} / ${telop.W}`);
    check(`${tag}: ロゴが絵の左右の枠で切れていない`, telop.edge <= 0, `端の濃さ=${telop.edge}`);
    check(`${tag}: ロゴが「ガイド」ボタンに重ならない`, telop.right <= telop.guideX, `${Math.round(telop.right)} <= ${telop.guideX}`);
    await page.close();
  }

  // 縦長（横長でない）は、今までの下の列の置き方のまま（ボタンの列を崩さない）
  {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
    await page.goto(url);
    await page.waitForTimeout(300);
    await page.evaluate(() => { game.screen = 'title'; game.titleT = titleIntroEnd() + 0.5; });
    await page.waitForTimeout(300);
    const help = await page.evaluate(() => game.titleHelpBox);
    check('縦長: 操作の説明は出していない', help === null);
    const top = await page.evaluate(() => { const L = titleLayout(screenW, screenH); const b = game.buttons.find((x) => x.action === 'guide'); return { logo: L.telop.cy - L.telop.h / 2, btn: b.y + b.h }; });
    check('縦長: ロゴが右上のボタンに重ならない', top.logo >= top.btn, JSON.stringify(top));
    await page.close();
  }

  check('エラーなし', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILED`);
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
