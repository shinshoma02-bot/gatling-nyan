// 実機に近い条件の確認: node tests/device-touch.js
// iPhone の横長に近い: 956×440 の CSS px、DPR 3、キャンバスは左右に黒帯（安全領域）がついた状態。
// 描いてある場所（見えている場所）を指で押して、タイトルの設定・ガイド、プレイ中のポーズ、
// 終わりの画面（敗北・クリア）のボタンが反応すること。終わりの画面の文字が重ならないこと。
const path = require('path');
const { chromium } = require('playwright');
const url = 'file://' + path.join(__dirname, '..', 'index.html');
let failures = 0;
const errors = [];
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`);
  if (!ok) failures++;
}
const touch = (cdp, type, x, y) =>
  cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });

// 押すべき場所: 画面に描かれている位置（ボタンの座標を、描いたキャンバスの大きさに換算した位置）
async function tapDrawn(page, cdp, action) {
  const p = await page.evaluate((a) => {
    const c = document.getElementById('game');
    const r = c.getBoundingClientRect();
    const b = game.buttons.find((x) => x.action === a);
    if (!b) return null;
    const bufW = c.width / (window.devicePixelRatio > 2 ? 2 : (window.devicePixelRatio || 1));
    const bufH = c.height / (window.devicePixelRatio > 2 ? 2 : (window.devicePixelRatio || 1));
    const sx = r.width / bufW;
    const sy = r.height / bufH;
    return { x: r.left + (b.x + b.w / 2) * sx, y: r.top + (b.y + b.h / 2) * sy };
  }, action);
  if (!p) return false;
  await touch(cdp, 'touchStart', p.x, p.y);
  await touch(cdp, 'touchEnd');
  await page.waitForTimeout(120);
  return true;
}

async function open(browser, { letterbox }) {
  const ctx = await browser.newContext({ viewport: { width: 956, height: 440 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await page.goto(url);
  await page.waitForTimeout(400);
  if (letterbox) {
    // 黒帯つき表示に変える（resize のイベントは送らない。iOS で、後から大きさが決まる時の再現）
    await page.addStyleTag({ content: 'canvas{left:68px !important;top:0 !important;width:820px !important;height:440px !important}' });
    await page.waitForTimeout(200);   // 数フレーム待つ（毎フレームの同期で、大きさを合わせる）
  }
  await page.evaluate(() => { game.screen = 'title'; game.titleT = titleIntroEnd() + 0.5; });
  await page.waitForTimeout(250);
  return { ctx, page, cdp };
}

(async () => {
  const browser = await chromium.launch();
  for (const letterbox of [false, true]) {
    const tag = letterbox ? '黒帯つき' : '全画面';
    // ---- タイトル: 設定・ガイド ----
    {
      const { ctx, page, cdp } = await open(browser, { letterbox });
      await tapDrawn(page, cdp, 'settings');
      check(`${tag} タイトル: 右上の「設定」で設定が開く`, (await page.evaluate(() => game.screen)) === 'settings', await page.evaluate(() => game.screen));
      await page.evaluate(() => { game.screen = 'title'; game.titleT = titleIntroEnd() + 0.5; });
      await page.waitForTimeout(250);
      await tapDrawn(page, cdp, 'guide');
      check(`${tag} タイトル: 「ガイド」でガイドが開く`, (await page.evaluate(() => game.screen)) === 'guide', await page.evaluate(() => game.screen));
      await ctx.close();
    }
    // ---- プレイ中: ポーズ ----
    {
      const { ctx, page, cdp } = await open(browser, { letterbox });
      await page.evaluate(() => { game.start(); });
      await page.waitForTimeout(250);
      await tapDrawn(page, cdp, 'pause');
      check(`${tag} プレイ中: ポーズボタンでポーズが開く`, (await page.evaluate(() => game.screen)) === 'pause', await page.evaluate(() => game.screen));
      await ctx.close();
    }
    // ---- 終わりの画面（敗北・クリア）: タイトルへ戻る ----
    for (const kind of ['over', 'clear']) {
      const { ctx, page, cdp } = await open(browser, { letterbox });
      await page.evaluate((k) => {
        game.start();
        if (k === 'clear') { game.time = 599.9; game.player.gatling.update = () => {}; game.enemies.timer = 1e9; game.player.hp = 1e9; game.simulate(0.2); }
        else endRun('over');
        game.endAt = performance.now() - 60000;
      }, kind);
      await page.waitForTimeout(250);
      const target = kind === 'clear' ? 'title' : 'title';
      await tapDrawn(page, cdp, target);
      check(`${tag} ${kind}: 終わりの画面からタイトルへ戻れる`, (await page.evaluate(() => game.screen)) === 'title', await page.evaluate(() => game.screen));
      await ctx.close();
    }
  }

  // ---- 終わりの画面の文字が重ならない（列の計算を、いろいろな画面の大きさで確かめる） ----
  const { ctx, page } = await open(browser, { letterbox: false });
  const sizes = [[956, 440], [844, 390], [1024, 600], [390, 844], [667, 375]];
  const res = await page.evaluate((sizes) => {
    const out = [];
    for (const [w, h] of sizes) for (const cleared of [false, true]) for (const rec of [false, true]) for (const corner of [false, true]) {
      const btnCount = cleared ? 2 : 3;
      const btnBlock = w <= h ? btnCount * 62 - 14 : 48;
      const L = endColumn(w, h, cleared, rec, corner, btnBlock);
      const rows = ['head', 'line', 'scoreLbl', 'score', 'statLbl', 'statVal', 'tier', 'rec', 'info'];
      let bad = null;
      for (let i = 0; i + 1 < rows.length; i++) {
        const a = L[rows[i]];
        const b = L[rows[i + 1]];
        // 各行の文字の高さ（大きさ×1.25）が、次の行の上に入らない（同じ列は、ずらした位置の行だけ見る）
        if (rows[i] === 'statLbl' || rows[i] === 'statVal' || rows[i] === 'rec' || rows[i] === 'info' || rows[i] === 'tier' || rows[i] === 'score' || rows[i] === 'scoreLbl' || rows[i] === 'line' || rows[i] === 'head') {
          if (a.y + a.font * 1.25 > b.y + 0.01) { bad = `${rows[i]}→${rows[i + 1]}`; break; }
        }
      }
      const last = L.info;
      const btnTop = L.endY + 16;
      const btnBottom = btnTop + (w <= h ? btnCount * 62 - 14 : 48);
      if (!bad && btnBottom > h) bad = 'ボタンが画面の外';
      out.push({ size: `${w}x${h}`, cleared, rec, corner, bad });
    }
    return out;
  }, sizes);
  const problems = res.filter((r) => r.bad);
  check('終わりの画面: どの大きさでも文字が重ならず、ボタンが画面に入る', problems.length === 0, problems.map((p) => `${p.size} ${p.cleared ? 'clear' : 'over'} ${p.rec ? '新記録' : ''} → ${p.bad}`).join(' / '));
  // 見て確かめるための画面（956×440、DPR 3）
  await page.evaluate(() => { game.start(); game.time = 212; game.enemies.kills = 16; game.score = () => 169; game.newRecord = true; endRun('over'); game.earned = 9; game.endAt = performance.now() - 60000; });
  await page.waitForTimeout(250);
  await page.screenshot({ path: process.env.SHOT_OUT || '/tmp/device-result-over.png' });
  await ctx.close();

  check('エラーなし', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILED`);
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
