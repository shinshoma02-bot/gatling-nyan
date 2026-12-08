// 広告（リワード・おやつ2倍）の確認: node tests/ads.js
// Web版では何も出ないこと。アプリ版（AdMob の偽物を入れて）では、報酬で2倍・失敗では増えない・二重に付かない・広告を消したら出ない。
const path = require('path');
const { chromium } = require('playwright');
const url = 'file://' + path.join(__dirname, '..', 'index.html');
let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`);
  if (!ok) failures++;
}

// アプリ版の偽物（AdMob プラグイン）。呼ばれた回数を window.__ad に残す
function nativeStub() {
  return `
    window.__ad = { prepared: 0, shown: 0, track: 0, rewardFail: false };
    window.Capacitor = {
      isNativePlatform: () => true,
      Plugins: {
        Browser: { open: () => {} },
        GameCenter: { signIn: async () => ({ signedIn: false }) },
        AdMob: {
          initialize: async () => {},
          prepareRewardVideoAd: async () => { __ad.prepared++; return { adUnitId: 'test' }; },
          showRewardVideoAd: async () => {
            __ad.shown++;
            await new Promise((r) => setTimeout(r, 150));   // 広告を見ている間（二重に押せるように少し待つ）
            if (__ad.rewardFail) throw new Error('closed early');
            return { type: 'coins', amount: 1 };
          },
          requestTrackingAuthorization: async () => { __ad.track++; },
        },
      },
    };
  `;
}

async function open(browser, init) {
  const page = await browser.newPage({ viewport: { width: 844, height: 390 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) errors.push('console: ' + m.text()); });
  if (init) await page.addInitScript(init);
  await page.goto(url);
  await page.waitForTimeout(300);
  return { page, errors };
}

// 1回のランを終わらせて、結果の画面にする（おやつポイントは、ここで一度だけ付く）
async function endResult(page) {
  await page.evaluate(() => {
    game.start();
    game.frozen = true;
    game.enemies.timer = 1e9;
    game.totalXp = 50;
    endRun('over');
    game.endAt -= 1e6;   // 数え終わって、ボタンが出ている状態にする
  });
  await page.waitForTimeout(150);
}

(async () => {
  const browser = await chromium.launch();

  // ---- 1. Web版: 広告のボタンは出ない・何も起きない ----
  {
    const { page, errors } = await open(browser, null);
    await endResult(page);
    const web = await page.evaluate(() => ({
      avail: Ads.available(game.save),
      btn: game.buttons.some((b) => b.action === 'adDouble'),
      earned: game.earned,
      points: game.save.points,
    }));
    check('Web版: 広告が使えない', web.avail === false);
    check('Web版: おやつ2倍のボタンを出さない', web.btn === false);
    await page.evaluate(() => doAction('adDouble'));
    await page.waitForTimeout(80);
    const after = await page.evaluate(() => ({ points: game.save.points, earned: game.earned, doubled: game.doubled }));
    check('Web版: 押しても何も増えない', after.points === web.points && after.earned === web.earned && after.doubled === false, JSON.stringify(after));
    check('Web版: エラーなし', errors.length === 0, errors.join(' | '));
    await page.close();
  }

  // ---- 2. アプリ版: 報酬で2倍。二重に押しても1回だけ。保存される ----
  {
    const { page, errors } = await open(browser, nativeStub());
    await page.waitForTimeout(100);
    const init = await page.evaluate(() => ({ prepared: __ad.prepared, track: __ad.track }));
    check('アプリ版: 起動時に広告を初期化して、最初の広告を読む', init.prepared >= 1, JSON.stringify(init));
    await endResult(page);
    const r0 = await page.evaluate(() => ({ points: game.save.points, earned: game.earned, btn: game.buttons.find((b) => b.action === 'adDouble') || null }));
    check('アプリ版: 結果でおやつ2倍のボタンが出る', r0.btn !== null && r0.earned === 50, JSON.stringify({ earned: r0.earned, btn: r0.btn && r0.btn.label }));
    check('アプリ版: 結果の時点では、まだ2倍になっていない（1回分）', r0.points === 50, `points=${r0.points}`);
    // 二重に押す（広告が出ている間にもう一度押しても、付くのは1回だけ）
    await page.evaluate(() => { doAction('adDouble'); doAction('adDouble'); });
    await page.waitForTimeout(400);
    const r1 = await page.evaluate(() => ({ points: game.save.points, earned: game.earned, doubled: game.doubled, shown: __ad.shown, stored: JSON.parse(localStorage.getItem(CONFIG.saveKey)).points }));
    check('報酬をもらうと、このランのおやつポイントが2倍になる（50 → 100）', r1.points === 100 && r1.earned === 100 && r1.doubled === true, JSON.stringify(r1));
    check('二重に押しても、広告は1回・ポイントは1回分だけ付く', r1.shown === 1 && r1.points === 100, `shown=${r1.shown}`);
    check('2倍の結果は保存される', r1.stored === 100, `stored=${r1.stored}`);
    const r1b = await page.evaluate(() => game.buttons.some((b) => b.action === 'adDouble'));
    check('2倍にした後は、ボタンを出さない', r1b === false);
    await page.reload();
    await page.waitForTimeout(300);
    const saved = await page.evaluate(() => game.save.points);
    check('再読み込み後も、ポイントは100のまま（二重に付かない）', saved === 100, `points=${saved}`);
    check('アプリ版: エラーなし', errors.length === 0, errors.join(' | '));
    await page.close();
  }

  // ---- 3. アプリ版: 広告が途中で閉じられたら、増えない（ボタンは残る） ----
  {
    const { page, errors } = await open(browser, nativeStub());
    await page.waitForTimeout(100);
    await page.evaluate(() => { __ad.rewardFail = true; });
    await endResult(page);
    await page.evaluate(() => doAction('adDouble'));
    await page.waitForTimeout(400);
    const f = await page.evaluate(() => ({ points: game.save.points, doubled: game.doubled, btn: game.buttons.some((b) => b.action === 'adDouble') }));
    check('途中で閉じた・失敗したら、ポイントは増えない', f.points === 50 && f.doubled === false, JSON.stringify(f));
    check('失敗のあとも、ボタンは残る（もう一度見られる）', f.btn === true);
    check('アプリ版（失敗）: エラーなし', errors.length === 0, errors.join(' | '));
    await page.close();
  }

  // ---- 4. アプリ版・広告を消した（買った）: 広告のボタンは出ない ----
  {
    const { page, errors } = await open(browser, nativeStub());
    await page.waitForTimeout(100);
    await page.evaluate(() => { game.save.adsRemoved = true; writeSave(); });
    await endResult(page);
    const rm = await page.evaluate(() => ({ btn: game.buttons.some((b) => b.action === 'adDouble'), avail: Ads.available(game.save) }));
    check('広告を消した人には、おやつ2倍のボタンを出さない', rm.btn === false && rm.avail === false, JSON.stringify(rm));
    check('広告を消した人: エラーなし', errors.length === 0, errors.join(' | '));
    await page.close();
  }

  // ---- 5. 本番/テストの切り替えは設定（CONFIG）だけ ----
  {
    const { page, errors } = await open(browser, null);
    const ids = await page.evaluate(() => ({ test: CONFIG.ads.testRewardId, real: CONFIG.ads.rewardId, mode: CONFIG.ads.testMode, unit: (() => Ads.unitId())() }));
    check('広告ユニットは、テストと本番を設定で分けてある', ids.test !== ids.real && ids.real === 'ca-app-pub-9366895654732858/6603386928', JSON.stringify(ids));
    check('開発中はテスト広告（testMode）', ids.mode === true && ids.unit === ids.test, JSON.stringify(ids));
    check('課金の受け口（広告を消す）がある（まだ未接続なので false）', (await page.evaluate(async () => (await Purchases.buyRemoveAds()) === false)));
    check('Web版: エラーなし', errors.length === 0, errors.join(' | '));
    await page.close();
  }

  await browser.close();
  console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILED`);
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
