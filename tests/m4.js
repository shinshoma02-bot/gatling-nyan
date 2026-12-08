// M4 動作確認: node tests/m4.js
// 敵の数値・大ネズミ隊長（3分・6分）・ボス（9分出現）・クリア（ボス撃破 / 10分生存）を、10分の早送りで確かめる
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
  await page.evaluate(() => { game.frozen = true; });

  // ---- 数値（config.js の値が、指定どおりか） ----
  const nums = await page.evaluate(() => {
    const E = CONFIG.enemies;
    return {
      fastHp: E.fast.hp, fastRatio: E.fast.speed / E.rat.speed,
      largeHp: E.large.hp, largeRatio: E.large.speed / E.rat.speed,
      captainHp: E.captain.hp, bossHp: E.boss.hp,
      limit: CONFIG.timeLimit, captainAt: CONFIG.spawn.captainAt, bossAt: CONFIG.spawn.bossAt,
    };
  });
  check('早ネズミ: 体力10・速さ1.5倍', nums.fastHp === 10 && Math.abs(nums.fastRatio - 1.5) < 1e-9, `hp=${nums.fastHp}, ratio=${nums.fastRatio}`);
  check('大ネズミ: 体力100・速さ0.6倍', nums.largeHp === 100 && Math.abs(nums.largeRatio - 0.6) < 1e-9, `hp=${nums.largeHp}, ratio=${nums.largeRatio}`);
  check('大ネズミ隊長: 体力300・3分と6分に出現', nums.captainHp === 300 && nums.captainAt.join() === '180,360', `captainAt=${nums.captainAt}`);
  check('ボス: 体力600・1プレイ10分', nums.bossHp === 600 && nums.limit === 600, `bossAt=${nums.bossAt}`);

  // ---- A: ガトリングを止めて、10分まで生き残る → 時間切れでクリア。ボスも出ている ----
  const runA = await page.evaluate(() => {
    game.start();
    game.eventTimer = 1e9; // ランダムイベント（隊長接近）で隊長が増えないよう、この検査では止める
    game.enemies.timer = 0.5;
    game.player.gatling.update = () => {}; // 撃たない（ボスを倒さない）
    while (game.screen === 'play' && game.time < 700) {
      if (game.levelUp) game.chooseUpgrade(0);
      game.player.hp = 1e9;               // 体力は減らさない（時間の流れだけを見る）
      game.simulate(1);
    }
    const log = game.enemies.log;
    return {
      screen: game.screen,
      time: game.time,
      captains: log.filter((x) => x.kind === 'captain').map((x) => x.t),
      bosses: log.filter((x) => x.kind === 'boss').map((x) => x.t),
      kinds: [...new Set(log.map((x) => x.kind))].sort(),
    };
  });
  check('10分で自動的にクリアになる', runA.screen === 'clear' && Math.abs(runA.time - 600) < 0.05, `screen=${runA.screen}, time=${runA.time.toFixed(2)}`);
  check('大ネズミ隊長が3分・6分に出る', runA.captains.length === 2 && Math.abs(runA.captains[0] - 180) < 1 && Math.abs(runA.captains[1] - 360) < 1, `captains=${runA.captains}`);
  check('ボスが9分に出る', runA.bosses.length === 1 && Math.abs(runA.bosses[0] - 540) < 1, `bosses=${runA.bosses}`);
  // 撃たない場合は敵が上限(80)で止まるので、種類の割合は抽選関数で確かめる
  const pick = await page.evaluate(() => {
    const m = new EnemyManager();
    const count = { rat: 0, fast: 0, large: 0 };
    for (let i = 0; i < 4000; i++) count[m.pickKind(400)]++;
    const early = new EnemyManager();
    const e0 = { rat: 0, fast: 0, large: 0 };
    for (let i = 0; i < 2000; i++) e0[early.pickKind(10)]++;
    return { late: count, early: e0 };
  });
  check('序盤はネズミだけ', pick.early.fast === 0 && pick.early.large === 0 && pick.early.rat > 0, JSON.stringify(pick.early));
  check('5分以降は早ネズミ・大ネズミも出る', pick.late.fast > 0 && pick.late.large > 0, JSON.stringify(pick.late));

  // ---- B: ボスを倒す → 9分過ぎでも、その時点でクリア ----
  const runB = await page.evaluate(() => {
    game.start();
    game.enemies.timer = 1e9;
    game.enemies.list = [];
    game.enemies.bossSpawned = true; // 通常の出現は止める（ボスだけ見る）
    game.input.fire = () => true;    // 射撃ボタンを押したままにする
    const b = new Boss(game.player.x + 300, game.player.y);
    b.hp = 5;                        // ガトリングで倒せる
    game.enemies.list.push(b);
    while (game.screen === 'play' && game.time < 100) {
      if (game.levelUp) game.chooseUpgrade(0);
      game.simulate(0.5);
    }
    return { screen: game.screen, time: game.time, bossDown: game.bossDown };
  });
  check('ボスを倒すとクリア', runB.screen === 'clear' && runB.bossDown && runB.time < 100, `screen=${runB.screen}, t=${runB.time.toFixed(1)}`);

  // ---- ボスの動き: 近づく → 突撃 → 休み を繰り返す。吸い込みで猫が引かれる ----
  const boss = await page.evaluate(() => {
    game.start();
    game.enemies.timer = 1e9;
    game.enemies.list = [];
    game.enemies.bossSpawned = true;
    game.player.gatling.update = () => {};
    const b = new Boss(game.player.x + 350, game.player.y);
    b.hp = 1e9;
    game.enemies.list.push(b);
    const seen = [];
    for (let i = 0; i < 60 * 8; i++) {
      game.simulate(1 / 60);
      if (seen[seen.length - 1] !== b.phase) seen.push(b.phase);
    }
    // 吸い込みの確認: 猫を止めて、ボスの近くに置く
    game.player.x = b.x + 150; game.player.y = b.y;
    b.phase = 'rest'; b.phaseLeft = 10; // 動かさずに吸い込みだけ見る
    const d0 = Math.hypot(b.x - game.player.x, b.y - game.player.y);
    game.simulate(0.5);
    const d1 = Math.hypot(b.x - game.player.x, b.y - game.player.y);
    return { seen: seen.join('>'), d0, d1 };
  });
  check('ボスは 近づく→突撃→休み を繰り返す', boss.seen.includes('approach') && boss.seen.includes('charge') && boss.seen.includes('rest'), boss.seen);
  check('吸い込みで猫が引き寄せられる', boss.d1 < boss.d0 - 20, `d0=${boss.d0.toFixed(1)} d1=${boss.d1.toFixed(1)}`);

  // ---- ボスの見た目（スクリーンショット・人が見る用） ----
  await page.evaluate(() => {
    game.start();
    game.enemies.timer = 1e9;
    game.enemies.list = [];
    game.enemies.bossSpawned = true;
    const b = new Boss(game.player.x + 220, game.player.y - 120);
    b.phase = 'charge'; b.phaseLeft = 1; b.dirX = -1; b.dirY = 0;
    game.enemies.list.push(b);
    game.player.gatling.update = () => {};
    game.simulate(0.05);
  });
  await page.waitForTimeout(100);
  await page.screenshot({ path: path.join(__dirname, '..', 'docs', 'screenshots', 'm4-boss.png') });

  check('起動・操作でエラーなし', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILED`);
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
