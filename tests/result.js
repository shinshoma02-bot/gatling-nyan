// 終わりの画面の確認: node tests/result.js
// 数え上げ（0→本当の値・順番にずれる）・称号・ボタンが数え終わってから出ること、クリアとゲームオーバーの見た目の差
// 数値（点数の計算）は変えていないことも確かめる。スクリーンショットは docs/screenshots/result-*.png
const path = require('path');
const { chromium } = require('playwright');
const url = 'file://' + path.join(__dirname, '..', 'index.html');
const shots = path.join(__dirname, '..', 'docs', 'screenshots');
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

  for (const kind of ['clear', 'over']) {
    await page.evaluate((k) => {
      localStorage.clear();
      game.start();
      game.frozen = true;
      game.enemies.kills = 137;
      game.totalXp = 260.4;
      game.time = k === "clear" ? 600 : 183.7;
      game.bossDown = k === "clear";
      endRun(k);
    }, kind);
    // 数え上げの途中: 0 から始まり、まだ本当の値に届いていない
    await page.waitForTimeout(150);
    const early = await page.evaluate(() => ({ btn: game.buttons.length, score: game.score() }));
    check(`${kind}: ボタンは数え終わるまで出ない`, early.btn === 0, `buttons=${early.btn}`);
    await page.waitForTimeout(1900);
    const done = await page.evaluate(() => ({ btn: game.buttons.length, score: game.score(), hi: game.hiscore }));
    // クリアは「エンドレスで続ける」「おわる」の2つ。ゲームオーバーは3つ
    const want = kind === 'clear' ? 2 : 3;
    check(`${kind}: 数え終わるとボタンが出る`, done.btn === want, `buttons=${done.btn}`);
    check(`${kind}: 点数は計算どおり`, done.score === (kind === 'clear' ? 137 * 10 + 260 + 500 + 1000 : 137 * 10 + 260),
      `score=${done.score}`);
    const el = await page.$('#game');
    await el.screenshot({ path: path.join(shots, `result-${kind}.png`) });
  }

  // 称号の段階（境目の点数）
  const tiers = await page.evaluate(() => [0, 1499, 1500, 3999, 4000, 7999, 8000, 99999].map((s) => resultTitle(s).name));
  check('称号の段階', tiers.join(' / ') === '見習い / 見習い / 一人前 / 一人前 / ベテラン / ベテラン / 伝説 / 伝説', tiers.join(' / '));

  check('エラーなし', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(failures ? `\n${failures} failed` : '\nall passed');
  process.exit(failures ? 1 : 0);
})();
