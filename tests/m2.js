// M2 動作確認: node tests/m2.js
// 連射の加速・オーバーヒート（時間と停止）・移動減速・ネズミの撃破・体力0の扱いを数値で確認する
const path = require('path');
const fs = require('fs');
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
  // 乱数を決まった並びにする（ネズミの出方・弾のばらつきで、たまに落ちないように。毎回同じ流れで確かめる）
  await page.addInitScript(() => {
    let a = 20260101;
    Math.random = () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  });
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await page.goto(url);
  await page.waitForTimeout(200);
  await page.evaluate(() => { game.frozen = true; game.start(); game.input.fire = () => true; }); // 射撃ボタンを押したままにする

  // ---- 連射の加速（ガトリング単体・1/60秒刻み） ----
  // 目標を正面の固定位置に置いて、撃ち続ける
  const gun = await page.evaluate(() => {
    const g = new Gatling();
    const origin = { x: 0, y: 0 };
    const target = { x: 1000, y: 0 };
    const bullets = [];
    const dt = 1 / 60;
    const rateStart = g.rate();
    let t = 0;
    const shotTimes = [];
    let lastShots = 0;
    // 最大回転（3秒）まで、その後の1秒
    while (t < 4) {
      g.update(dt, target, origin, bullets);
      t += dt;
      if (g.shots !== lastShots) { shotTimes.push(t); lastShots = g.shots; }
    }
    const shotsIn3s = shotTimes.filter((x) => x <= 3).length;
    const shotsLastSec = shotTimes.filter((x) => x > 3).length;
    return { rateStart, rateMax: g.rate(), shotsIn3s, shotsLastSec, spin: g.spin };
  });
  check('撃ち始めの連射 2 発/秒', gun.rateStart === 2, `rate=${gun.rateStart}`);
  check('最大連射 12 発/秒', Math.abs(gun.rateMax - 12) < 1e-9, `rate=${gun.rateMax}`);
  // 2→12 を3秒で直線に上げた時の発数 = (2+12)/2 × 3 = 21
  check('3秒で約21発（加速が直線で効いている）', gun.shotsIn3s >= 20 && gun.shotsIn3s <= 22, `shots=${gun.shotsIn3s}`);
  check('最大到達後は1秒で約12発', gun.shotsLastSec >= 11 && gun.shotsLastSec <= 13, `shots=${gun.shotsLastSec}`);

  // ---- オーバーヒート（最大連射が6秒続くと、2.5秒撃てない） ----
  const oh = await page.evaluate(() => {
    const g = new Gatling();
    const origin = { x: 0, y: 0 };
    const target = { x: 1000, y: 0 };
    const bullets = [];
    const dt = 1 / 600; // 細かく刻んで時刻の誤差を小さくする
    let t = 0;
    let ohStart = null;
    let ohEnd = null;
    let shotsDuringOh = 0;
    let wasOh = false;
    let prevShots = 0;
    while (t < 20) {
      g.update(dt, target, origin, bullets);
      t += dt;
      if (g.overheated && !wasOh) ohStart = t;
      if (!g.overheated && wasOh) ohEnd = t;
      if (g.overheated && g.shots !== prevShots) shotsDuringOh++;
      wasOh = g.overheated;
      prevShots = g.shots;
    }
    return { ohStart, ohEnd, shotsDuringOh, count: g.overheatCount };
  });
  // 撃ち始めから3秒で最大、そこから6秒で発動 = 9秒目
  check('オーバーヒート発動は約9秒目（最大到達後6秒）', oh.ohStart !== null && Math.abs(oh.ohStart - 9) < 0.05, `t=${oh.ohStart && oh.ohStart.toFixed(3)}`);
  check('オーバーヒートは約2.5秒', oh.ohEnd !== null && oh.ohStart !== null && Math.abs((oh.ohEnd - oh.ohStart) - 2.5) < 0.05, `len=${oh.ohEnd && oh.ohStart && (oh.ohEnd - oh.ohStart).toFixed(3)}`);
  check('オーバーヒート中は1発も撃たない', oh.shotsDuringOh === 0, `shots=${oh.shotsDuringOh}`);
  check('オーバーヒートは1回だけ数える', oh.count === 1, `count=${oh.count}`);

  // ---- 回転中（発射中）の移動減速（最大回転で CONFIG.gatling.firingSpeedMul 倍）----
  const slow = await page.evaluate(() => {
    const p = new Player(600, 900);
    p.gatling.spin = 1;
    const v1 = p.speed();
    p.gatling.spin = 0;
    const v0 = p.speed();
    return { v0, v1 };
  });
  check('撃ち始め（回転0）は 144 px/s', Math.abs(slow.v0 - 144) < 1e-9, `v=${slow.v0}`);
  check('最大回転は 144 × 0.6（firingSpeedMul）= 86.4 px/s', Math.abs(slow.v1 - 144 * 0.6) < 1e-6, `v=${slow.v1.toFixed(2)}`);

  // ---- ネズミ: 毛玉2発（20）で倒れる・体当たりで体力が減る ----
  const rat = await page.evaluate(() => {
    game.enemies.timer = 1e9; // 出現を止める（小さなテストのため）
    game.enemies.list = [];
    game.player.x = 600; game.player.y = 900; game.player.hp = 100;
    const r = new Rat(600 + 260, 900); // 射程(420)の内側、体当たりの距離の外
    r.speed = 0; // 動かさずに撃たれる様子を見る
    game.enemies.list.push(r);
    game.simulate(1.2);
    return { hp: r.hp, dead: r.dead, kills: game.enemies.kills, shots: game.player.gatling.shots, playerHp: game.player.hp };
  });
  check('ネズミは毛玉2発（20）で倒れる', rat.dead && rat.kills === 1, `hp=${rat.hp}, kills=${rat.kills}, shots=${rat.shots}`);
  check('撃ち合い中は体力が減らない', rat.playerHp === 100, `hp=${rat.playerHp}`);

  // ---- 体当たりのダメージと体力0のゲームオーバー ----
  const dead = await page.evaluate(() => {
    game.start();
    game.enemies.list = [];
    game.player.x = 600; game.player.y = 900; game.player.hp = 5;
    game.player.gatling.overheated = false; // 撃ち合いの影響を外す
    const r = new Rat(600 + 20, 900);       // すぐ隣（体当たり）
    r.speed = 0;
    r.takeDamage = () => {};                // 撃たれないように
    game.enemies.list.push(r);
    game.simulate(0.1);
    const fallen = game.dying !== null;          // 倒れるアニメの途中
    game.simulate(downTotalSec() + 0.01);        // 倒れ切ったら結果へ
    return { hp: game.player.hp, over: game.over, fallen };
  });
  check('体当たりで体力が減り、倒れてから0で終わる', dead.over && dead.hp === 0 && dead.fallen, `hp=${dead.hp}, over=${dead.over}, fallen=${dead.fallen}`);

  // ---- 実プレイ風: 敵を出しながら10秒、スクリーンショット ----
  await page.evaluate(() => {
    game.start();
    game.enemies.list = [];
    game.enemies.timer = 0.5;
    game.player.hp = 100;
    game.player.x = 600; game.player.y = 900;
  });
  // 体力は0.1秒ごとに満たす（ネズミの当たりは乱数で変わるので、偶然の負けで落ちないように）。撃破の流れだけを見る
  await page.evaluate(() => { for (let i = 0; i < 80; i++) { game.player.hp = 100; game.simulate(0.1); } });
  const mid = await page.evaluate(() => ({
    kills: game.enemies.kills, enemies: game.enemies.list.length, shots: game.player.gatling.shots,
    hp: game.player.hp, spin: game.player.gatling.spin, over: game.over,
  }));
  check('10秒の実戦: 撃破がある・途中で終わらない', mid.kills > 0 && !mid.over, JSON.stringify(mid));
  await page.waitForTimeout(100);
  await page.screenshot({ path: path.join(outDir, 'm2-battle.png') });

  // オーバーヒートの見た目（舌・残り秒数）
  await page.evaluate(() => { game.player.gatling.overheated = true; game.player.gatling.overheatLeft = 1.8; });
  await page.evaluate(() => game.simulate(0.05));
  await page.screenshot({ path: path.join(outDir, 'm2-overheat.png') });

  check('起動・実戦でエラーなし', errors.length === 0, errors.join(' | '));

  await browser.close();
  console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILED`);
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
