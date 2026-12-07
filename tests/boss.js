// ボス戦の改良・ヒットストップ・ノックバックの確認: node tests/boss.js
// 1) 突撃の予告（予備動作の赤い帯）と、向きの固定  2) 第2フェーズ（HP半分・脈打ち・突撃2連続・移動が少し速い）
// 3) ヒットストップ（隊長・ボスだけ）  4) ネズミのノックバック（ネズミ・早ネズミだけ、減衰する）
// HP・ダメージの数値は、そのまま CONFIG の値であることも確かめる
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
  await page.evaluate(() => { game.start(); game.frozen = true; game.enemies.list = []; game.player.hp = 1e9; });

  // 1) 予告: 予備動作の間は止まって、向きは最初に決めた方向のまま（猫が動いても変わらない）
  const tel = await page.evaluate(() => {
    const c = CONFIG.enemies.boss;
    const b = new Boss(game.player.x + 400, game.player.y - 200);
    game.enemies.list = [b];
    b.lastGoalX = game.player.x; b.lastGoalY = game.player.y;
    b.phaseLeft = 0.001;
    game.simulate(0.002);                       // 近づく時間が終わり、予備動作へ
    const phase0 = b.phase, dx0 = b.dirX, dy0 = b.dirY, x0 = b.x, y0 = b.y, left0 = b.phaseLeft;
    game.player.x = game.player.x - 300;        // 猫が逃げる
    game.simulate(0.3);
    const midPhase = b.phase, dxMid = b.dirX, dyMid = b.dirY;
    const movedWhileWindup = Math.hypot(b.x - x0, b.y - y0);
    game.simulate(c.windupSec);                 // 予備動作が終わり、突撃へ
    const phaseAfter = b.phase;
    const dirChanged = Math.hypot(b.dirX - dx0, b.dirY - dy0);
    return { phase0, midPhase, phaseAfter, dx0, dy0, dxMid, dyMid, movedWhileWindup, left0, windup: c.windupSec, dirChanged };
  });
  check('1 近づいた後は予備動作に入る', tel.phase0 === 'windup', tel.phase0);
  check('1 予備動作の間は動かない', tel.movedWhileWindup < 0.01, `moved=${tel.movedWhileWindup.toFixed(3)}`);
  check('1 向きは予備動作の始めのまま（猫が動いても変わらない）', Math.abs(tel.dxMid - tel.dx0) < 1e-6 && Math.abs(tel.dyMid - tel.dy0) < 1e-6 && tel.dirChanged < 1e-6);
  check('1 予備動作の後は突撃へ', tel.phaseAfter === 'charge', tel.phaseAfter);

  // 2) 第2フェーズ: HPが半分を切ると入る（ちょうど半分ではまだ）。脈打ちが出る
  const rage = await page.evaluate(() => {
    const b = new Boss(600, 500);
    game.enemies.list = [b];
    const hp0 = b.hp;
    b.takeDamage(b.maxHp * 0.5 - 1);             // まだ半分より上
    const notYet = b.rage;
    b.takeDamage(2);                             // 半分を切った
    return { hp0, notYet, rage: b.rage, rageT: b.rageT, hp: b.hp, maxHp: b.maxHp, pulse: CONFIG.enemies.boss.phase2.pulseSec };
  });
  check('2 HPが半分を切ると第2フェーズ（ちょうど半分ではまだ）', rage.notYet === false && rage.rage === true, `hp=${rage.hp}/${rage.maxHp}`);
  check('2 移行の時に脈打ちが出る', rage.rageT > 0 && rage.rageT <= rage.pulse + 1e-6);
  check('2 HPの数値は従来どおり（ボスHP600）', rage.maxHp === 600 && rage.hp0 === 600, `hp0=${rage.hp0}`);

  // 2b) 行動の順番: 通常は突撃の後に休み、第2フェーズは突撃が2連続で、そのあと休み
  const seq = async (isRage) => page.evaluate((isRage) => {
    game.enemies.list = [];
    game.player.x = 200; game.player.y = 900;   // 近すぎず遠すぎず
    const b = new Boss(1500, 300);
    b.rage = isRage;
    game.enemies.list = [b];
    const seen = [];
    for (let i = 0; i < 60 * 9; i++) {
      game.player.x = 200; game.player.y = 900;  // 猫の位置はそのまま（吸い込みで動いても戻す）
      b.lastGoalX = game.player.x; b.lastGoalY = game.player.y;
      game.simulate(1 / 60);
      if (seen[seen.length - 1] !== b.phase) seen.push(b.phase);
      if (b.dead) break;
    }
    return seen;
  }, isRage);
  const seqN = await seq(false);
  const seqR = await seq(true);
  check('2 通常は突撃の後に休む', seqN.join('>').includes('charge>rest') && !seqN.join('>').includes('charge>windup'), seqN.join('>'));
  check('2 第2フェーズは突撃が2連続（間に予備動作を挟み、そのあと休む）', seqR.join('>').includes('charge>windup>charge>rest'), seqR.join('>'));

  // 2c) 第2フェーズでは近づく速さが少し上がる（同じ時間で進む距離）
  const speed = await page.evaluate(() => {
    const dist = (isRage) => {
      const b = new Boss(600, 300);              // 家具のない、まっすぐな通り道
      b.rage = isRage; b.phase = 'approach'; b.phaseLeft = 10;
      game.enemies.list = [b];
      game.player.x = 600; game.player.y = 1000;
      const x0 = b.x, y0 = b.y;
      for (let i = 0; i < 30; i++) { b.update(1 / 60, game.player, stage); }
      return Math.hypot(b.x - x0, b.y - y0);
    };
    return { n: dist(false), r: dist(true), mul: CONFIG.enemies.boss.phase2.approachSpeedMul };
  });
  check('2 第2フェーズは近づく速さが少し上がる', Math.abs(speed.r / speed.n - speed.mul) < 0.05, `ratio=${(speed.r / speed.n).toFixed(3)}`);

  // 3) ヒットストップ: 隊長・ボスに毛玉が当たった時だけ、当たった両者を一瞬凍結
  const stop = await page.evaluate(() => {
    game.enemies.list = [];
    const b = new Boss(game.player.x + 500, game.player.y);
    b.phase = 'approach'; b.phaseLeft = 10;
    game.enemies.list = [b];
    const bullet = new Bullet(b.x - b.radius - 10, b.y, 0);
    game.bullets = [bullet];
    const x0 = b.x;
    game.simulate(1 / 60);
    const frozenBoss = Math.abs(b.x - x0) < 1e-9;
    const bossStop = b.stopT;
    const bulletStopped = bullet.stopT;
    // 次のコマには、凍結が解けて動く
    const x1 = b.x;
    game.simulate(1 / 60);
    const movedAfter = Math.abs(b.x - x1) > 0;
    // ネズミは凍結しない
    game.enemies.list = [];
    const r = new Rat(game.player.x + 300, game.player.y, 'rat');
    game.enemies.list = [r];
    game.bullets = [new Bullet(r.x - r.radius - 10, r.y, 0)];
    game.simulate(1 / 60);
    return { frozenBoss, bossStop, bulletStopped, movedAfter, ratStop: r.stopT, ms: CONFIG.feedback.large.hitStopMs };
  });
  check('3 隊長・ボスに当たると、当たった両者が1コマ凍結する（毛玉にも凍結の時間が付く）', stop.frozenBoss && stop.bulletStopped > 0, `ms=${stop.ms}`);
  check('3 凍結は10〜20ms（設定）', stop.ms >= 10 && stop.ms <= 20, `${stop.ms}ms`);
  check('3 凍結が解けると、また動く', stop.movedAfter);
  check('3 ネズミには凍結は付かない', stop.ratStop === 0);

  // 4) ノックバック: ネズミ・早ネズミだけ。毛玉の向きに下がり、減衰する。大ネズミ・隊長・ボスには付かない
  const kb = await page.evaluate(() => {
    const out = {};
    for (const kind of ['rat', 'fast', 'large', 'captain']) {
      game.enemies.list = [];
      const r = new Rat(600, 500, kind);
      r.takeDamage(1, 1, 0);                      // 右向きの毛玉が当たった
      const kx = r.kx;
      game.enemies.list = [r];
      let total = 0;
      // 追いかけ先は「今の自分の位置」（読むたびに変わる）にして、押される分だけを見る
      const goal = { get x() { return r.x; }, get y() { return r.y; } };
      for (let i = 0; i < 60; i++) {
        const x0 = r.x;
        r.update(1 / 60, goal, stage);
        total += r.x - x0;
      }
      out[kind] = { kx, total, after: r.kx };
    }
    return out;
  });
  check('4 ネズミ・早ネズミは押される（3px/コマ）', kb.rat.kx === 3 && kb.fast.kx === 3, `rat=${kb.rat.kx}`);
  check('4 押された分は減衰して、だいたい12pxで止まる', Math.abs(kb.rat.total - 12) < 0.5 && kb.rat.after === 0, `total=${kb.rat.total.toFixed(2)}`);
  check('4 大ネズミ・隊長には付かない', kb.large.kx === 0 && kb.captain.kx === 0 && kb.large.total === 0 && kb.captain.total === 0);

  // 数値（従来の値のまま）
  const nums = await page.evaluate(() => ({ hp: CONFIG.enemies.boss.hp, dmg: CONFIG.enemies.boss.chargeDamage, cd: CONFIG.enemies.boss.chargeCooldown, chargeSpeed: CONFIG.enemies.boss.chargeSpeed, chargeSec: CONFIG.enemies.boss.chargeSec, restSec: CONFIG.enemies.boss.restSec }));
  check('数値は従来どおり（ボスHP600・突撃ダメ20・突撃の速さ420）', nums.hp === 600 && nums.dmg === 20 && nums.chargeSpeed === 420 && nums.chargeSec === 1.2 && nums.restSec === 1.0, JSON.stringify(nums));

  // スクリーンショット 1: 突撃の予告（赤い帯）
  await page.evaluate(() => {
    game.start(); game.frozen = true;
    game.enemies.list = [];
    const b = new Boss(game.player.x + 260, game.player.y - 280);
    b.lastGoalX = game.player.x; b.lastGoalY = game.player.y;
    b.phaseLeft = 0.001;
    game.enemies.list = [b];
    game.simulate(0.002);
    game.simulate(0.4);                          // 予備動作の終わり近く（赤い帯が濃い）
  });
  await page.waitForTimeout(120);
  await page.screenshot({ path: path.join(outDir, 'boss-telegraph.png') });

  // スクリーンショット 2: 第2フェーズへの移行（脈打ち）
  await page.evaluate(() => {
    game.start(); game.frozen = true;
    game.enemies.list = [];
    const b = new Boss(game.player.x + 200, game.player.y - 200);
    game.enemies.list = [b];
    b.takeDamage(b.maxHp * 0.5 + 0.5);            // 半分を切った（移行）
    game.simulate(0.1);                           // 被弾の白い点滅が終わるまで進める
    b.clock = 1 / 12;                             // 脈打ちの「赤い拍」に合わせる
    b.rageT = CONFIG.enemies.boss.phase2.pulseSec * 0.5;
    game.simulate(0.001);
    Feedback.update(0.1);
  });
  await page.waitForTimeout(120);
  await page.screenshot({ path: path.join(outDir, 'boss-phase2.png') });

  check('エラー（コンソール・例外）なし', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
  console.log(failures === 0 ? 'ALL PASS' : `${failures} FAILED`);
  process.exit(failures === 0 ? 0 : 1);
})();
