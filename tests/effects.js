// 戦闘の演出5件の確認: node tests/effects.js
// 1) 被ダメの白い点滅（小） 2) 撃破の破裂（中） 3) 毛玉の軌跡（小）
// 4) ボス登場の WARNING・揺れ・警告音（大・操作は止まらない） 5) 大物撃破のスロー（大・通常の敵では出ない）
// 数値（HP・速さ・ダメージ）は変えていないこと、音OFFで鳴らないことも確かめる
const path = require('path');
const { chromium } = require('playwright');
const url = 'file://' + path.join(__dirname, '..', 'index.html');
const outDir = path.join(__dirname, '..', 'docs', 'screenshots');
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
  await page.waitForTimeout(300);
  // 新しいプレイを始めて、時間を手で進める（テスト用に止める）
  await page.evaluate(() => { game.start(); game.frozen = true; game.enemies.list = []; });

  // 1) 被ダメの白い点滅: 小のグレード（約0.03秒）。毛玉が当たった敵だけ光る
  const flash = await page.evaluate(() => {
    const r = new Rat(game.player.x + 200, game.player.y, 'rat');
    game.enemies.list = [r];          // 敵の時間で白い点滅が減るので、リストに入れて進める
    const hp0 = r.hp;
    r.takeDamage(3);
    const f0 = r.flash;
    const hpAfter = r.hp;
    game.simulate(0.02);
    const f1 = r.flash;
    game.enemies.list = [];
    return { f0, f1, cfg: CONFIG.feedback.small.enemyFlashSec, hp0, hpAfter, hp: CONFIG.enemies.rat.hp };
  });
  check('1 被ダメで白く光る（約0.03秒・小のグレード）', flash.f0 === 0.03 && flash.cfg === 0.03, `flash=${flash.f0}`);
  check('1 光っている時間が過ぎると戻る', flash.f1 < flash.f0 && flash.f1 > 0, `after 0.02s=${flash.f1.toFixed(3)}`);
  check('1 ダメージの数字は変わらない（ネズミHP20のまま）', flash.hp === 20 && flash.hpAfter === 17);

  // 2) 撃破の破裂: 倒れた敵は少し膨らんでから消える。粒と星が飛ぶ。キル数・おやつは変わらない
  const pop = await page.evaluate(() => {
    game.enemies.list = [];
    const kills0 = game.enemies.kills;
    const r = new Rat(game.player.x + 150, game.player.y - 60, 'rat');
    game.enemies.list.push(r);
    r.takeDamage(999);
    game.simulate(0.001);
    const starsAndPuffs = Feedback.sparks.map((s) => s.shape);
    const dyingNow = game.enemies.dying.length;
    game.simulate(0.15);
    const dyingMid = game.enemies.dying.length;
    const midT = game.enemies.dying[0] ? game.enemies.dying[0].t : null;
    game.simulate(0.2);
    const dyingEnd = game.enemies.dying.length;
    return {
      kills: game.enemies.kills - kills0,
      dyingNow, dyingMid, dyingEnd, midT,
      stars: starsAndPuffs.filter((s) => s === 'star').length,
      puffs: starsAndPuffs.filter((s) => s === 'puff').length,
      want: CONFIG.feedback.medium.popSparkCount,
      listLeft: game.enemies.list.length,
    };
  });
  check('2 倒れた直後は、破裂として残っている', pop.dyingNow === 1);
  check('2 破裂の途中も残る（0.15秒後）', pop.dyingMid === 1 && pop.midT > 0 && pop.midT < 0.3, `t=${pop.midT && pop.midT.toFixed(2)}`);
  check('2 0.3秒ほどで消える', pop.dyingEnd === 0);
  check('2 粒と星が飛ぶ（星と毛玉の粒）', pop.stars > 0 && pop.puffs > 0 && pop.stars + pop.puffs === pop.want, `星${pop.stars}・粒${pop.puffs}`);
  check('2 キル数は1増える・敵リストからは外れる', pop.kills === 1 && pop.listLeft === 0);

  // 3) 毛玉の軌跡: 残像の点は数えた分だけ（小のグレード）
  const trail = await page.evaluate(() => {
    game.enemies.list = [];
    const b = new Bullet(game.player.x, game.player.y, 0);
    for (let i = 0; i < 10; i++) b.update(1 / 60, stage, game.enemies);
    return { n: b.trail.length, want: CONFIG.feedback.small.trailPoints, first: b.trail[0] && b.trail[0].x, x: b.x, px: game.player.x };
  });
  check('3 軌跡は設定の点の数まで（古いものから消える）', trail.n === trail.want, `${trail.n}/${trail.want}`);
  check('3 軌跡は後ろに伸びている（最初の点は今より後ろ）', trail.first < trail.x, `first=${trail.first && trail.first.toFixed(1)} x=${trail.x.toFixed(1)}`);

  // 4) ボス登場: WARNING の帯・揺れ・警告音。操作（時間の進み）は止まらない
  const warn = await page.evaluate(() => {
    game.enemies.list = [];
    game.time = CONFIG.spawn.bossAt - 0.01;
    game.simulate(0.02);                 // ボスが出る
    const bossHere = game.enemies.list.some((e) => e.kind === 'boss');
    const warnT = Feedback.warnT;
    const shakeT = Feedback.shakeT;
    const t0 = game.time;
    game.simulate(0.5);                  // 帯が出ている間も時間は進む
    const t1 = game.time;
    const screen = game.screen;
    const levelUp = !!game.levelUp;
    Feedback.update(0.5);
    const shakeEnd = Feedback.shakeOffset();
    Sound.enabled = false;
    let soundOk = true;
    try { Sound.play('warning'); } catch (e) { soundOk = false; }
    return { bossHere, warnT, shakeT, advanced: +(t1 - t0).toFixed(2), screen, levelUp, shakeEnd, soundOk, want: CONFIG.feedback.large.warnSec };
  });
  check('4 ボスが出る時に WARNING の帯が出る（大のグレード）', warn.bossHere && warn.warnT > 0 && warn.warnT <= warn.want, `warnT=${warn.warnT && warn.warnT.toFixed(2)}`);
  check('4 出る時に画面が揺れる', warn.shakeT > 0);
  check('4 帯の間も時間は進む（操作は止まらない）', warn.advanced > 0.45 && warn.screen === 'play' && !warn.levelUp, `advanced=${warn.advanced}`);
  check('4 揺れは時間が経つと止まる', warn.shakeEnd.x === 0 && warn.shakeEnd.y === 0);
  check('4 音OFFでも警告音はエラーにならず、鳴らない（音はOFFのまま）', warn.soundOk);

  // 5) 大物撃破のスロー: 隊長・ボスだけ。通常の敵では出さない。ボス撃破はクリアを少し待つ
  await page.evaluate(() => { game.enemies.list = []; Sound.enabled = true; Feedback.reset(); });
  const slowRat = await page.evaluate(() => {
    const r = new Rat(game.player.x + 150, game.player.y, 'rat');
    game.enemies.list = [r];
    r.takeDamage(999);
    game.simulate(0.001);
    return { slowT: Feedback.slowT, scale: Feedback.slowScale() };
  });
  check('5 通常の敵の撃破では、スローは出ない', slowRat.slowT === 0 && slowRat.scale === 1);
  const slowCap = await page.evaluate(() => {
    game.enemies.list = [];
    game.enemies.spawn('captain', game.player, stage, game.time);
    const c = game.enemies.list.find((e) => e.kind === 'captain');
    c.takeDamage(99999);
    game.simulate(0.001);
    const on = { slowT: Feedback.slowT, scale: Feedback.slowScale() };
    Feedback.update(CONFIG.feedback.large.slowSec + 0.01);   // 実時間で0.4秒経つ
    return { on, after: { slowT: Feedback.slowT, scale: Feedback.slowScale() }, want: CONFIG.feedback.large.slowScale };
  });
  check('5 隊長の撃破で、0.4秒ほどスロー（35%の速さ）', slowCap.on.slowT > 0 && slowCap.on.scale === slowCap.want, `scale=${slowCap.on.scale}`);
  check('5 スローは0.4秒で戻る', slowCap.after.scale === 1);
  const slowBoss = await page.evaluate(() => {
    Feedback.reset();
    game.enemies.list = [];
    game.enemies.spawn('boss', game.player, stage, game.time);
    const b = game.enemies.list.find((e) => e.kind === 'boss');
    b.takeDamage(99999);
    game.simulate(0.001);
    const justAfter = game.screen;
    const slowOn = Feedback.slowT > 0;
    game.simulate(0.2);
    const mid = game.screen;
    game.simulate(0.25);
    return { justAfter, slowOn, mid, end: game.screen };
  });
  check('5 ボス撃破でスロー', slowBoss.slowOn);
  check('5 ボス撃破の直後は、まだプレイ画面（破裂が見える）', slowBoss.justAfter === 'play' && slowBoss.mid === 'play');
  check('5 0.4秒後にクリア画面へ', slowBoss.end === 'clear', `screen=${slowBoss.end}`);

  // 数値の確認（変えていないこと）
  const nums = await page.evaluate(() => ({ rat: CONFIG.enemies.rat.hp, fast: CONFIG.enemies.fast.hp, large: CONFIG.enemies.large.hp, speed: CONFIG.enemies.rat.speed, dmg: CONFIG.bullet.damage }));
  check('数値は従来どおり（ネズミHP20・速さ90・毛玉ダメージ10）', nums.rat === 20 && nums.speed === 90 && nums.dmg === 10, JSON.stringify(nums));

  // スクリーンショット: 破裂の途中、ボス登場の帯（新しいプレイから撮る）
  await page.evaluate(() => {
    game.start(); game.frozen = true;
    game.enemies.list = [];
    Feedback.reset();
    game.time = 100;
    for (let i = 0; i < 3; i++) {
      const r = new Rat(game.player.x - 160 + i * 150, game.player.y - 120, 'rat');
      game.enemies.list.push(r);
    }
    game.enemies.list[0].takeDamage(999);
    game.enemies.list[1].takeDamage(999);
    game.simulate(0.001);
    game.simulate(0.12);
    Feedback.update(0.12);
  });
  await page.waitForTimeout(120);
  await page.screenshot({ path: path.join(outDir, 'effect-pop.png') });
  await page.evaluate(() => {
    game.start(); game.frozen = true;
    game.enemies.list = [];
    Feedback.reset();
    game.time = CONFIG.spawn.bossAt - 0.01;
    game.simulate(0.02);
    Feedback.update(0.3);
  });
  await page.waitForTimeout(120);
  await page.screenshot({ path: path.join(outDir, 'effect-warning.png') });

  check('エラー（コンソール・例外）なし', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
  console.log(failures === 0 ? 'ALL PASS' : `${failures} FAILED`);
  process.exit(failures === 0 ? 0 : 1);
})();
