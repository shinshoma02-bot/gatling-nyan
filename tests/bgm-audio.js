// BGMの音源の確認（実際の OGG を読む）: node tests/bgm-audio.js
// file:// では音源を読まないので、ここでは一時的な HTTP サーバーを立てて、本物の音源を読ませる
// 確かめること: 2曲とも読める・ループ位置が正しい・プレイ開始→ボス出現→撃破→停止・音OFFで音量0
const path = require('path');
const http = require('http');
const fs = require('fs');
const { chromium } = require('playwright');
const root = path.join(__dirname, '..');
let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`);
  if (!ok) failures++;
}

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.ogg': 'audio/ogg', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  const p = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/, '') || 'index.html');
  fs.readFile(p, (err, data) => {
    if (err) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' });
    res.end(data);
  });
});

// 音源（assets/bgm/）がまだ無い時の404は想定内（無音で続く）。その分だけ、エラーから外す
function withoutBgmMissing(list, n) {
  const out = [];
  let left = n;
  for (const t of list) {
    if (left > 0 && /status of 404/.test(t)) { left--; continue; }
    out.push(t);
  }
  return out;
}

server.listen(0, '127.0.0.1', async () => {
  const port = server.address().port;
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  let bgm404 = 0;
  page.on('response', (r) => { if (r.status() === 404 && r.url().includes('/assets/bgm/')) bgm404++; });
  await page.goto(`http://127.0.0.1:${port}/index.html`);
  await page.waitForTimeout(300);

  // 1) 本物の音源を読む（通常戦闘・ボス）
  await page.evaluate(() => { localStorage.clear(); game.start(); game.frozen = true; game.enemies.list = []; Bgm.setMode('main'); });
  await page.waitForFunction(() => Bgm.cache.main !== undefined, null, { timeout: 20000 });
  await page.evaluate(() => { Bgm.setMode('boss'); });
  await page.waitForFunction(() => Bgm.cache.boss !== undefined, null, { timeout: 20000 });
  const info = await page.evaluate(() => {
    const m = Bgm.cache.main, b = Bgm.cache.boss;
    return {
      mainOk: !!m, bossOk: !!b,
      mainDur: m && m.buffer.duration, mainLoop: m && [m.loopStart, m.loopEnd],
      bossDur: b && b.buffer.duration, bossLoop: b && [b.loopStart, b.loopEnd],
    };
  });
  check('通常戦闘の曲（イクスゲイナー）を読める', info.mainOk && info.mainDur > 230, `長さ ${info.mainDur && info.mainDur.toFixed(1)}s`);
  check('ボス曲（Edge of the galaxy）を読める', info.bossOk && info.bossDur > 95, `長さ ${info.bossDur && info.bossDur.toFixed(1)}s`);
  check('通常戦闘のループ位置（約15.0s〜約193.7s）', info.mainOk && Math.abs(info.mainLoop[0] - 663639 / 44100) < 0.01 && Math.abs(info.mainLoop[1] - 8540173 / 44100) < 0.01, JSON.stringify(info.mainLoop));
  check('ボス曲のループ位置（0s〜約98.9s）', info.bossOk && Math.abs(info.bossLoop[1] - 4360320 / 44100) < 0.01, JSON.stringify(info.bossLoop));

  // 2) 流れ: プレイ開始→通常、ボス出現→ボス曲、撃破→停止、音OFF→音量0、ON→戻る
  await page.evaluate(() => { game.frozen = false; localStorage.clear(); game.start(); game.enemies.list = []; game.enemies.timer = 1e9; });
  await page.evaluate(() => { Bgm.setMode('main'); game.frozen = true; game.simulate(0.02); });
  await page.waitForTimeout(300);
  const playing = await page.evaluate(() => ({ cur: Bgm.cur && Bgm.cur.name, loop: Bgm.cur && Bgm.cur.src.loop, state: Sound.ac && Sound.ac.state, gain: Bgm.master && Bgm.master.gain.value }));
  check('プレイ開始で通常戦闘の曲が鳴る（ループ）', playing.cur === 'main' && playing.loop === true, JSON.stringify(playing));
  await page.evaluate(() => { game.enemies.spawn('boss', game.player, stage, game.time); game.simulate(0.02); });
  await page.waitForTimeout(1500);
  const bossOn = await page.evaluate(() => Bgm.cur && Bgm.cur.name);
  check('ボス登場でボス曲に切り替わる', bossOn === 'boss', String(bossOn));
  await page.evaluate(() => { game.bossDown = true; game.enemies.list = []; game.simulate(0.02); });
  await page.waitForTimeout(1500);
  const afterBoss = await page.evaluate(() => Bgm.cur);
  check('ボス撃破で曲が止まる', afterBoss === null, String(afterBoss));
  await page.evaluate(() => { game.bossDown = false; Bgm.setMode('main'); game.simulate(0.02); });
  await page.waitForTimeout(800);
  await page.evaluate(() => { Sound.enabled = false; Bgm.update(); });
  await page.waitForTimeout(500);
  const off = await page.evaluate(() => Bgm.master.gain.value);
  check('音OFFで音が消える（音量0）', off < 0.01, String(off));
  await page.evaluate(() => { Sound.enabled = true; Bgm.update(); });
  await page.waitForTimeout(500);
  const on = await page.evaluate(() => Bgm.master.gain.value);
  check('音ONで音量が戻る', Math.abs(on - 0.1) < 0.01, String(on));

  // 3) タイトル曲・リザルト曲（本物の音源）と、画面に合わせた切り替え: タイトル→プレイ→リザルト→タイトル
  // 戦闘の途中の更新が曲を戦闘曲に戻さないよう、先にタイトル画面へ戻す
  await page.evaluate(() => { game.screen = 'title'; game.frozen = true; localStorage.clear(); Bgm.setMode('title'); });
  await page.waitForFunction(() => Bgm.cache.title !== undefined, null, { timeout: 20000 });
  const titleInfo = await page.evaluate(() => {
    const t = Bgm.cache.title;
    return { ok: !!t, dur: t && t.buffer.duration, loop: t && [t.loopStart, t.loopEnd] };
  });
  check('タイトル曲（Sonorously Box）を読める', titleInfo.ok && titleInfo.dur > 70, `長さ ${titleInfo.dur && titleInfo.dur.toFixed(1)}s`);
  check('タイトル曲のループ位置（約0.8s〜約64.5s）', titleInfo.ok && Math.abs(titleInfo.loop[0] - 35286 / 44100) < 0.01 && Math.abs(titleInfo.loop[1] - 2843093 / 44100) < 0.01, JSON.stringify(titleInfo.loop));
  await page.waitForFunction(() => Bgm.cur && Bgm.cur.name === 'title', null, { timeout: 5000 });
  check('タイトル表示中はタイトル曲が鳴る', true);

  await page.evaluate(() => { doAction('start'); });
  await page.waitForFunction(() => Bgm.cur && Bgm.cur.name === 'main', null, { timeout: 5000 });
  check('プレイ開始で戦闘曲に切り替わる', true);

  await page.evaluate(() => { endRun('clear'); });
  await page.waitForFunction(() => Bgm.cache.result !== undefined, null, { timeout: 20000 });
  const resultInfo = await page.evaluate(() => {
    const r = Bgm.cache.result;
    return { ok: !!r, dur: r && r.buffer.duration, loop: r && [r.loopStart, r.loopEnd] };
  });
  check('リザルト曲（Stardrops）を読める', resultInfo.ok && resultInfo.dur > 130, `長さ ${resultInfo.dur && resultInfo.dur.toFixed(1)}s`);
  check('リザルト曲のループ位置（約22.4s〜約120.0s）', resultInfo.ok && Math.abs(resultInfo.loop[0] - 987856 / 44100) < 0.01 && Math.abs(resultInfo.loop[1] - 5298676 / 44100) < 0.01, JSON.stringify(resultInfo.loop));
  await page.waitForFunction(() => Bgm.cur && Bgm.cur.name === 'result', null, { timeout: 5000 });
  check('クリアのリザルトでリザルト曲が鳴る', true);

  await page.evaluate(() => { doAction('title'); });
  await page.waitForFunction(() => Bgm.cur && Bgm.cur.name === 'title', null, { timeout: 5000 });
  check('タイトルへ戻るとタイトル曲に戻る', true);

  await page.evaluate(() => { Sound.enabled = false; Bgm.update(); });
  await page.waitForTimeout(500);
  const off2 = await page.evaluate(() => Bgm.master.gain.value);
  check('音OFFでタイトル曲も消える', off2 < 0.01, String(off2));
  await page.evaluate(() => { Sound.enabled = true; Bgm.update(); });
  await page.waitForTimeout(500);
  const on2 = await page.evaluate(() => Bgm.master.gain.value);
  check('音ONでタイトル曲の音量が戻る', Math.abs(on2 - 0.1) < 0.01, String(on2));

  await page.screenshot({ path: path.join(root, 'docs', 'screenshots', 'bgm-title.png') });
  check('エラーなし', withoutBgmMissing(errors, bgm404).length === 0, withoutBgmMissing(errors, bgm404).join(' | '));
  await browser.close();
  server.close();
  console.log(failures ? `\n${failures} failed` : '\nall passed');
  process.exit(failures ? 1 : 0);
});
