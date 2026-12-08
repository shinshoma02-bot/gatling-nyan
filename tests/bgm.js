// BGMの確認: node tests/bgm.js
// 音源ファイルが無くても落ちない・ボス出現で切り替わる・撃破で止まる・音OFFで消える・ループ位置を読める
// （音源ファイルは assets/bgm/ に置く。まだ無いので、ここでは仕組みだけを確かめる）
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
  page.on('pageerror', (e) => errors.push(e.message));
  // 音源が読めないときのエラーは想定内（無音で続く）。file:// では fetch できないのでここに来る
  const expectedMissing = (t) => /Fetch API cannot load|assets\/bgm\//.test(t);
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(url);
  await page.waitForTimeout(300);

  // 1) ループ位置の読み取り（Vorbis コメントの LOOPSTART・LOOPLENGTH）
  const loop = await page.evaluate(() => {
    const rate = 44100;
    const head = [0x01, 0x76, 0x6f, 0x72, 0x62, 0x69, 0x73, 0, 0, 0, 0, 2, rate & 255, (rate >> 8) & 255, (rate >> 16) & 255, 0];
    const comment = Array.from('LOOPSTART=1000\0LOOPLENGTH=2000\0').map((c) => (typeof c === 'string' ? c.charCodeAt(0) : c));
    const bytes = new Uint8Array([...Array(20).fill(0x20), ...head, ...Array.from('LOOPSTART=1000').map((c) => c.charCodeAt(0)), 0, ...Array.from('LOOPLENGTH=2000').map((c) => c.charCodeAt(0)), 0]);
    return Bgm.parseLoop(bytes);
  });
  check('ループ位置を読める（サンプル→秒）', loop && Math.abs(loop.start - 1000 / 44100) < 1e-9 && Math.abs(loop.end - 3000 / 44100) < 1e-9, JSON.stringify(loop));

  // 2) 音源が無くても、遊べる（落ちない・無音のまま）
  await page.evaluate(() => { localStorage.clear(); game.start(); game.frozen = true; game.enemies.list = []; });
  await page.evaluate(() => { Bgm.setMode('main'); });
  await page.waitForTimeout(500);
  const missing = await page.evaluate(() => ({ mode: Bgm.mode, cached: Bgm.cache.main, screen: game.screen }));
  check('音源が無くても遊べる（落ちない）', missing.screen === 'play', JSON.stringify(missing));

  // 3) ボス出現で boss、撃破で止まる（音源の有無に関わらず、切り替えの指示が正しい）
  await page.evaluate(() => { game.enemies.list = []; game.simulate(0.02); });
  const mainNow = await page.evaluate(() => Bgm.mode);
  check('普通の時は通常戦闘の曲', mainNow === 'main', mainNow);
  await page.evaluate(() => { game.enemies.spawn('boss', game.player, stage, game.time); game.simulate(0.02); });
  const bossNow = await page.evaluate(() => Bgm.mode);
  check('ボスがいる間はボス曲に切り替わる', bossNow === 'boss', bossNow);
  await page.evaluate(() => { game.bossDown = true; game.enemies.list = []; game.simulate(0.02); });
  const afterBoss = await page.evaluate(() => Bgm.mode);
  check('ボス撃破で止まる', afterBoss === null, String(afterBoss));

  // 4) 音OFFで全体の音量が0になる（効果音と連動）
  await page.evaluate(() => { game.bossDown = false; game.enemies.list = []; Bgm.setMode('main'); Sound.enabled = false; Bgm.update(); });
  await page.waitForTimeout(300);
  const off = await page.evaluate(() => Bgm.master ? Bgm.master.gain.value : -1);
  check('音OFFで音量0（効果音と連動）', Math.abs(off) < 0.02, String(off));
  await page.evaluate(() => { Sound.enabled = true; Bgm.update(); });
  await page.waitForTimeout(300);
  const on = await page.evaluate(() => (Bgm.master ? Bgm.master.gain.value : -1));
  const want = await page.evaluate(() => CONFIG.bgm.volume);
  check('音ONで音量が戻る', Math.abs(on - want) < 0.02, String(on));

  // 5) 終わりの画面でリザルト曲（tests/bgm-screens.js でも確かめる）
  await page.evaluate(() => { endRun('over'); });
  const endMode = await page.evaluate(() => Bgm.mode);
  check('終わりの画面でリザルト曲に変わる', endMode === 'result', String(endMode));

  // 6) タイトルにクレジット表記
  await page.evaluate(() => { game.screen = 'title'; game.titleT = titleIntroEnd() + 0.1; });
  await page.waitForTimeout(200);
  const credit = await page.evaluate(() => CONFIG.bgm.credit);
  check('クレジット表記の設定がある', credit === 'BGM: MusMus', credit);

  const realErrors = errors.filter((t) => !expectedMissing(t));
  check('エラーなし（音源が無い時のエラーを除く）', realErrors.length === 0, realErrors.join(' | '));
  await browser.close();
  console.log(failures ? `\n${failures} failed` : '\nall passed');
  process.exit(failures ? 1 : 0);
})();
