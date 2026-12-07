// 演出の確認: node tests/feedback.js
// 被ダメ（画面の赤・HP点滅）、ダメージの数字、レベルアップのキラキラ、オーバーヒートの点滅、
// 音OFFで鳴らないこと、数値が変わっていないこと、スクリーンショットを確認する
const path = require('path');
const { chromium } = require('playwright');
const outDir = path.join(__dirname, '..', 'docs', 'screenshots');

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
  const F = await page.evaluate(() => CONFIG.feedback);

  // 1) 数字・被ダメ・レベルアップ・オーバーヒートの状態
  const s = await page.evaluate(() => {
    game.start();
    game.enemies.timer = 1e9;
    game.frozen = true;
    const out = {};
    const hpBefore = game.player.hp;
    for (let i = 0; i < 30; i++) Feedback.hit(100, 100, 2);
    out.popupCap = Feedback.popups.length;
    Feedback.reset();

    game.lastHp = game.player.hp + 10;
    game.player.hp -= 10;
    game.simulate(1 / 60);
    out.hurtOn = Feedback.hurtT > 0;
    out.hpBlink = Feedback.hpBlinkT > 0;

    Feedback.levelUp(100, 100);
    out.sparks = Feedback.sparks.length;
    out.flash = Feedback.flashT > 0;

    Feedback.overheatStart();
    out.heatBlink = Feedback.heatBlinkT > 0;

    // 時間が経つと消える
    Feedback.hit(50, 50, 3);
    Feedback.hurt();
    Feedback.levelUp(50, 50);
    Feedback.update(2);
    out.afterPopups = Feedback.popups.length;
    out.afterHurt = Feedback.hurtT;
    out.afterSparks = Feedback.sparks.length;
    out.afterFlash = Feedback.flashT;
    out.afterHeat = Feedback.heatBlinkT;

    out.hpChangedBy = hpBefore - game.player.hp;
    return out;
  });
  check('数字は多くても上限（16）で止まる', s.popupCap === F.popupMax, `${s.popupCap}`);
  check('被ダメで画面の赤とHP点滅が始まる', s.hurtOn && s.hpBlink);
  check('レベルアップでキラキラが出る', s.sparks === F.sparkCount, `${s.sparks}`);
  check('レベルアップで画面が一瞬明るくなる', s.flash);
  check('オーバーヒートの始まりで熱ゲージが点滅する', s.heatBlink);
  check('時間が経つと数字・赤・キラキラ・点滅が消える',
    s.afterPopups === 0 && s.afterHurt === 0 && s.afterSparks === 0 && s.afterFlash === 0 && s.afterHeat === 0);
  check('被ダメの量は変わらない（演出だけ）', s.hpChangedBy === 10, `${s.hpChangedBy}`);

  // 2) 音OFFのとき鳴らない・ONのとき鳴る（オシレーターの数で確認）
  const sound = await page.evaluate(() => {
    Sound.ensure();
    const ac = Sound.ac;
    if (!ac) return { ok: false };
    let n = 0;
    const orig = ac.createOscillator.bind(ac);
    ac.createOscillator = () => { n++; return orig(); };
    Sound.enabled = false;
    Sound.play('overheat');
    Sound.play('levelup');
    const off = n;
    Sound.enabled = true;
    Sound.play('overheat');
    const on = n - off;
    ac.createOscillator = orig;
    return { ok: true, off, on };
  });
  check('音OFFのとき警告音・レベルアップ音は鳴らない', sound.ok && sound.off === 0, `${sound.off}`);
  check('音ONのとき警告音が鳴る', sound.ok && sound.on > 0, `${sound.on}`);

  // 3) スクリーンショット: 被ダメ（端が赤・HP点滅・数字）、レベルアップ（キラキラ・明るさ）
  await page.evaluate(() => {
    game.start();
    game.enemies.timer = 1e9;
    game.frozen = true;
    game.player.hp = 45;
    Feedback.reset();
    Feedback.hurt();
    Feedback.hit(game.player.x + 34, game.player.y - 60, 4);
    Feedback.hit(game.player.x - 20, game.player.y - 90, 2);
    Feedback.hpBlinkT = 0.3;
    Feedback.hurtT = CONFIG.feedback.hurtSec * 0.7;
  });
  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(outDir, 'fb-hurt.png') });

  await page.evaluate(() => {
    Feedback.reset();
    Feedback.levelUp(game.player.x, game.player.y - 40);
    Feedback.flashT = CONFIG.feedback.flashSec * 0.6;
  });
  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(outDir, 'fb-levelup.png') });

  check('エラーなし', errors.length === 0, errors.join(' / '));
  await browser.close();
  console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILED`);
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
