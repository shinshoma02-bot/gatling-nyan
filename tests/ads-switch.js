// 広告の切り替え・報酬の付き方の確認（LevelPlay / AdMob）: node tests/ads-switch.js
// 1) AdMob が無効（既定）の間は、AdMob のプラグインに一度も触らない（起動から表示まで）
// 2) 報酬は「視聴が完了した」時だけ付く（途中で閉じた・準備ができていない時は付かない）
// 3) 本番の ID は testMode が false の時だけ使う（テスト中は Unity 公式のテスト用 ID）
// 4) スイッチを戻す（AdMob を有効・LevelPlay を無効）と、AdMob の経路だけが動く
const path = require('path');
const { chromium } = require('playwright');
const url = 'file://' + path.join(__dirname, '..', 'index.html');
let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`);
  if (!ok) failures++;
}

// アプリ版の偽物。LevelPlay の呼び出しを数える。AdMob は、プラグインに触った回数（取り出し）を数える
function nativeStub() {
  return `
    window.__ad = { mode: 'done', lpInit: 0, lpLoad: 0, lpShow: 0, admobTouched: 0, admobInit: 0, admobShow: 0, lastUnit: null };
    const admobPlugin = {
      initialize: async () => { __ad.admobInit++; },
      prepareRewardVideoAd: async () => {},
      showRewardVideoAd: async () => { __ad.admobShow++; return { type: 'coins', amount: 1 }; },
      requestTrackingAuthorization: async () => {},
    };
    const plugins = {
      Browser: { open: () => {} },
      GameCenter: { signIn: async () => ({ signedIn: false }) },
      LevelPlay: {
        initialize: async () => { __ad.lpInit++; return { sdkVersion: '9.6.1' }; },
        loadRewarded: async (o) => { __ad.lpLoad++; __ad.lastUnit = o.adUnitId; },
        isReady: async () => ({ ready: __ad.mode !== 'notready' }),
        showRewarded: async () => {
          __ad.lpShow++;
          await new Promise((r) => setTimeout(r, 50));
          if (__ad.mode === 'closed') return { shown: true, rewarded: false };   // 途中で閉じた
          return { shown: true, rewarded: true, reward: { name: 'coins', amount: 1 } };
        },
        requestTrackingAuthorization: async () => ({ status: 'authorized' }),
      },
    };
    Object.defineProperty(plugins, 'AdMob', { enumerable: true, get() { __ad.admobTouched++; return admobPlugin; } });
    window.Capacitor = { isNativePlatform: () => true, Plugins: plugins };
  `;
}

async function newPage(browser) {
  const page = await browser.newPage({ viewport: { width: 844, height: 390 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.addInitScript(nativeStub());
  await page.goto(url);
  await page.waitForTimeout(300);
  return { page, errors };
}

// 起動時の処理（ATT → 初期化 → 最初の読み込み）が終わるまで待つ
async function waitLoaded(page) {
  await page.waitForFunction(() => __ad.lpLoad >= 1, null, { timeout: 8000 }).catch(() => {});
}

(async () => {
  const browser = await chromium.launch();

  // ---- 1. AdMob 無効（既定）: 起動から表示まで、AdMob には一度も触らない ----
  {
    const { page, errors } = await newPage(browser);
    await waitLoaded(page);
    const k = await page.evaluate(() => ({ kind: Ads.kind(), admobEnabled: CONFIG.ads.admob.enabled, lpInit: __ad.lpInit, lpLoad: __ad.lpLoad, touched: __ad.admobTouched }));
    check('1. AdMob は無効（設定 admob.enabled=false）で、使うのは LevelPlay', k.kind === 'levelplay' && k.admobEnabled === false, JSON.stringify(k));
    check('1. 起動時: LevelPlay の初期化と読み込みは1回ずつ。AdMob のプラグインには触らない', k.lpInit === 1 && k.lpLoad >= 1 && k.touched === 0, JSON.stringify(k));
    const shown = await page.evaluate(() => Ads.showReward());
    const s = await page.evaluate(() => ({ lpShow: __ad.lpShow, admobShow: __ad.admobShow, touched: __ad.admobTouched }));
    check('1. 表示も LevelPlay で行い、AdMob は一度も触らない', shown === true && s.lpShow === 1 && s.admobShow === 0 && s.touched === 0, JSON.stringify(s));
    check('1: エラーなし', errors.length === 0, errors.join(' | '));
    await page.close();
  }

  // ---- 2. 報酬は視聴完了の時だけ付く ----
  {
    const { page, errors } = await newPage(browser);
    await waitLoaded(page);
    const done = await page.evaluate(() => Ads.showReward());
    check('2. 最後まで見たら true（報酬を付けてよい）', done === true);
    await page.waitForTimeout(50);
    await page.evaluate(() => { __ad.mode = 'closed'; });
    const closed = await page.evaluate(async () => { const b = __ad.lpShow; const r = await Ads.showReward(); return { r, shown: __ad.lpShow - b }; });
    check('2. 途中で閉じたら false（表示はしたが、報酬なし）', closed.r === false && closed.shown === 1, JSON.stringify(closed));
    await page.waitForTimeout(50);
    await page.evaluate(() => { __ad.mode = 'notready'; });
    const nr = await page.evaluate(async () => { const b = __ad.lpShow; const r = await Ads.showReward(); return { r, shown: __ad.lpShow - b }; });
    check('2. 準備ができていない時は表示せず false（報酬なし）', nr.r === false && nr.shown === 0, JSON.stringify(nr));
    await page.evaluate(() => { __ad.mode = 'done'; });
    check('2: エラーなし', errors.length === 0, errors.join(' | '));
    await page.close();
  }

  // ---- 3. 本番の ID は testMode=false の時だけ。テスト中は Unity 公式のテスト用 ID ----
  {
    const { page, errors } = await newPage(browser);
    const ids = await page.evaluate(() => {
      const L = CONFIG.ads.levelplay;
      const saved = L.testMode;
      L.testMode = true;   // 本番の既定は false なので、テスト用の ID を見る時だけ true にする
      const testIds = Ads.levelplayIds();
      L.testMode = false;
      const prodIds = Ads.levelplayIds();
      const prodUnit = Ads.unitId();
      L.testMode = saved;
      return { testIds, prodIds, prodUnit, restored: L.testMode === saved };
    });
    check('3. testMode=false の時、本番の App Key・リワード ID（2a9bca485 / 4t2690s5wjwhiodz）', ids.prodIds.appKey === '2a9bca485' && ids.prodIds.rewardId === '4t2690s5wjwhiodz' && ids.prodUnit === '4t2690s5wjwhiodz', JSON.stringify(ids.prodIds));
    check('3. testMode=true の時、Unity 公式のテスト用 ID（8545d445 / qwouvdrkuwivay5q）。本番を使わない', ids.testIds.appKey === '8545d445' && ids.testIds.rewardId === 'qwouvdrkuwivay5q', JSON.stringify(ids.testIds));
    check('3: エラーなし', errors.length === 0, errors.join(' | '));
    await page.close();
  }

  // ---- 4. スイッチを戻す: AdMob を有効・LevelPlay を無効にすると、AdMob の経路だけが動く ----
  {
    const { page, errors } = await newPage(browser);
    await waitLoaded(page);
    const r = await page.evaluate(async () => {
      CONFIG.ads.levelplay.enabled = false;
      CONFIG.ads.admob.enabled = true;
      Ads.ready = false; Ads.loaded = false; Ads.starting = null;
      const before = { lpShow: __ad.lpShow, lpInit: __ad.lpInit };
      await Ads.start();
      const reward = await Ads.showReward();
      return {
        kind: Ads.kind(), reward, admobInit: __ad.admobInit, admobShow: __ad.admobShow,
        lpShowDelta: __ad.lpShow - before.lpShow, lpInitDelta: __ad.lpInit - before.lpInit,
      };
    });
    check('4. AdMob を有効にすると、AdMob の経路で初期化・表示し、報酬も付く', r.kind === 'admob' && r.reward === true && r.admobInit === 1 && r.admobShow === 1, JSON.stringify(r));
    check('4. その間、LevelPlay は呼ばれない', r.lpShowDelta === 0 && r.lpInitDelta === 0, JSON.stringify(r));
    await page.evaluate(() => { CONFIG.ads.levelplay.enabled = true; CONFIG.ads.admob.enabled = false; });
    check('4: エラーなし', errors.length === 0, errors.join(' | '));
    await page.close();
  }

  await browser.close();
  console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILED`);
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
