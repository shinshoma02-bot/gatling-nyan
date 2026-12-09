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
    check(`${tag}: 操作の説明の箱がある`, !!box.help);
    if (box.help) {
      const hb = box.help;
      const hit = box.buttons.filter((b) => overlap(hb, b)).map((b) => b.a);
      check(`${tag}: 操作の説明が、どのボタンにも重ならない`, hit.length === 0, hit.join(','));
      check(`${tag}: 操作の説明が、画面の中に収まる`, hb.x >= 0 && hb.y >= 0 && hb.x + hb.w <= box.W && hb.y + hb.h <= box.H, JSON.stringify(hb));
    }
    // タイトルロゴ: 装飾の左右端が、画面の中に収まる（弾みの大きさを含めても）。切り口は薄くして、硬く切れて見えないこと
    // 画面で読み込みが済んでから見る（絵が読めていないと、薄くする処理は動かない）
    await page.waitForFunction(() => TITLE_IMAGES.telop.complete && TITLE_IMAGES.telop.naturalWidth > 0);
    const telop = await page.evaluate(() => {
      const L = titleLayout(screenW, screenH);
      const src = telopSource();
      return {
        cx: L.telop.cx, tw: L.telop.w, W: screenW, scaleMax: 1 + CONFIG.title.bounceScale + 0.12,
        softened: src !== TITLE_IMAGES.telop,
      };
    });
    const halfW = (telop.tw * telop.scaleMax) / 2;
    check(`${tag}: タイトルロゴの装飾（弾みを含む）が、画面の左右の内側に収まる`, telop.cx - halfW >= 0 && telop.cx + halfW <= telop.W, `${Math.round(telop.cx - halfW)}..${Math.round(telop.cx + halfW)} / ${telop.W}`);
    check(`${tag}: ロゴの左右の端を、やわらかく薄くした絵で描いている`, telop.softened);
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
    check('縦長: 操作の説明は下の端の並び（横長の箱は出さない）', help === null);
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
