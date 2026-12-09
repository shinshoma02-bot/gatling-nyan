// クレジット・お問い合わせ: node tests/credit.js
// 設定トップの項目・開くと3点（製作・音楽・お問い合わせ）・メールは mailto:・配置は画面の中・既存の項目は残る
const path = require('path');
const { chromium } = require('playwright');
const url = 'file://' + path.join(__dirname, '..', 'index.html');
let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`);
  if (!ok) failures++;
}

// アプリ版の偽物（広告のプラグインがある時も、設定の配置が崩れないことを見る）
const nativeStub = `
  window.Capacitor = { isNativePlatform: () => true, Plugins: {
    Browser: { open: () => {} },
    GameCenter: { signIn: async () => ({ signedIn: false }) },
    AdMob: { initialize: async () => {}, prepareRewardVideoAd: async () => ({}), showRewardVideoAd: async () => ({}), requestTrackingAuthorization: async () => {} },
  } };`;

(async () => {
  const browser = await chromium.launch();
  const errors = [];

  // ---- 1. Web版 / 844x390 ----
  for (const [w, h, init, tag] of [[844, 390, null, 'Web 844x390'], [956, 440, null, 'Web 956x440'], [844, 390, nativeStub, 'アプリ 844x390']]) {
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    page.on('pageerror', (e) => errors.push(tag + ' pageerror: ' + e.message));
    if (init) await page.addInitScript(init);
    await page.goto(url);
    await page.waitForTimeout(300);
    await page.evaluate(() => { openSettings('title'); });
    await page.waitForTimeout(120);
    const top = await page.evaluate(() => ({ buttons: game.buttons.map((b) => ({ a: b.action, l: b.label, x: b.x, y: b.y, w: b.w, h: b.h })), H: screenH, W: screenW }));
    const row = top.buttons.find((b) => b.a === 'settingsPage:credit');
    check(`${tag}: 設定トップに「クレジット・お問い合わせ」がある`, !!row && row.l === 'クレジット・お問い合わせ', row ? row.l : 'なし');
    const items = top.buttons.filter((b) => b.a.startsWith('settingsPage:'));
    check(`${tag}: 既存の項目（操作方法・音・BGM・ボタン）も残っている`, ['settingsPage:control', 'settingsPage:sound', 'settingsPage:buttons'].every((a) => items.some((b) => b.a === a)));
    const bottom = Math.max(...top.buttons.map((b) => b.y + b.h));
    check(`${tag}: 設定トップの項目が画面の中に収まる`, bottom <= top.H - 4 && top.buttons.every((b) => b.y >= 0), `bottom=${Math.round(bottom)} H=${top.H}`);
    // 項目どうしが重ならない
    let overlap = 0;
    const bs = top.buttons.filter((b) => b.a.startsWith('settingsPage:') || b.a === 'adsRemove');
    for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) {
      const p = bs[i], q = bs[j];
      if (p.y < q.y + q.h && q.y < p.y + p.h) overlap++;
    }
    check(`${tag}: 設定トップの項目どうしが重ならない`, overlap === 0, `重なり ${overlap}`);

    // 押して開く（本当にクリック）
    const pt = await page.evaluate((a) => {
      const b = game.buttons.find((x) => x.action === a);
      const c = document.getElementById('game').getBoundingClientRect();
      return { x: c.left + b.x + b.w / 2, y: c.top + b.y + b.h / 2 };
    }, 'settingsPage:credit');
    await page.mouse.click(pt.x, pt.y);
    await page.waitForTimeout(120);
    const cr = await page.evaluate(() => ({ screen: game.screen, page: game.settingsPage, btns: game.buttons.map((b) => b.action) }));
    check(`${tag}: 押すと、クレジットの画面が開く`, cr.screen === 'settings' && cr.page === 'credit', JSON.stringify({ s: cr.screen, p: cr.page }));
    check(`${tag}: お問い合わせのボタンがある`, cr.btns.includes('contactMail'));
    check(`${tag}: もどるボタンがある`, cr.btns.includes('settingsBack'));

    // 表示の文字（CONFIG と一致）
    const cfg = await page.evaluate(() => CONFIG.credit);
    check(`${tag}: 製作はワドメ堂、音楽はMusMus、お問い合わせは info@wadome-do.com`, cfg.maker === 'ワドメ堂' && cfg.music === 'MusMus' && cfg.contact === 'info@wadome-do.com', JSON.stringify(cfg));

    // メールは mailto: へ（押すと、開く先を受け取る）
    const mailUrl = await page.evaluate(() => mailtoUrl(CONFIG.credit.contact));
    check(`${tag}: メールは mailto:info@wadome-do.com`, mailUrl === 'mailto:info@wadome-do.com', mailUrl);
    await page.evaluate(() => { window.__mail = []; openMail = (addr) => { window.__mail.push(addr); }; });
    const mb = await page.evaluate(() => {
      const b = game.buttons.find((x) => x.action === 'contactMail');
      const c = document.getElementById('game').getBoundingClientRect();
      return { x: c.left + b.x + b.w / 2, y: c.top + b.y + b.h / 2 };
    });
    await page.mouse.click(mb.x, mb.y);
    await page.waitForTimeout(80);
    const sent = await page.evaluate(() => window.__mail);
    check(`${tag}: お問い合わせを押すと、メールの宛先（info@wadome-do.com）が開く`, sent.length === 1 && sent[0] === 'info@wadome-do.com', JSON.stringify(sent));

    // もどる: 設定のトップへ戻る（既存の仕組みと同じ）
    await page.evaluate(() => doAction('settingsBack'));
    await page.waitForTimeout(60);
    check(`${tag}: もどるで、設定のトップへ戻る`, (await page.evaluate(() => game.settingsPage)) === 'top');
    await page.close();
  }

  // ---- 2. ポーズから開いても、同じ項目がある（もどり先はポーズ） ----
  {
    const page = await browser.newPage({ viewport: { width: 844, height: 390 } });
    page.on('pageerror', (e) => errors.push('pause pageerror: ' + e.message));
    await page.goto(url);
    await page.waitForTimeout(300);
    await page.evaluate(() => { game.start(); game.frozen = true; pauseRun(); openSettings('pause'); });
    await page.waitForTimeout(120);
    const has = await page.evaluate(() => game.buttons.some((b) => b.action === 'settingsPage:credit'));
    check('ポーズの設定にも、クレジット・お問い合わせがある', has);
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
