// ねらいの吸着・ガイドの確認: node tests/aim-assist.js
// 角度の内に敵がいる時だけ弾が寄る、いない時はまっすぐ、自動ねらいは変わらない、射程外は吸着しない、
// ガイドは手動ねらいで撃っている間だけ出る、を確かめる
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
  await page.evaluate(() => { game.start(); game.frozen = true; game.enemies.timer = 1e9; });

  // 猫の右側に敵を置いて、弾の向きを調べる（角度は atan2(vy, vx)）
  const R = await page.evaluate(() => {
    const p = game.player;
    const A = CONFIG.gatling.aimAssist;
    const near = (ang, dist) => { const r = new Rat(p.x + Math.cos(ang) * dist, p.y + Math.sin(ang) * dist); r.speed = 0; return r; };
    // 手動の向きで1発撃つ（吸着先の角度は main.js と同じ関数で決める）
    const fireManual = (manual, enemies) => {
      const g = p.gatling;
      g.manual = true;
      g.aim = manual;
      g.assistTo = aimAssistAngle(p, manual, enemies);
      const bullets = [];
      g.fire(p, bullets);
      return { angle: Math.atan2(bullets[0].vy, bullets[0].vx), assistTo: g.assistTo };
    };
    const out = {};
    // 1) ねらいから 5.7度ずれた所に敵（±12度の内）→ 弾は敵の方へ寄る（まっすぐ撃った時より0に近い）
    game.enemies.list = [near(0, 200)];
    const a = fireManual(0.1, game.enemies.list);
    out.inCone = a.assistTo !== null && Math.abs(a.angle - 0.05) < 1e-6 && Math.abs(a.angle) < 0.1;
    out.inConeAngle = a.angle;
    // 2) 角度の外（約28度）の敵 → 吸着しない。弾はねらいの方向へまっすぐ
    game.enemies.list = [near(0, 200)];
    const b = fireManual(0.5, game.enemies.list);
    out.outCone = b.assistTo === null && Math.abs(b.angle - 0.5) < 1e-9;
    out.outConeAngle = b.angle;
    // 3) 敵がいない → まっすぐ
    game.enemies.list = [];
    const c = fireManual(-1.0, game.enemies.list);
    out.none = c.assistTo === null && Math.abs(c.angle + 1.0) < 1e-9;
    // 4) 射程の外の敵は吸着しない
    game.enemies.list = [near(0, CONFIG.gatling.range + 50)];
    const d = fireManual(0.05, game.enemies.list);
    out.outRange = d.assistTo === null;
    // 5) 倒れた敵は吸着しない
    const dead = near(0, 200); dead.dead = true;
    game.enemies.list = [dead];
    const e = fireManual(0.05, game.enemies.list);
    out.dead = e.assistTo === null;
    // 6) 自動ねらいの時は、吸着の設定があっても向きは変わらない（最寄りの敵の方向）
    const g = p.gatling;
    g.manual = false;
    g.assistTo = 0.8;
    g.aim = 0;
    const bullets = [];
    g.fire(p, bullets);
    out.auto = Math.abs(Math.atan2(bullets[0].vy, bullets[0].vx)) < 1e-9;
    // 7) 角度の幅は設定で決まる（±12度）
    out.cone = A.coneDeg;
    // 8) ガイド: 手動で撃っている間だけ
    g.manual = true; g.firing = true; g.aim = 0.3;
    out.guideOn = aimGuideOn(p);
    g.firing = false;
    out.guideNotFiring = !aimGuideOn(p);
    g.manual = false; g.firing = true;
    out.guideAuto = !aimGuideOn(p);
    g.firing = false; g.manual = false; g.assistTo = null;
    return out;
  });
  check('角度内に敵がいると、弾が敵の方へ寄る', R.inCone, `angle=${R.inConeAngle.toFixed(4)}`);
  check('角度の外に敵がいると、吸着せずまっすぐ撃つ', R.outCone, `angle=${R.outConeAngle.toFixed(4)}`);
  check('敵がいない時は、ねらいの方向へまっすぐ撃つ', R.none);
  check('射程の外の敵は吸着しない', R.outRange);
  check('倒れた敵は吸着しない', R.dead);
  check('自動ねらいの時は、吸着の設定があっても変わらない', R.auto);
  check('吸着の角度は設定で決まる（±12度）', R.cone === 12, `${R.cone}`);
  check('ガイドは手動ねらいで撃っている間だけ出る', R.guideOn && R.guideNotFiring && R.guideAuto);

  // 画面で確かめる: 手動ねらいで撃っている時（ガイドと、寄せられた弾）
  await page.evaluate(() => {
    game.enemies.list = [];
    const r = new Rat(game.player.x + 260 * Math.cos(0.1), game.player.y + 260 * Math.sin(0.1));
    r.speed = 0;
    game.enemies.list = [r];
    game.input.fire = () => true;
    const g = game.player.gatling;
    // 時間は進めない（進めると、ねらいの入力が無いので手動が解除される）。描きだけ確かめる
    g.manual = true; g.aim = 0.15; g.firing = true;
  });
  await page.waitForTimeout(100);
  await page.screenshot({ path: path.join(__dirname, '..', 'docs', 'screenshots', 'aim-guide.png') });

  check('エラーなし', errors.length === 0, errors.join(' / '));
  await browser.close();
  console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILED`);
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
