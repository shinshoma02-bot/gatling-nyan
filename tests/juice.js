// 手応えの演出3件の確認: node tests/juice.js
// 1) 当たった瞬間の小さな変形（つぶれて跳ねる・約0.1秒で戻る。全敵・当たり判定は変えない）
// 2) おやつの経験値の数字が HUD へ飛び、着いて弾む（レベルアップは大きく）
// 3) ボス撃破・レベルアップで一瞬だけ寄る（数%。ボス撃破はスローと同じ時間）
// 数値（HP・ダメージ・経験値）は変えていないことも確かめる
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
  await page.waitForTimeout(300);
  await page.evaluate(() => { game.start(); game.frozen = true; game.enemies.list = []; });

  // 1) 当たった瞬間の変形
  const sq = await page.evaluate(() => {
    game.enemies.list = [];
    const r = new Rat(game.player.x + 200, game.player.y, 'rat');
    game.enemies.list = [r];
    const hp0 = r.hp, radius0 = r.radius;
    r.takeDamage(3);
    const at0 = hitSquashScale(r.squashT);
    game.simulate(0.03);                    // つぶれている途中
    const mid = hitSquashScale(r.squashT);
    const t1 = r.squashT;
    game.simulate(0.12);                    // 0.1秒を過ぎたら元に戻っている
    const after = hitSquashScale(r.squashT);
    game.enemies.list = [];
    // ボスも同じ
    game.enemies.spawn('boss', game.player, stage, game.time);
    const b = game.enemies.list.find((e) => e.kind === 'boss');
    b.takeDamage(10);
    const bossSq = b.squashT;
    game.enemies.list = [];
    return { at0, mid, after, t1, hpDrop: hp0 - r.hp, radiusSame: r.radius === radius0, bossSq, cfg: CONFIG.feedback.small.squashSec, amp: CONFIG.feedback.small.squashAmp };
  });
  check('1 当たった瞬間は変形がまだ 1（直後は元の形）', Math.abs(sq.at0.sx - 1) < 1e-9 && Math.abs(sq.at0.sy - 1) < 1e-9);
  check('1 途中はつぶれる（縦が縮み、横が広がる）', sq.mid.sy < 0.99 && sq.mid.sx > 1.01, `sx=${sq.mid.sx.toFixed(3)} sy=${sq.mid.sy.toFixed(3)}`);
  check('1 約0.1秒で元に戻る', Math.abs(sq.after.sx - 1) < 1e-9 && Math.abs(sq.after.sy - 1) < 1e-9 && sq.t1 >= 0);
  check('1 ボスにも付く（変形の時間が立つ）', sq.bossSq === sq.cfg, `bossSq=${sq.bossSq}`);
  check('1 当たり判定・ダメージは変わらない（ネズミHP20→17、半径は同じ）', sq.hpDrop === 3 && sq.radiusSame);

  // 2) おやつの経験値の数字が HUD へ飛ぶ
  const fly = await page.evaluate(() => {
    game.enemies.list = [];
    game.snacks = [];
    Feedback.reset();
    const p = game.player;
    const xp0 = game.xp, lv0 = game.level;
    game.snacks.push(new Snack(p.x, p.y, 1));
    game.simulate(0.001);                   // 拾う
    const f = Feedback.flies[0];
    const got = game.xp - xp0;
    const target = hudXpTarget(1280);
    const flyCount = Feedback.flies.length;
    const v = f ? f.v : null;
    const toHud = f ? Math.abs(f.tx - target.x) < 1e-9 && Math.abs(f.ty - target.y) < 1e-9 : false;
    // 途中・着いた後
    Feedback.update(0.2);
    const midT = f ? f.t : null;
    const midX = f ? f.sx + (f.tx - f.sx) * (f.t / CONFIG.feedback.medium.xpFlySec) ** 2 : null;
    Feedback.update(CONFIG.feedback.medium.xpFlySec);
    const arrived = f ? f.t >= CONFIG.feedback.medium.xpFlySec : false;
    Feedback.update(CONFIG.feedback.medium.xpPopSec + 0.02);
    const gone = Feedback.flies.length === 0;
    // 描けること（例外が出ないこと）
    const cv = document.createElement('canvas'); cv.width = 400; cv.height = 300;
    const c2 = cv.getContext('2d');
    Feedback.xpFly(100, 100, 300, 50, 5, false);
    Feedback.drawFlies(c2);
    Feedback.flies = [];
    // レベルアップの拾い方（あと1で上がる）。3択の画面が開くので、後で閉じる
    game.xp = game.xpNeed() - 1;
    const lv1 = game.level;
    game.snacks.push(new Snack(p.x, p.y, 1));
    game.simulate(0.001);
    const lvFly = Feedback.flies[Feedback.flies.length - 1];
    game.levelUp = null; game.pendingLevels = 0;   // 3択の画面を閉じる（開いている間は時間が止まる）
    return { got, v, flyCount, toHud, midT, arrived, gone, levelUpBig: !!(lvFly && lvFly.big), leveled: game.level > lv1, lv0, cfgXp: 1 };
  });
  check('2 拾った経験値は今までどおり（数字は変わらない）', fly.got === 1, `got=${fly.got}`);
  check('2 拾うと数字が1つ、HUD へ飛び始める', fly.flyCount === 1 && fly.v === 1, `count=${fly.flyCount} v=${fly.v}`);
  check('2 飛び先は HUD の経験値バー（右上）', fly.toHud);
  check('2 着いたら弾んで、そのあと消える', fly.arrived && fly.gone);
  check('2 レベルアップの拾い方は「大きい」数字で飛ぶ', fly.levelUpBig && fly.leveled);

  // 3) 寄り（ズームの打撃）
  const zoom = await page.evaluate(() => {
    game.levelUp = null; game.pendingLevels = 0;
    Feedback.reset();
    Feedback.zoomPunch(0.4, 0.04);
    const s0 = Feedback.zoomScale();
    Feedback.update(0.2);
    const sMid = Feedback.zoomScale();
    Feedback.update(0.25);
    const sEnd = Feedback.zoomScale();
    Feedback.reset();
    // ボス撃破の寄り（スローと組）
    game.enemies.list = [];
    game.enemies.spawn('boss', game.player, stage, game.time);
    const b = game.enemies.list.find((e) => e.kind === 'boss');
    b.takeDamage(99999);
    game.simulate(0.001);
    const bossZ = { amt: Feedback.zoomAmt, dur: Feedback.zoomDur, slowT: Feedback.slowT > 0 };
    game.enemies.list = [];
    Feedback.reset();
    // 通常の敵の撃破では寄らない
    const r = new Rat(game.player.x + 150, game.player.y, 'rat');
    game.enemies.list = [r];
    r.takeDamage(999);
    game.simulate(0.001);
    const ratZoom = Feedback.zoomT;
    game.enemies.list = [];
    Feedback.reset();
    Feedback.levelUp(0, 0);
    const lvZ = { amt: Feedback.zoomAmt, dur: Feedback.zoomDur };
    Feedback.reset();
    return { s0, sMid, sEnd, bossZ, ratZoom, lvZ, cfgBoss: CONFIG.feedback.large.zoomAmt, cfgBossSec: CONFIG.feedback.large.zoomSec, slowSec: CONFIG.feedback.large.slowSec, cfgLv: CONFIG.feedback.medium.zoomAmt };
  });
  check('3 寄りは一瞬（最初は 1、途中で大きく、終われば 1）', zoom.s0 === 1 && zoom.sMid > 1 && zoom.sEnd === 1, `${zoom.s0} ${zoom.sMid.toFixed(4)} ${zoom.sEnd}`);
  check('3 寄る量は数%（5%以下）', zoom.sMid <= 1.05, `max=${zoom.sMid.toFixed(4)}`);
  check('3 ボス撃破で寄る（大・4%）。スローと同じ時間', zoom.bossZ.amt === zoom.cfgBoss && zoom.bossZ.dur === zoom.slowSec && zoom.bossZ.slowT, JSON.stringify(zoom.bossZ));
  check('3 通常の敵の撃破では寄らない', zoom.ratZoom === 0, `zoomT=${zoom.ratZoom}`);
  check('3 レベルアップで寄る（中・2%）', zoom.lvZ.amt === zoom.cfgLv && zoom.lvZ.dur > 0, JSON.stringify(zoom.lvZ));

  // 数値は変えていない
  const nums = await page.evaluate(() => ({ rat: CONFIG.enemies.rat.hp, dmg: CONFIG.bullet.damage, ratXp: CONFIG.snackTier[CONFIG.dropTier.rat].xp, boss: CONFIG.enemies.boss.hp }));
  check('数値は従来どおり（ネズミHP20・毛玉ダメージ10）', nums.rat === 20 && nums.dmg === 10, JSON.stringify(nums));

  // 見た目の確認用の1枚（経験値の数字が飛ぶ途中・変形の途中）
  await page.evaluate(() => {
    game.start(); game.frozen = true; game.enemies.list = [];
    Feedback.reset();
    const p = game.player;
    const r = new Rat(p.x - 110, p.y - 40, 'rat');
    game.enemies.list = [r];
    r.takeDamage(3);
    game.simulate(0.03);
    game.snacks = [new Snack(p.x + 150, p.y - 120, 3)];
    game.snacks[0].x = p.x + 150; game.snacks[0].y = p.y - 120;
    game.simulate(0.001);
    Feedback.update(0.18);
  });
  await page.waitForTimeout(120);
  await page.screenshot({ path: path.join(__dirname, '..', 'docs', 'screenshots', 'juice-fly.png') });

  check('エラー（コンソール・例外）なし', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
  console.log(failures === 0 ? 'ALL PASS' : `${failures} FAILED`);
  process.exit(failures === 0 ? 0 : 1);
})();
