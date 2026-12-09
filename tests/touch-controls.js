// タッチ操作の確認: node tests/touch-controls.js
// 指で触った時の反応を、Chromium のタッチ入力で確かめる。実機に近づけるため、
// 安全領域（ノッチ・ホームバー）の分だけキャンバスを縮めて、描いてある位置を押す。
//  - ポーズボタン: どの操作方式でも押せる
//  - 発射（方式2: 1本＋発射ボタン）・右スティック（方式1）: 描いてある位置を押すと反応する
//  - 終わりの画面（敗北・クリア）: ボタンが画面の中にあり、タイトルへ戻れる
const path = require('path');
const { chromium } = require('playwright');
const url = 'file://' + path.join(__dirname, '..', 'index.html');
let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`);
  if (!ok) failures++;
}
const touch = (cdp, type, x, y) =>
  cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });

// 画面を開く。insetL・insetR・insetB は安全領域の大きさ（CSS px）。キャンバスを、その分だけ縮める
async function open(browser, w, h, { insetL = 0, insetR = 0, insetB = 0 } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await page.goto(url);
  await page.waitForTimeout(300);
  if (insetL || insetR || insetB) {
    await page.addStyleTag({ content: `canvas{left:${insetL}px !important;top:0 !important;width:${w - insetL - insetR}px !important;height:${h - insetB}px !important}` });
    await page.evaluate(() => window.dispatchEvent(new Event('resize')));
  }
  return { ctx, page, cdp };
}
const errors = [];

(async () => {
  const browser = await chromium.launch();

  // ---- 1. プレイ中: ポーズボタンと発射ボタン（描いてある位置を、指で押す） ----
  const cases = [
    { name: '標準（縦）', w: 390, h: 844, insets: {} },
    { name: '横長・ノッチ左 59px・ホームバー 21px', w: 844, h: 390, insets: { insetL: 59, insetB: 21 } },
    { name: '横長・ノッチ左 59px・右 21px（最悪）', w: 844, h: 390, insets: { insetL: 59, insetR: 21, insetB: 21 } },
  ];
  for (const c of cases) {
    for (const size of ['small', 'mid', 'large']) {
      for (const mode of ['auto', 'twin', 'full']) {
        const { ctx, page, cdp } = await open(browser, c.w, c.h, c.insets);
        await page.evaluate((o) => { game.start(); input.setMode(o.mode); input.setSize(o.size); }, { mode, size });
        await page.waitForTimeout(150);
        const d = await page.evaluate(() => {
          const r = document.getElementById('game').getBoundingClientRect();
          const pb = game.buttons.find((b) => b.action === 'pause');
          return {
            left: r.left, top: r.top,
            pause: pb ? [pb.x + pb.w / 2, pb.y + pb.h / 2] : null,
            fire: input.layout(screenW, screenH).right,
          };
        });
        // ポーズ（どの方式でも）
        if (d.pause) {
          await touch(cdp, 'touchStart', d.left + d.pause[0], d.top + d.pause[1]);
          await touch(cdp, 'touchEnd');
          await page.waitForTimeout(50);
          const paused = await page.evaluate(() => game.screen === 'pause');
          check(`${c.name} ${size} ${mode}: ポーズボタンを指で押すと、ポーズになる`, paused);
        } else {
          check(`${c.name} ${size} ${mode}: ポーズボタンが出ている`, false);
        }
        // 発射（方式2: 発射ボタン）・右スティック（方式1）を、描いてある位置で押す
        if (mode !== 'full') {
          await page.evaluate(() => { game.screen = 'play'; });
          await page.waitForTimeout(50);
          await touch(cdp, 'touchStart', d.left + d.fire.x, d.top + d.fire.y);
          await page.waitForTimeout(50);
          const held = await page.evaluate((m) => (m === 'auto' ? input.fireBtn !== null : input.stickR !== null), mode);
          await touch(cdp, 'touchEnd');
          check(`${c.name} ${size} ${mode}: ${mode === 'auto' ? '発射ボタン' : '右スティック'}を指で押すと、反応する`, held);
        }
        await ctx.close();
      }
    }
  }

  // ---- 2. 終わりの画面: ボタンは画面の中に出て、指で押すとタイトルへ戻る（敗北・クリア） ----
  const screens = [[844, 390], [956, 440], [1024, 600], [390, 844]];
  for (const [w, h] of screens) for (const kind of ['over', 'clear']) {
    const { ctx, page, cdp } = await open(browser, w, h);
    await page.evaluate((k) => {
      game.start();
      if (k === 'clear') { game.time = 599.9; game.player.gatling.update = () => {}; game.enemies.timer = 1e9; game.player.hp = 1e9; game.simulate(0.2); }
      else endRun('over');
      game.endAt = performance.now() - 60000;   // ボタンをすぐ出す（数え上げを飛ばす）
    }, kind);
    await page.waitForTimeout(200);
    const info = await page.evaluate(() => ({ screen: game.screen, W: screenW, H: screenH, buttons: game.buttons.map((b) => ({ a: b.action, x: b.x, y: b.y, w: b.w, h: b.h })) }));
    const inside = (b) => b.x >= 0 && b.y >= 0 && b.x + b.w <= info.W && b.y + b.h <= info.H;
    const title = info.buttons.find((b) => b.a === 'title');
    check(`${w}x${h} ${kind}: タイトルへ戻るボタンが出ている`, !!title && info.screen === kind, info.buttons.map((b) => b.a).join(','));
    check(`${w}x${h} ${kind}: ボタンが全部、画面の中に収まる`, info.buttons.every(inside), info.buttons.filter((b) => !inside(b)).map((b) => b.a).join(','));
    if (title) {
      const cv = await page.evaluate(() => { const r = document.getElementById('game').getBoundingClientRect(); return [r.left, r.top]; });
      await touch(cdp, 'touchStart', cv[0] + title.x + title.w / 2, cv[1] + title.y + title.h / 2);
      await touch(cdp, 'touchEnd');
      await page.waitForTimeout(80);
      check(`${w}x${h} ${kind}: タイトルへ指で戻れる`, (await page.evaluate(() => game.screen)) === 'title');
    }
    await ctx.close();
  }

  check('エラーなし', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILED`);
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
