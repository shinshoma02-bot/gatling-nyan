// 広告の診断表示の確認: node tests/ads-diag.js
// アプリ版の偽物（LevelPlay）で、1) 初期化の失敗・読み込みのエラーが（コードとメッセージで）残る
// 2) 直前のリワードの理由が残る（未読込・準備できず・表示エラー）3) LevelPlay の通知（失敗）が残る
// 4) 表示の文字はアプリ版だけ・設定 show=false では出ない 5) 診断のせいでエラーが出ない
const path = require('path');
const { chromium } = require('playwright');
const url = 'file://' + path.join(__dirname, '..', 'index.html');
let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`);
  if (!ok) failures++;
}

// アプリ版の偽物。opts で、初期化・読み込み・準備の状態を変えられる
function nativeStub(opts) {
  return `
    window.__ad = { listeners: {} };
    window.Capacitor = {
      isNativePlatform: () => true,
      Plugins: {
        Browser: { open: () => {} },
        GameCenter: { signIn: async () => ({ signedIn: false }) },
        LevelPlay: {
          requestTrackingAuthorization: async () => ({ status: 'authorized' }),
          setConsent: async () => {},
          addListener: async (name, fn) => { __ad.listeners[name] = fn; return { remove() {} }; },
          initialize: async () => {
            if (${opts.initFail ? 'true' : 'false'}) throw { code: 1001, message: 'init failed (test)' };
            return { sdkVersion: '9.6.1' };
          },
          loadRewarded: async () => {
            if (${opts.loadFail ? 'true' : 'false'}) throw { code: 509, message: 'No fill (test)' };
          },
          isReady: async () => ({ ready: ${opts.ready ? 'true' : 'false'} }),
          showRewarded: async () => ({ shown: false, rewarded: false, error: { code: -1, message: 'Ad not ready' } }),
        },
      },
    };
  `;
}

async function open(browser, init) {
  const page = await browser.newPage({ viewport: { width: 844, height: 390 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  if (init) await page.addInitScript(init);
  await page.goto(url);
  await page.waitForTimeout(300);
  return { page, errors };
}

(async () => {
  const browser = await chromium.launch();

  // ---- 1. 読み込みが失敗する（LevelPlay の loadRewarded がエラー） ----
  {
    const { page, errors } = await open(browser, nativeStub({ loadFail: true, ready: false }));
    await page.evaluate(() => Ads.start());
    // 提出用の既定は show=false（画面に出ない）。行の中身は、show=true にした時の文字で確かめる
    const d = await page.evaluate(() => { const was = CONFIG.ads.diag.show; CONFIG.ads.diag.show = true; const lines = Ads.diagLines(); CONFIG.ads.diag.show = was; return { diag: Ads.diag, lines, got: null }; });
    check('1. 初期化は成功として残る（ATT・SDK の版）', d.diag.init === 'OK' && d.diag.att === 'authorized' && d.diag.sdk === '9.6.1', JSON.stringify(d.diag));
    check('1. 読み込みのエラーは、コードとメッセージで残る', d.diag.err.some((s) => s.includes('読込') && s.includes('509') && s.includes('No fill')), JSON.stringify(d.diag.err));
    check('1. 診断の文字に、エラーの行が出る', d.lines.some((s) => s.startsWith('エラー ') && s.includes('509')), JSON.stringify(d.lines));
    const shown = await page.evaluate(() => Ads.showReward());
    const last = await page.evaluate(() => Ads.diag.last);
    check('1. 読めていない時は報酬なし・直前の理由は「未読込」', shown === false && last.startsWith('未読込'), `${shown} / ${last}`);
    check('1: エラーなし（ゲームは止まらない）', errors.length === 0, errors.join(' | '));
    await page.close();
  }

  // ---- 2. 初期化が失敗する ----
  {
    const { page, errors } = await open(browser, nativeStub({ initFail: true, ready: false }));
    await page.evaluate(() => Ads.start());
    const d = await page.evaluate(() => Ads.diag);
    check('2. 初期化の失敗は NG と、コード・メッセージで残る', d.init === 'NG' && d.err.some((s) => s.includes('初期化') && s.includes('1001') && s.includes('init failed')), JSON.stringify(d));
    check('2: エラーなし', errors.length === 0, errors.join(' | '));
    await page.close();
  }

  // ---- 3. 準備はできているが、表示でエラーが返る ----
  {
    const { page, errors } = await open(browser, nativeStub({ ready: true }));
    await page.evaluate(() => Ads.start());
    const shown = await page.evaluate(() => Ads.showReward());
    const d = await page.evaluate(() => Ads.diag);
    check('3. 表示のエラーは「表示エラー」と残る', shown === false && d.last === '表示エラー', `${shown} / ${d.last}`);
    check('3. 表示のエラーのコード（-1）とメッセージが残る', d.err.some((s) => s.includes('表示') && s.includes('-1') && s.includes('Ad not ready')), JSON.stringify(d.err));
    check('3: エラーなし', errors.length === 0, errors.join(' | '));
    await page.close();
  }

  // ---- 4. LevelPlay の通知（読み込み失敗・読み込み完了）が残る ----
  {
    const { page, errors } = await open(browser, nativeStub({ ready: false }));
    await page.evaluate(() => Ads.start());
    await page.evaluate(() => {
      __ad.listeners.loadFailed({ format: 'rewarded', adUnitId: 'x', error: { code: 509, message: 'No fill (event)' } });
      __ad.listeners.loaded({ format: 'rewarded', adUnitId: 'x' });
    });
    const d = await page.evaluate(() => Ads.diag);
    check('4. 通知の読み込み失敗は、エラーとして残る', d.err.some((s) => s.includes('loadFailed') && s.includes('509')), JSON.stringify(d.err));
    check('4. 通知の読み込み完了は、通知として残る', d.ev.includes('loaded'), JSON.stringify(d.ev));
    check('4: エラーなし', errors.length === 0, errors.join(' | '));
    await page.close();
  }

  // ---- 5. 表示の切り替え: アプリ版だけ出る・設定で消せる ----
  {
    const { page } = await open(browser, nativeStub({ ready: false }));
    await page.evaluate(() => Ads.start());
    // 提出用の既定は show=false: 画面に診断の行は出ない
    const dflt = await page.evaluate(() => ({ show: CONFIG.ads.diag.show, n: Ads.diagLines().length }));
    check('5. 提出用の既定（show=false）では、診断の行は出ない', dflt.show === false && dflt.n === 0, JSON.stringify(dflt));
    const on = await page.evaluate(() => { CONFIG.ads.diag.show = true; const n = Ads.diagLines().length; CONFIG.ads.diag.show = false; return n; });
    check('5. 設定 show=true にすると、診断の行が出る（機能は残す）', on >= 2, String(on));
    const off = await page.evaluate(() => { CONFIG.ads.diag.show = false; return Ads.diagLines().length; });
    check('5. 設定 show=false では、診断の行は出ない', off === 0, String(off));
    await page.close();
  }
  {
    const { page, errors } = await open(browser, null);
    const web = await page.evaluate(() => Ads.diagLines().length);
    check('5. Web版では、診断の行は出ない', web === 0, String(web));
    await page.waitForTimeout(120);
    check('5: Web版でエラーなし', errors.length === 0, errors.join(' | '));
    await page.close();
  }

  await browser.close();
  console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILED`);
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
