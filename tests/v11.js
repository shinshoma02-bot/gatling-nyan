// v1.1: 永続強化Lv10・ちゅーる持ち越しの購入・タヌキ・雨の公園（ステージごとの出現）と、古いセーブの読み込み
// 実行: node tests/v11.js
const path = require('path');
const { chromium } = require('playwright');
const url = 'file://' + path.join(__dirname, '..', 'index.html');
const SAVE_KEY = 'gatling-nyan.save';
let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`);
  if (!ok) failures++;
}

// v1.0 のセーブ（Lv5まで買った人・夜の公園クリア済み・持ち越しちゅーる1本）
const OLD_SAVE = {
  hi: { living: 3200, garden: 1500, park: 900 }, cleared: { living: true, garden: true, park: true },
  unlocked: { living: true, garden: true, park: true }, selected: 'park', points: 1234,
  perm: { boots: 5, cool: 3, bullet: 5, magnet: 0, hp: 2 }, endless: { living: 120 }, control: 'twin',
  vol: { bgm: 80, sfx: 60 }, btnSize: 'mid', adsRemoved: false, carry: { churu: 1, xp: 0 }, dailyDate: '2026-12-13',
};

(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  // 最初の読み込みの前に、古いセーブを置く（1回だけ。再読み込みでは置き直さない）
  await context.addInitScript(([k, v]) => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem(k, v); sessionStorage.setItem('seeded', '1'); } }, [SAVE_KEY, JSON.stringify(OLD_SAVE)]);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await page.goto(url);
  await page.waitForTimeout(300);

  // ---- 1. 古いセーブがそのまま使える ----
  const s = await page.evaluate(() => game.save);
  check('古いセーブ: ポイント・強化・記録・持ち越しがそのまま',
    s.points === 1234 && s.perm.boots === 5 && s.perm.cool === 3 && s.perm.hp === 2 && s.hi.living === 3200 && s.endless.living === 120 && s.carry.churu === 1,
    JSON.stringify({ points: s.points, perm: s.perm, carry: s.carry }));
  check('古いセーブ: 夜の公園クリア済みなら、雨の公園が開く', s.unlocked.rainpark === true && s.hi.rainpark === 0);
  check('起動しただけでは、持ち越しのちゅーるは減らない', (await page.evaluate(() => JSON.parse(localStorage.getItem(CONFIG.saveKey)).carry.churu)) === 1);

  // ---- 2. (a) 永続強化 Lv6〜10 ----
  const prices = await page.evaluate(() => Array.from({ length: 10 }, (_, l) => permPrice('boots', l)));
  check('Lv1〜5の値段は今までどおり', [60, 110, 190, 350, 630].every((p, i) => prices[i] === p), prices.join(','));
  check('Lv6からは伸びがゆるやか（1.8倍より小さい）', prices[5] > prices[4] && prices[5] / prices[4] < 1.4 && prices[9] < 2000, prices.join(','));
  const lv10 = await page.evaluate(() => {
    game.save.points = 100000;
    const ok6 = buyPerm('boots');
    for (let i = 0; i < 4; i++) buyPerm('boots');
    return { ok6, lv: game.save.perm.boots, more: buyPerm('boots'), fx: permFx().boots };
  });
  check('Lv5の次（Lv6）が買えて、Lv10で止まる', lv10.ok6 && lv10.lv === 10 && lv10.more === false, JSON.stringify(lv10));
  check('Lv6からの効果は半分（Lv10で移動 +30%）', Math.abs(lv10.fx - 1.3) < 1e-9, String(lv10.fx));

  // ---- 3. (b) ちゅーる持ち越しを買う ----
  const churu = await page.evaluate(() => {
    game.save.points = 1200; game.save.carry.churu = 1;
    const a = buyCarryChuru();
    const after1 = { points: game.save.points, churu: game.save.carry.churu };
    const b = buyCarryChuru();
    const c = buyCarryChuru();   // 3本で止まる
    return { a, after1, b, c, churu: game.save.carry.churu };
  });
  check('ちゅーるを500ptで買える', churu.a && churu.after1.points === 700 && churu.after1.churu === 2, JSON.stringify(churu.after1));
  check('持っていられるのは3本まで', churu.b && !churu.c && churu.churu === 3);
  await page.evaluate(() => { game.save.points = 100000; game.save.carry.churu = 0; doAction('shop'); });
  await page.waitForTimeout(150);
  const btn = await page.evaluate(() => game.buttons.find((b) => b.action === 'carry:churu'));
  check('強化画面に、ちゅーる持ち越しの買うボタン', !!btn && !btn.disabled, JSON.stringify(btn));
  await page.evaluate(() => doAction('carry:churu'));
  check('ボタンで買うと1本増えて保存される', (await page.evaluate(() => JSON.parse(localStorage.getItem(CONFIG.saveKey)).carry.churu)) === 1);
  await page.evaluate(() => doAction('shopBack'));
  await page.reload();
  await page.waitForTimeout(300);
  check('アプリを開き直しても、買ったちゅーるは残る', (await page.evaluate(() => game.save.carry.churu)) === 1);
  const used = await page.evaluate(() => { game.start(); return { held: game.churuCarried, left: game.save.carry.churu }; });
  check('はじめると、そのランで1本使う', used.held === 1 && used.left === 0, JSON.stringify(used));

  // ---- 4. (c) タヌキ ----
  const tk = await page.evaluate(() => {
    selectStage('living'); game.start();
    game.enemies.spawn('tanuki', game.player, stage, 0);
    const e = game.enemies.list[game.enemies.list.length - 1];
    const info = { hp: e.maxHp, speed: e.speed };
    const before = game.score();
    e.hp = 0; e.dead = true;
    game.simulate(1 / 60);
    return { ...info, gain: game.score() - before };
  });
  check('タヌキ: 体力100・速さ162（ネズミの1.8倍）', tk.hp === 100 && tk.speed === 162, JSON.stringify(tk));
  check('タヌキを倒すとスコア+400', tk.gain >= 400, String(tk.gain));
  check('リビングの出現表にタヌキはいない', await page.evaluate(() => !spawnCfg().table.some((r) => r.weights.tanuki)));

  // ---- 5. (d) 雨の公園 ----
  const rp = await page.evaluate(() => {
    selectStage('rainpark'); game.save.control = 'full'; game.start();
    const sc = spawnCfg();
    game.enemies.spawn('rat', game.player, stage, 0);
    const rat = game.enemies.list[game.enemies.list.length - 1];
    const n = {};
    for (let i = 0; i < 20000; i++) { const k = game.enemies.pickKind(10); n[k] = (n[k] || 0) + 1; }
    return { limit: stageTimeLimit(), target: stageTargetScore(), interval: game.enemies.spawnInterval(50), bossAt: sc.bossAt, ratHp: rat.maxHp, tanukiRate: n.tanuki / 20000 };
  });
  check('雨の公園: 90秒・目標3500・出現0.7秒おき・ボス1:00', rp.limit === 90 && rp.target === 3500 && rp.interval === 0.7 && rp.bossAt === 60, JSON.stringify(rp));
  check('雨の公園: 敵の体力は2.2倍', Math.abs(rp.ratHp - 44) < 1e-9, String(rp.ratHp));
  check('雨の公園: タヌキはだいたい10%', Math.abs(rp.tanukiRate - 0.1) < 0.01, String(rp.tanukiRate));
  const miss = await page.evaluate(() => { game.player.hp = 1e6; game.time = 89.9; game.simulate(0.3); return { screen: game.screen, missed: game.missedTarget }; });
  check('時間切れで目標に届かなければゲームオーバー', miss.screen === 'over' && miss.missed === true, JSON.stringify(miss));
  const hit = await page.evaluate(() => { game.start(); game.player.hp = 1e6; game.enemies.kills = 400; game.time = 89.9; game.simulate(0.3); return game.screen; });
  check('時間切れで目標に届いていればクリア', hit === 'clear', hit);
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(__dirname, '..', 'docs', 'screenshots', 'v11-rainpark-result.png') });
  await page.evaluate(() => { game.start(); game.player.hp = 1e6; game.simulate(2); });
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(__dirname, '..', 'docs', 'screenshots', 'v11-rainpark.png') });

  // ---- 6. 今までのステージは変わらない ----
  const living = await page.evaluate(() => { selectStage('living'); game.start(); return { same: spawnCfg() === CONFIG.spawn, limit: stageTimeLimit() }; });
  check('リビング: 出現の設定と10分は今までどおり', living.same && living.limit === 600, JSON.stringify(living));

  check('起動エラーなし', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
  console.log(failures === 0 ? '\nすべて合格' : `\n失敗 ${failures} 件`);
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
