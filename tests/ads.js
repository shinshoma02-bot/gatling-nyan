// 広告（リワード）の確認: node tests/ads.js
// Web版では何も出ないこと。アプリ版（LevelPlay の偽物を入れて）では、
// 1) 結果のボタンに数字が出る 2)「あと少し」の文 3) A/B/C の3択（1つだけ付く・二重に付かない）
// 4) ルーレットの付与 5) 復活（1ランに1回・体力半分・無敵）6) 1日1回（日付が変われば戻る）を確かめる。
const path = require('path');
const { chromium } = require('playwright');
const url = 'file://' + path.join(__dirname, '..', 'index.html');
let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`);
  if (!ok) failures++;
}

// アプリ版の偽物（LevelPlay プラグイン）。呼ばれた回数を window.__ad に残す（AdMob の偽物は、呼ばれたら admob を数える）
function nativeStub() {
  return `
    window.__ad = { prepared: 0, shown: 0, track: 0, rewardFail: false, order: [], admob: 0 };
    window.Capacitor = {
      isNativePlatform: () => true,
      Plugins: {
        Browser: { open: () => {} },
        GameCenter: { signIn: async () => ({ signedIn: false }) },
        LevelPlay: {
          initialize: async (o) => { __ad.order.push('init'); __ad.init = o; return { sdkVersion: '9.6.1' }; },
          loadRewarded: async (o) => { __ad.prepared++; __ad.load = o; },
          isReady: async () => ({ ready: true }),
          showRewarded: async () => {
            __ad.shown++;
            await new Promise((r) => setTimeout(r, 150));   // 広告を見ている間（二重に押せるように少し待つ）
            if (__ad.rewardFail) return { shown: true, rewarded: false };   // 途中で閉じた（報酬なし）
            return { shown: true, rewarded: true, reward: { name: 'coins', amount: 1 } };
          },
          requestTrackingAuthorization: async () => { __ad.track++; __ad.order.push('track'); return { status: 'authorized' }; },
        },
        AdMob: {
          initialize: async () => { __ad.admob++; },
          prepareRewardVideoAd: async () => { __ad.admob++; return {}; },
          showRewardVideoAd: async () => { __ad.admob++; return null; },
          requestTrackingAuthorization: async () => { __ad.admob++; },
        },
      },
    };
  `;
}

// 起動時の処理（ATT → 初期化 → 最初の広告）が終わるまで待つ（タイトルが出てから少し後に始まるため）
async function readyAds(page) {
  await page.waitForFunction(() => __ad.prepared >= 1, null, { timeout: 8000 }).catch(() => {});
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

// 結果で広告を見て、報酬の選択（A・B・C）の画面まで出す
async function watchToPick(page) {
  await page.evaluate(() => { doAction('adDouble'); doAction('adDouble'); });   // 二重に押しても、広告は1回
  await page.waitForTimeout(400);
}

(async () => {
  const browser = await chromium.launch();

  // ---- 0. Web版: 広告のボタンは出ない・何も起きない（復活も・タイトルのボーナスも） ----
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
    const web2 = await page.evaluate(() => { game.start(); afterDown(); return game.screen; });
    check('Web版: やられても、復活の画面は出ず、そのまま結果へ', web2 === 'over', web2);
    await page.evaluate(() => { game.start(); });
    const webDaily = await page.evaluate(() => { game.screen = 'title'; return null; });
    await page.waitForTimeout(120);
    const webDailyBtn = await page.evaluate(() => game.buttons.some((b) => b.action === 'dailyAd'));
    check('Web版: タイトルの1日1回ボタンを出さない', webDailyBtn === false);
    check('Web版: エラーなし', errors.length === 0, errors.join(' | '));
    await page.close();
  }

  // ---- 2. アプリ版: 報酬の選択 → A（おやつ2倍）。二重に押しても1回だけ。保存される ----
  {
    const { page, errors } = await open(browser, nativeStub());
    // 起動直後は、まだ何もしない（タイトルが出てから少し待つ）
    await page.waitForTimeout(300);
    const early = await page.evaluate(() => ({ track: __ad.track, prepared: __ad.prepared }));
    check('アプリ版: 起動直後は、ATT も広告の読み込みもまだしない', early.track === 0 && early.prepared === 0, JSON.stringify(early));
    await page.waitForFunction(() => __ad.prepared >= 1, null, { timeout: 5000 }).catch(() => {});
    const init = await page.evaluate(() => ({ prepared: __ad.prepared, track: __ad.track, order: __ad.order.join('>') }));
    check('アプリ版: ATT を聞いてから、LevelPlay を初期化して、最初の広告を読む（ATT → init の順）', init.prepared >= 1 && init.track === 1 && init.order === 'track>init', JSON.stringify(init));
    const lp = await page.evaluate(() => ({ appKey: __ad.init && __ad.init.appKey, adUnit: __ad.load && __ad.load.adUnitId, admob: __ad.admob }));
    check('LevelPlay: 本番の既定（testMode=false）では本番の App Key・広告ユニットで初期化・読み込み（AdMob は呼ばれない）。テスト用 ID への切り替えは tests/ads-switch.js の 3 で確認', lp.appKey === '2a9bca485' && lp.adUnit === '4t2690s5wjwhiodz' && lp.admob === 0, JSON.stringify(lp));
    await endResult(page);
    // 項目1: ボタンに、今のランの数字が出る
    const r0 = await page.evaluate(() => ({ earned: game.earned, label: (game.buttons.find((b) => b.action === 'adDouble') || {}).label || null, points: game.save.points }));
    check('1. 結果のボタンに数字が出る（広告を見てもう +50pt）', r0.label === '広告を見てもう +50pt', JSON.stringify(r0));
    check('アプリ版: 結果の時点では、まだ増えていない（おやつ50）', r0.points === 50 && r0.earned === 50, `points=${r0.points}`);
    await watchToPick(page);
    const p1 = await page.evaluate(() => ({
      stage: game.adPanel && game.adPanel.stage,
      points: game.save.points,
      doubled: game.doubled,
      shown: __ad.shown,
      labels: game.buttons.map((b) => b.action),
    }));
    check('報酬を見ると、A/B/C の選択が出る（まだ付かない）', p1.stage === 'pick' && p1.points === 50 && p1.doubled === false, JSON.stringify(p1));
    check('二重に押しても、広告は1回', p1.shown === 1, `shown=${p1.shown}`);
    check('選択の画面に A/B/C のボタンがある', ['pickDouble', 'pickChuru', 'pickRoulette'].every((a) => p1.labels.includes(a)), JSON.stringify(p1.labels));
    await page.evaluate(() => doAction('pickDouble'));
    await page.evaluate(() => { doAction('pickDouble'); doAction('pickChuru'); });   // 選んだ後の押しは無効
    await page.waitForTimeout(100);
    const r1 = await page.evaluate(() => ({ points: game.save.points, earned: game.earned, doubled: game.doubled, churu: game.save.carry.churu, stored: JSON.parse(localStorage.getItem(CONFIG.saveKey)).points, adPanel: game.adPanel }));
    check('A を選ぶと、このランのおやつが2倍（50 → 100）', r1.points === 100 && r1.earned === 100 && r1.doubled === true && r1.adPanel === null, JSON.stringify(r1));
    check('選んだ後に別の報酬を押しても、付かない（ちゅーるは0）', r1.churu === 0, `churu=${r1.churu}`);
    check('2倍の結果は保存される', r1.stored === 100, `stored=${r1.stored}`);
    const r1b = await page.evaluate(() => game.buttons.some((b) => b.action === 'adDouble'));
    check('報酬をもらった後は、結果の広告ボタンを出さない', r1b === false);
    await page.reload();
    await page.waitForTimeout(300);
    const saved = await page.evaluate(() => game.save.points);
    check('再読み込み後も、ポイントは100のまま（二重に付かない）', saved === 100, `points=${saved}`);
    check('アプリ版: エラーなし', errors.length === 0, errors.join(' | '));
    await page.close();
  }

  // ---- 3. アプリ版: 広告が途中で閉じられたら、増えない（ボタンは残る・選択も出ない） ----
  {
    const { page, errors } = await open(browser, nativeStub());
    await readyAds(page);
    await page.evaluate(() => { __ad.rewardFail = true; });
    await endResult(page);
    await page.evaluate(() => doAction('adDouble'));
    await page.waitForTimeout(400);
    const f = await page.evaluate(() => ({ points: game.save.points, doubled: game.doubled, panel: game.adPanel, btn: game.buttons.some((b) => b.action === 'adDouble') }));
    check('途中で閉じた・失敗したら、ポイントは増えない・選択も出ない', f.points === 50 && f.doubled === false && f.panel === null, JSON.stringify(f));
    check('失敗のあとも、ボタンは残る（もう一度見られる）', f.btn === true);
    check('アプリ版（失敗）: エラーなし', errors.length === 0, errors.join(' | '));
    await page.close();
  }

  // ---- 4. アプリ版・広告を消した（買った）: 広告のボタンは出ない ----
  {
    const { page, errors } = await open(browser, nativeStub());
    await readyAds(page);
    await page.evaluate(() => { game.save.adsRemoved = true; writeSave(); });
    await endResult(page);
    const rm = await page.evaluate(() => ({ btn: game.buttons.some((b) => b.action === 'adDouble'), avail: Ads.available(game.save) }));
    check('広告を消した人には、おやつ2倍のボタンを出さない', rm.btn === false && rm.avail === false, JSON.stringify(rm));
    const rmRevive = await page.evaluate(() => { game.start(); afterDown(); return game.screen; });
    check('広告を消した人には、復活の画面も出ない', rmRevive === 'over', rmRevive);
    check('広告を消した人: エラーなし', errors.length === 0, errors.join(' | '));
    await page.close();
  }

  // ---- 2b. あと少し（項目2）: 次の永続強化までの不足と、広告で届く時の文 ----
  {
    const { page, errors } = await open(browser, nativeStub());
    await readyAds(page);
    const g = await page.evaluate(() => {
      const s = JSON.parse(JSON.stringify(game.save));
      s.points = 0;
      const need = nextPermGoal(s).need;
      const short = goalLine(s, 0);            // 広告の分がない
      const withAd = goalLine(s, need);        // 広告のおやつ2倍で届く量
      s.points = 999999;
      const buyable = goalLine(s, 0);
      return { need, short, withAd, buyable };
    });
    check('2. 足りない時は「あとNptで 強化名 LvN」', g.short.startsWith('あと' + g.need + 'ptで ') && !g.short.includes('広告'), g.short);
    check('2. 広告の2倍で届く時は、その旨を書く', g.withAd.includes('広告のおやつ2倍で届く'), g.withAd);
    check('2. 買える時は「いま買えます」', g.buyable.startsWith('いま買えます: '), g.buyable);
    await endResult(page);
    check('2b: エラーなし', errors.length === 0, errors.join(' | '));
    await page.close();
  }

  // ---- 5. 項目3: B（次のランをちゅーる1本つき）。次のランの開始で1本持っている ----
  {
    const { page, errors } = await open(browser, nativeStub());
    await readyAds(page);
    await endResult(page);
    await watchToPick(page);
    await page.evaluate(() => doAction('pickChuru'));
    await page.waitForTimeout(100);
    const b = await page.evaluate(() => ({ points: game.save.points, doubled: game.doubled, churu: game.save.carry.churu, panel: game.adPanel }));
    check('3. B を選ぶと、おやつは増えず、次のランのちゅーるが1本付く', b.points === 50 && b.churu === 1 && b.doubled === true && b.panel === null, JSON.stringify(b));
    const next = await page.evaluate(() => { game.start(); return { held: game.churuCarried, left: game.save.carry.churu }; });
    check('3. 次のランを始めると、ちゅーるを1本持った状態で始まる', next.held === 1 && next.left === 0, JSON.stringify(next));
    check('3: エラーなし', errors.length === 0, errors.join(' | '));
    await page.close();
  }

  // ---- 6. 項目4: ルーレット（C）。回す前は付かない・回した後に1回だけ付く ----
  {
    const { page, errors } = await open(browser, nativeStub());
    await readyAds(page);
    const w = await page.evaluate(() => {
      const it = CONFIG.ads.roulette.items;
      const pick = (r) => pickWeighted(it, () => r).id;
      return { a: pick(0), b: pick(0.6), c: pick(0.99), total: it.reduce((a, x) => a + x.weight, 0) };
    });
    check('4. 当たりは重さで決まる（0は1つ目、60%は3つ目、最後は4つ目）', w.a === 'pt' && w.b === 'churu' && w.c === 'xp', JSON.stringify(w));
    await endResult(page);
    await watchToPick(page);
    await page.evaluate(() => { Math.random = () => 0; doAction('pickRoulette'); });   // 当たりは「おやつ+30pt」
    await page.waitForTimeout(50);
    const r0 = await page.evaluate(() => ({ item: game.roulette && game.roulette.item.id, points: game.save.points, stage: game.adPanel && game.adPanel.stage }));
    check('4. ルーレットの画面に入り、まだ付かない', r0.item === 'pt' && r0.points === 50 && r0.stage === 'roulette', JSON.stringify(r0));
    await page.evaluate(() => { doAction('rouletteSpin'); doAction('rouletteSpin'); });
    await page.waitForTimeout(1500);   // spinSec（1.2秒）の後
    await page.evaluate(() => { doAction('rouletteGet'); doAction('rouletteGet'); });   // 受け取りは2回押しても1回
    await page.waitForTimeout(100);
    const r1 = await page.evaluate(() => ({ points: game.save.points, doubled: game.doubled, roulette: game.roulette, panel: game.adPanel, stored: JSON.parse(localStorage.getItem(CONFIG.saveKey)).points }));
    check('4. 回して受け取ると、おやつ+30pt（50 → 80）・1回だけ', r1.points === 80 && r1.stored === 80 && r1.doubled === true && r1.roulette === null && r1.panel === null, JSON.stringify(r1));
    await page.evaluate(() => { Math.random = Math.random; });
    check('4: エラーなし', errors.length === 0, errors.join(' | '));
    await page.close();
  }

  // ---- 7. 項目5: 復活（1ランに1回・体力半分・3秒無敵）。飛ばしたら結果へ ----
  {
    const { page, errors } = await open(browser, nativeStub());
    await readyAds(page);
    const INVUL = await page.evaluate(() => CONFIG.ads.revive.invulSec);
    await page.evaluate(() => { game.start(); game.enemies.timer = 1e9; afterDown(); });
    await page.waitForTimeout(80);   // 描画で、復活の画面のボタンが置かれる
    const rv = await page.evaluate(() => ({ screen: game.screen, btn: game.buttons.map((b) => b.action) }));
    check('5. やられると「広告を見て復活」の画面になる', rv.screen === 'revive' && rv.btn.includes('reviveAd') && rv.btn.includes('reviveSkip'), JSON.stringify(rv));
    await page.evaluate(() => { doAction('reviveAd'); doAction('reviveAd'); });
    await page.waitForTimeout(400);
    const r1 = await page.evaluate(() => {
      const p = game.player;
      return { screen: game.screen, shown: __ad.shown, hp: p.hp, half: Math.max(1, Math.round(p.maxHp * CONFIG.ads.revive.hpFrac)), invul: p.invulT, once: game.revivedThisRun };
    });
    check('5. 復活で、体力が半分・無敵3秒で、ランに戻る', r1.screen === 'play' && r1.hp === r1.half && r1.invul > 0 && r1.invul <= INVUL && r1.once === true, JSON.stringify(r1));
    check('5. 二重に押しても、広告は1回', r1.shown === 1, `shown=${r1.shown}`);
    const inv = await page.evaluate(() => {
      game.player.hp = 1;                    // 無敵の間に減らされても、戻される
      game.simulate(0.016);
      const after = game.player.hp;
      const lastHp = game.lastHp;
      game.simulate(1.0);
      return { after, lastHp, invulAfter: game.player.invulT };
    });
    check('5. 無敵の間は、体力が減らない', inv.after === inv.lastHp, JSON.stringify(inv));
    check('5. 無敵の時間は、ちゃんと減っていく', inv.invulAfter > 0 && inv.invulAfter < INVUL, JSON.stringify(inv));
    const again = await page.evaluate(() => { afterDown(); return game.screen; });
    check('5. 1ランに1回: 2回目のやられは、そのまま結果へ', again === 'over', again);
    await page.evaluate(() => { game.start(); afterDown(); doAction('reviveSkip'); });
    await page.waitForTimeout(60);
    const skip = await page.evaluate(() => game.screen);
    check('5. 飛ばしたら、通常の結果へ', skip === 'over', skip);
    check('5: エラーなし', errors.length === 0, errors.join(' | '));
    await page.close();
  }

  // ---- 8. 項目5 補足: ちゅーるを持っていたら、体力25%で1つ使われる（40%回復） ----
  {
    const { page, errors } = await open(browser, nativeStub());
    await readyAds(page);
    const c = await page.evaluate(() => {
      game.save.carry.churu = 1;
      game.start();
      game.enemies.timer = 1e9;
      const p = game.player;
      p.hp = Math.max(1, Math.round(p.maxHp * 0.2));
      const before = p.hp;
      game.simulate(0.016);
      return { before, after: game.player.hp, held: game.churuCarried, left: game.save.carry.churu, maxHp: p.maxHp };
    });
    check('8. 体力25%以下で、持ち越したちゅーるが1本使われて回復する', c.held === 0 && c.left === 0 && c.after > c.before, JSON.stringify(c));
    check('8: エラーなし', errors.length === 0, errors.join(' | '));
    await page.close();
  }

  // ---- 9. 項目6: タイトルの1日1回（おやつ+30pt）。日付が変われば、また受け取れる ----
  {
    const { page, errors } = await open(browser, nativeStub());
    await page.waitForFunction(() => game.buttons.some((b) => b.action === 'dailyAd'), null, { timeout: 15000 });
    const t0 = await page.evaluate(() => ({ btn: game.buttons.find((b) => b.action === 'dailyAd') || null, screen: game.screen }));
    check('6. タイトルに「広告を見ておやつ +30pt」が出る', t0.btn && t0.btn.label === '広告を見ておやつ +30pt' && !t0.btn.disabled, JSON.stringify(t0 && t0.btn && t0.btn.label));
    await page.evaluate(() => { doAction('dailyAd'); doAction('dailyAd'); });
    await page.waitForTimeout(400);
    await page.waitForTimeout(100);   // 描画で、ボタンの文言が変わる
    const d1 = await page.evaluate(() => ({ points: game.save.points, date: game.save.dailyDate, today: dayKey(), btn: game.buttons.find((b) => b.action === 'dailyAd') || null, shown: __ad.shown }));
    check('6. 受け取ると+30pt、今日の日付が入る（二重に押しても1回）', d1.points === 30 && d1.date === d1.today && d1.shown === 1, JSON.stringify(d1));
    check('6. 受け取った後は、ボタンが「受け取り済み」（押せない）', d1.btn && d1.btn.disabled === true && d1.btn.label === '今日のボーナスは受け取り済み', JSON.stringify(d1.btn));
    await page.evaluate(() => doAction('dailyAd'));
    await page.waitForTimeout(300);
    const again = await page.evaluate(() => game.save.points);
    check('6. 同じ日にもう一度押しても、増えない', again === 30, `points=${again}`);
    const reset = await page.evaluate(() => {
      const tomorrow = new Date(Date.now() + 864e5);
      const today = dailyClaimable();
      const next = dailyClaimable(tomorrow);
      return { today, next };
    });
    check('6. 日付が変わると、また受け取れる（翌日は true）', reset.today === false && reset.next === true, JSON.stringify(reset));
    await page.evaluate(() => { game.save.dailyDate = dayKey(new Date(Date.now() - 864e5)); writeSave(); });
    await page.waitForTimeout(150);   // 描画で、ボタンが押せる状態に戻る
    const yest = await page.evaluate(() => (game.buttons.find((b) => b.action === 'dailyAd') || {}).disabled);
    check('6. 昨日受け取っていたら、今日はボタンが押せる', yest === false);
    check('6: エラーなし', errors.length === 0, errors.join(' | '));
    await page.close();
  }

  await browser.close();
  console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILED`);
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
