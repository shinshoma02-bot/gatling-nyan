// 本番の既定と、同意（LevelPlay の setConsent）の順番の確認: node tests/consent.js
// 1) testMode の既定は false（本番の ID）。開発用の true は、設定を書き換えた時だけ
// 2) 同意は、初期化（initialize）より前に、設定の値のまま渡す（ATT → 同意 → 初期化 → 読み込み）
// 3) 同意の設定が失敗しても、初期化と読み込みは続く（広告は止めない）
const path = require('path');
const { chromium } = require('playwright');
const url = 'file://' + path.join(__dirname, '..', 'index.html');
let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`);
  if (!ok) failures++;
}

// アプリ版の偽物。呼ばれた順番（order）と、渡された値を残す。setConsent を失敗させられる
function nativeStub(throwConsent) {
  return `
    window.__ad = { order: [], init: null, consent: null, load: null };
    const plugins = {
      Browser: { open: () => {} },
      GameCenter: { signIn: async () => ({ signedIn: false }) },
      LevelPlay: {
        requestTrackingAuthorization: async () => { __ad.order.push('track'); return { status: 'authorized' }; },
        setConsent: async (o) => {
          __ad.order.push('consent');
          if (${throwConsent ? 'true' : 'false'}) throw new Error('consent failed (test)');
          __ad.consent = o;
        },
        initialize: async (o) => { __ad.order.push('init'); __ad.init = o; return { sdkVersion: '9.6.1' }; },
        loadRewarded: async (o) => { __ad.order.push('load'); __ad.load = o; },
        isReady: async () => ({ ready: true }),
        showRewarded: async () => ({ shown: true, rewarded: true, reward: { name: 'coins', amount: 1 } }),
      },
    };
    window.Capacitor = { isNativePlatform: () => true, Plugins: plugins };
  `;
}

async function openWith(browser, throwConsent) {
  const page = await browser.newPage({ viewport: { width: 844, height: 390 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await page.addInitScript(nativeStub(throwConsent));
  await page.goto(url);
  await page.waitForFunction(() => window.__ad && window.__ad.load, null, { timeout: 8000 }).catch(() => {});
  return { page, errors };
}

(async () => {
  const browser = await chromium.launch();

  // ---- 1. 本番の既定 ----
  {
    const { page, errors } = await openWith(browser, false);
    const d = await page.evaluate(() => ({ testMode: CONFIG.ads.levelplay.testMode, ids: Ads.levelplayIds() }));
    check('1. testMode の既定は false（本番）', d.testMode === false, JSON.stringify(d));
    check('1. 既定では、本番の App Key・リワード ID を使う', d.ids.appKey === '2a9bca485' && d.ids.rewardId === '4t2690s5wjwhiodz', JSON.stringify(d.ids));
    check('1: エラーなし', errors.length === 0, errors.join(' | '));
    await page.close();
  }

  // ---- 2. 同意は初期化の前に、設定の値のまま渡す ----
  {
    const { page, errors } = await openWith(browser, false);
    const r = await page.evaluate(() => ({ order: __ad.order.slice(), consent: __ad.consent, init: __ad.init }));
    const iConsent = r.order.indexOf('consent');
    const iInit = r.order.indexOf('init');
    const iTrack = r.order.indexOf('track');
    check('2. 同意は初期化より前（track → consent → init → load）', iTrack >= 0 && iConsent > iTrack && iInit > iConsent && r.order.indexOf('load') > iInit, r.order.join('>'));
    check('2. 同意の値は設定のまま（gdprConsent=false・ccpaDoNotSell=false・coppa=false）', JSON.stringify(r.consent) === JSON.stringify({ gdprConsent: false, ccpaDoNotSell: false, coppa: false }), JSON.stringify(r.consent));
    check('2. 初期化の App Key は本番', r.init && r.init.appKey === '2a9bca485', JSON.stringify(r.init));
    check('2: エラーなし', errors.length === 0, errors.join(' | '));
    await page.close();
  }

  // ---- 3. 同意の設定が失敗しても、初期化と読み込みは続く ----
  {
    const { page, errors } = await openWith(browser, true);
    const r = await page.evaluate(() => ({ order: __ad.order.slice(), init: __ad.init }));
    check('3. setConsent が失敗しても、初期化と読み込みは行う', r.order.includes('init') && r.order.includes('load'), r.order.join('>'));
    check('3: エラーなし（ゲームは止まらない）', errors.length === 0, errors.join(' | '));
    await page.close();
  }

  await browser.close();
  console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILED`);
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
