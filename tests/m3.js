// M3 動作確認: node tests/m3.js
// おやつ（経験値）・レベルアップ（時間停止・3択）・強化の適用・サブ武器3種を数値で確認する
const path = require('path');
const { chromium } = require('playwright');

const url = 'file://' + path.join(__dirname, '..', 'index.html');
let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`);
  if (!ok) failures++;
}

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await page.goto(url);
  await page.waitForTimeout(200);
  await page.evaluate(() => { game.frozen = true; game.start(); game.enemies.timer = 1e9; });

  // ---- おやつ: 敵を倒すと落ち、近づくと経験値になる ----
  const snack = await page.evaluate(() => {
    const r = new Rat(600 + 200, 900);
    r.speed = 0;
    game.enemies.list.push(r);
    r.takeDamage(20);           // 倒す
    game.simulate(0.02);
    const dropped = game.snacks.length;
    const xp0 = game.totalXp;
    // 猫の真上に置いて拾う
    game.snacks.forEach((s) => { s.x = game.player.x; s.y = game.player.y; });
    game.simulate(0.02);
    return { dropped, gained: game.totalXp - xp0, left: game.snacks.length };
  });
  check('ネズミを倒すとおやつが落ちる', snack.dropped === 1, `snacks=${snack.dropped}`);
  check('おやつを拾うと経験値 1', snack.gained === CONFIG_RAT_XP() && snack.left === 0, `gained=${snack.gained}`);

  // ---- 磁石: 近くのおやつは引き寄せられる ----
  const magnet = await page.evaluate(() => {
    game.snacks = [];
    const s = new Snack(game.player.x + 30, game.player.y, 1); // 磁石の範囲 40 の内側
    game.snacks.push(s);
    const d0 = Math.hypot(s.x - game.player.x, s.y - game.player.y);
    game.simulate(0.1);
    const d1 = s.dead ? 0 : Math.hypot(s.x - game.player.x, s.y - game.player.y);
    return { d0, d1, dead: s.dead };
  });
  check('磁石で近くのおやつが寄ってくる', magnet.dead || magnet.d1 < magnet.d0, `d0=${magnet.d0.toFixed(1)} d1=${magnet.d1.toFixed(1)}`);

  // ---- レベルアップ: 経験値5で Lv2・3択が出て、その間は時間が止まる ----
  const lv = await page.evaluate(() => {
    game.snacks = [];
    game.addXp(5);
    const t0 = game.time;
    game.simulate(0.5); // ここでレベルアップの3択が出る
    const open = !!game.levelUp;
    const choices = open ? game.levelUp.choices.map((c) => c.id) : [];
    const t1 = game.time;
    game.simulate(1);   // 3択の間は時間が進まない
    return { level: game.level, open, n: choices.length, unique: new Set(choices).size, frozen: game.time === t1, advanced: t1 - t0 };
  });
  check('経験値5でLv2・レベルアップが出る', lv.level === 2 && lv.open, `level=${lv.level}`);
  check('3択は3つ・重複なし', lv.n === 3 && lv.unique === 3, `n=${lv.n}, unique=${lv.unique}`);
  check('3択の間は時間が止まる', lv.frozen, `advanced=${lv.advanced.toFixed(2)}`);

  // ---- 強化の適用: 連射速度アップ → 最大連射 13.5 ----
  const rate = await page.evaluate(() => {
    game.levelUp = { choices: [{ id: 'rate', name: '連射速度アップ' }] };
    game.chooseUpgrade(0);
    game.player.gatling.spin = 1;
    return { open: !!game.levelUp, maxRate: game.player.gatling.rate(), n: game.up.n.rate };
  });
  check('連射速度アップで最大連射 13.5 発/秒', Math.abs(rate.maxRate - 13.5) < 1e-9 && rate.n === 1 && !rate.open, `rate=${rate.maxRate}`);

  // ---- 冷却性能アップ: 耐えられる時間 +1秒（最大到達後 7秒）、冷却 −0.3秒 ----
  const cool = await page.evaluate(() => {
    game.levelUp = { choices: [{ id: 'cool' }] };
    game.chooseUpgrade(0);
    const g = new Gatling(game.up.n);
    return { after: g.overheatAfter(), len: g.overheatLength() };
  });
  check('冷却性能アップ: 7秒で発動・冷却2.2秒', Math.abs(cool.after - 7) < 1e-9 && Math.abs(cool.len - 2.2) < 1e-9, `after=${cool.after}, len=${cool.len}`);

  // ---- 肉球ブーツ: 移動 +8% ----
  const boots = await page.evaluate(() => {
    game.levelUp = { choices: [{ id: 'boots' }] };
    game.chooseUpgrade(0);
    const p = new Player(0, 0);
    p.gatling = new Gatling(game.up.n);
    return p.speed();
  });
  check('肉球ブーツで移動 144 × 1.08', Math.abs(boots - 144 * 1.08) < 1e-6, `v=${boots.toFixed(2)}`);

  // ---- ちゅーる回復（レア）: 体力を40回復、100まで ----
  const churu = await page.evaluate(() => {
    game.player.hp = 50;
    game.levelUp = { choices: [{ id: 'churu', rare: true }] };
    game.chooseUpgrade(0);
    const a = game.player.hp;
    game.player.hp = 80;
    game.levelUp = { choices: [{ id: 'churu', rare: true }] };
    game.chooseUpgrade(0);
    return { a, b: game.player.hp };
  });
  check('ちゅーる回復で体力 +40（上限100）', churu.a === 90 && churu.b === 100, `a=${churu.a}, b=${churu.b}`);

  // ---- サブ武器は最大4つ（v1.2: 4種すべて持てる） ----
  const subs = await page.evaluate(() => {
    game.subs = new SubWeapons();
    game.subs.add('matatabi');
    game.subs.add('laser');
    game.subs.add('tabi');
    const fourth = game.subs.canAdd('nekojarashi');
    game.subs.add('nekojarashi');
    const lvUpOk = game.subs.canAdd('matatabi');
    game.subs.add('matatabi');
    return { n: game.subs.list.length, fourth, lvUpOk, lv: game.subs.get('matatabi').lv };
  });
  check('サブ武器は4つまで持てる（4種すべて）', subs.n === 4 && subs.fourth, `n=${subs.n}, fourth=${subs.fourth}`);
  check('持っているサブ武器はレベルアップできる', subs.lvUpOk && subs.lv === 2, `lv=${subs.lv}`);

  // ---- またたび弾: 最寄りの敵に爆発（15ダメージ）・4秒ごと ----
  const mata = await page.evaluate(() => {
    game.enemies.list = [];
    game.subs = new SubWeapons();
    game.subs.add('matatabi');
    game.subs.timers.matatabi = 0.1;
    game.player.gatling.update = () => {}; // ガトリングを止めて、爆発だけ見る
    const r = new Rat(game.player.x + 200, game.player.y);
    r.speed = 0;
    game.enemies.list.push(r);
    game.simulate(0.2);
    return { hp: r.hp };
  });
  check('またたび弾の爆発で 15 ダメージ（ネズミ 20 → 5）', mata.hp === 5, `hp=${mata.hp}`);

  // ---- レーザーポインター: おとりの近くの敵はおとりへ向かう ----
  const laser = await page.evaluate(() => {
    game.enemies.list = [];
    game.subs = new SubWeapons();
    game.subs.add('laser');
    game.subs.timers.laser = 0.1;
    game.player.gatling.update = () => {};
    game.simulate(0.2);
    const d = game.subs.decoys[0];
    // おとりの近く・猫からは遠い位置に敵を置く
    const r = new Rat(d.x + 60, d.y);
    game.enemies.list.push(r);
    const goal = game.subs.goalFor(r, game.player);
    return { decoys: game.subs.decoys.length, isDecoy: goal === d };
  });
  check('レーザーのおとりが出て、近くの敵がおとりへ向かう', laser.decoys === 1 && laser.isDecoy, `decoys=${laser.decoys}`);

  // ---- 猫じゃらし旋回: 羽根に触れた敵が 8 ダメージ、0.5秒ごと ----
  const feather = await page.evaluate(() => {
    game.enemies.list = [];
    game.subs = new SubWeapons();
    game.subs.add('nekojarashi');
    game.player.gatling.update = () => {};
    const f = game.subs.feathers(1, game.player)[0];
    const r = new Rat(f.x, f.y);
    r.speed = 0;
    game.enemies.list.push(r);
    game.simulate(0.02);
    const after1 = r.hp;
    game.simulate(0.3);
    const after2 = r.hp;       // まだ0.5秒経っていない（0.32秒）→ 変わらない
    game.simulate(0.2);        // 合計0.52秒: 待ち時間を過ぎた
    // 羽根は回り続けるので、羽根の位置へ置き直してから確かめる
    const f2 = game.subs.feathers(1, game.player)[0];
    r.x = f2.x; r.y = f2.y;
    game.simulate(0.02);
    const after3 = r.hp;       // 0.5秒を過ぎた → もう一度当たる
    return { after1, after2, after3 };
  });
  check('猫じゃらしで 8 ダメージ', feather.after1 === 12, `hp=${feather.after1}`);
  check('猫じゃらしは 0.5秒ごとに当たる', feather.after2 === 12 && feather.after3 === 4, `hp=${feather.after2}, ${feather.after3}`);

  // ---- 毛玉の派生: 巨大毛玉は大きく・ダメージ1.5倍 ----
  const giant = await page.evaluate(() => {
    const fx = upgradeEffects({ giant: 1 });
    const b = new Bullet(0, 0, 0, fx);
    return { r: b.radius, dmg: b.damage };
  });
  check('巨大毛玉: 直径1.8倍・ダメージ15', Math.abs(giant.r - 7 * 1.8) < 1e-9 && giant.dmg === 15, `r=${giant.r.toFixed(2)} dmg=${giant.dmg}`);

  check('起動・操作でエラーなし', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILED`);
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

// 期待値の基準（config.js の値と揃える）
function CONFIG_RAT_XP() { return 1; }
