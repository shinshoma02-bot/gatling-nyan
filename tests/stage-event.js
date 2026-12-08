// ステージ選択・解放・保存・ステージごとのハイスコア・ランダムイベント・夜の公園の明かりを確認する
// 実行: node tests/stage-event.js
const path = require('path');
const { chromium } = require('playwright');
const outDir = path.join(__dirname, '..', 'docs', 'screenshots');
const url = 'file://' + path.join(__dirname, '..', 'index.html');
const SAVE_KEY = 'gatling-nyan.save';
let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`);
  if (!ok) failures++;
}

(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await page.goto(url);
  await page.waitForTimeout(300);

  // 設定の値は、ページの中から読む（この画面の外の CONFIG は見えない）
  const C = await page.evaluate(() => ({
    dur: CONFIG.events.durationSec,
    rushMul: CONFIG.events.rush.spawnMul,
    treatMul: CONFIG.events.treat.dropMul,
    captainCount: CONFIG.events.captain.count,
    living: CONFIG.stages[0].spawnMul,
    parkDark: CONFIG.stages.find((s) => s.id === 'park').dark,
    kinds: ['rush', 'treat', 'captain'],
  }));

  // ---- 1. 最初はリビングだけ開いている ----
  const first = await page.evaluate(() => ({
    stageId: game.stageId,
    unlocked: game.save.unlocked,
    bounds: stage.bounds,
    obstacles: stage.obstacles.length,
  }));
  check('最初のステージはリビング', first.stageId === 'living', first.stageId);
  check('最初はリビングだけ開いている', first.unlocked.living === true && first.unlocked.garden === false && first.unlocked.park === false, JSON.stringify(first.unlocked));
  check('リビングの歩ける範囲は壁の内側', first.bounds.x0 === 0 && first.obstacles === 6, `obstacles=${first.obstacles}`);

  // ---- 2. 開いていないステージへは、ステージボタンで行けない ----
  await page.evaluate(() => doAction('stage'));
  check('開いているのがリビングだけなら、切り替えない', (await page.evaluate(() => game.stageId)) === 'living');

  // ---- 3. リビングをクリアすると、庭が開き、保存される ----
  await page.evaluate(() => { game.start(); game.enemies.kills = 5; endRun('clear'); });
  const afterClear = await page.evaluate(() => ({ unlocked: game.save.unlocked, cleared: game.save.cleared }));
  check('クリアで庭が開く', afterClear.unlocked.garden === true && afterClear.unlocked.park === false, JSON.stringify(afterClear.unlocked));
  check('クリア済みが記録される', afterClear.cleared.living === true);
  const stored = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)), SAVE_KEY);
  check('解放とクリアが保存される', stored.unlocked.garden === true && stored.cleared.living === true);

  // ---- 4. ステージを切り替える。ハイスコアはステージごと ----
  await page.evaluate(() => { game.screen = 'title'; });
  await page.evaluate(() => doAction('stage'));
  const toGarden = await page.evaluate(() => ({ id: game.stageId, bg: stage.bg && stage.bg.image }));
  check('ステージボタンで庭へ', toGarden.id === 'garden', toGarden.id);
  check('庭の絵が設定されている', toGarden.bg === 'assets/stage-garden.png');
  await page.evaluate(() => { game.start(); game.enemies.kills = 1; endRun('over'); });
  const hi = await page.evaluate(() => game.save.hi);
  check('庭の記録はリビングの記録と別に保存される', hi.garden > 0 && hi.living === 0 || hi.garden !== hi.living, JSON.stringify(hi));

  // ---- 5. 再読み込みしても、選んだステージと解放が残る ----
  await page.reload();
  await page.waitForTimeout(300);
  const reloaded = await page.evaluate(() => ({ id: game.stageId, unlocked: game.save.unlocked, hi: game.hiscore, saved: game.save.hi.garden }));
  check('再読み込みで選んだステージが残る', reloaded.id === 'garden', reloaded.id);
  check('再読み込みで解放が残る', reloaded.unlocked.garden === true);
  check('再読み込みで庭のハイスコアが残る', reloaded.hi === reloaded.saved && reloaded.hi > 0, String(reloaded.hi));

  // ---- 6. 庭をクリアすると、夜の公園が開く。3つ目まで巡る ----
  await page.evaluate(() => { game.start(); endRun('clear'); });
  const parkOpen = await page.evaluate(() => game.save.unlocked.park === true);
  check('庭をクリアで夜の公園が開く', parkOpen);
  await page.evaluate(() => { game.screen = 'title'; doAction('stage'); });
  const toPark = await page.evaluate(() => game.stageId);
  check('ステージボタンは開いたステージを順に回る', toPark === 'park', toPark);
  await page.evaluate(() => doAction('stage'));
  check('最後の次は最初（リビング）へ戻る', (await page.evaluate(() => game.stageId)) === 'living');

  // ---- 7. ランダムイベント: 始まりと、時間で終わる ----
  await page.evaluate(() => { game.start(); game.eventTimer = 0.05; });
  await page.evaluate(() => game.simulate(0.2));
  const started = await page.evaluate(() => ({ ev: game.event, banner: game.eventBanner }));
  check('イベントが始まる', started.ev !== null && C.kinds.includes(started.ev.kind), JSON.stringify(started.ev));
  check('始まりの帯が出る', started.banner !== null);
  await page.evaluate(() => { game.player.hp = 1e6; }); // 途中で倒れると結果の画面で時間が止まるので、体力を多くして待つ
  await page.evaluate((d) => game.simulate(d + 0.5), C.dur);
  check('20秒でイベントが終わる', (await page.evaluate(() => game.event)) === null);

  // ---- 8. ボスがいる間は、イベントを始めない ----
  await page.evaluate(() => { game.start(); game.enemies.spawn('boss', game.player, stage, game.time); game.eventTimer = 0; });
  await page.evaluate(() => game.simulate(0.5));
  check('ボスがいる間はイベントを始めない', (await page.evaluate(() => game.event)) === null);

  // ---- 9. ネズミラッシュ: 出現の速さが3倍（ステージの倍率と掛かる） ----
  await page.evaluate(() => { game.start(); game.event = { kind: 'rush', left: 10 }; game.eventTimer = 999; });
  await page.evaluate(() => game.simulate(0.05));
  const rush = await page.evaluate(() => game.spawnRate);
  check('ネズミラッシュは出現が3倍', Math.abs(rush - C.rushMul * C.living) < 1e-9, String(rush));

  // ---- 10. おやつフィーバー: おやつが3倍で落ちる ----
  await page.evaluate(() => { game.start(); game.event = { kind: 'treat', left: 10 }; game.eventTimer = 999; });
  const dropped = await page.evaluate(() => {
    const before = game.snacks.length;
    game.dropSnack({ x: 500, y: 500, kind: 'rat' });
    return game.snacks.length - before;
  });
  check('おやつフィーバーは3つ落ちる', dropped === C.treatMul, String(dropped));

  // ---- 11. 隊長接近: 隊長が1体増える ----
  await page.evaluate(() => { game.start(); game.eventTimer = 999; });
  const captains = await page.evaluate(() => {
    const before = game.enemies.list.filter((e) => e.kind === 'captain').length;
    startEvent('captain');
    return game.enemies.list.filter((e) => e.kind === 'captain').length - before;
  });
  check('隊長接近で隊長が1体増える', captains === C.captainCount, String(captains));

  // ---- 12. 夜の公園: 暗くして、猫のまわりだけ明るい（絵が読めて、描画が落ちない） ----
  await page.evaluate(() => { game.stageId = 'park'; stage.setStage('park'); game.start(); });
  await page.waitForTimeout(300);
  await page.evaluate(() => game.simulate(0.5));
  await page.screenshot({ path: path.join(outDir, 'stage-park-night.png') });
  check('夜の公園は暗さの設定がある', C.parkDark > 0);

  // ---- 13. 庭の見た目（絵が読めている） ----
  await page.evaluate(() => { game.stageId = 'garden'; stage.setStage('garden'); game.start(); });
  await page.waitForTimeout(400);
  const gardenLoaded = await page.evaluate(() => stage.bgImage['assets/stage-garden.png'].complete && stage.bgImage['assets/stage-garden.png'].naturalWidth > 0);
  check('庭の絵が読み込まれている', gardenLoaded);
  await page.evaluate(() => game.simulate(3));
  await page.screenshot({ path: path.join(outDir, 'stage-garden.png') });

  check('起動エラーなし', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
  console.log(failures === 0 ? '\nすべて合格' : `\n失敗 ${failures} 件`);
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
