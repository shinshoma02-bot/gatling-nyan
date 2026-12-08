// おやつポイント・永続強化の保存と購入・エンドレスの開始と終わりを確認する
// 実行: node tests/perm-endless.js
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

  // 設定の値は、ページの中から読む
  const C = await page.evaluate(() => ({
    perm: Object.fromEntries(['boots', 'cool', 'bullet', 'magnet', 'hp'].map((k) => [k, CONFIG.perm[k]])),
    maxLevel: CONFIG.perm.maxLevel,
    perXp: CONFIG.points.perXp,
    rampSec: CONFIG.endless.rampSec,
    spawnPerStep: CONFIG.endless.spawnPerStep,
    hpPerStep: CONFIG.endless.hpPerStep,
    playerHp: CONFIG.player.hp,
    magnetRange: CONFIG.player.magnetRange,
  }));

  // ---- 1. 素の状態: 買った強化が無ければ、数値は従来どおり ----
  const base = await page.evaluate(() => {
    const fx = upgradeEffects({});
    return { boots: fx.bootsMul, magnet: fx.magnet, dmg: fx.dmgMul, cool: game.player.gatling.overheatLength(), hp: game.player.maxHp };
  });
  check('素の移動速度・磁石・威力・体力は従来どおり', base.boots === 1 && base.magnet === C.magnetRange && base.dmg === 1 && base.hp === C.playerHp, JSON.stringify(base));
  check('素の状態の強化は全部 0 段階', await page.evaluate(() => PERM_IDS.every((id) => game.save.perm[id] === 0)));

  // ---- 2. おやつポイント: 拾った経験値のおやつの分が、プレイの終わりに貯まる ----
  await page.evaluate(() => { game.start(); game.totalXp = 50.7; endRun('over'); });
  const earned = await page.evaluate(() => ({ earned: game.earned, points: game.save.points }));
  check('拾った経験値の分だけポイントが貯まる（50.7→50pt）', earned.points === 50 * C.perXp && earned.earned === 50 * C.perXp, JSON.stringify(earned));
  check('結果に今回の獲得分が出る（game.earned）', earned.earned === 50);
  // 続けても二重に数えない（同じプレイで endRun を重ねても増えない）
  await page.evaluate(() => { game.totalXp = 60; endRun('over'); });
  check('同じプレイで二重に数えない（増えた分だけ）', (await page.evaluate(() => game.save.points)) === 60 * C.perXp && (await page.evaluate(() => game.earned)) === 10 * C.perXp);

  // ---- 3. 保存: 再読み込みしても残る ----
  await page.reload();
  await page.waitForTimeout(300);
  const reloaded = await page.evaluate(() => game.save.points);
  check('ポイントは再読み込みでも残る', reloaded === 60 * C.perXp, String(reloaded));
  const stored = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)), SAVE_KEY);
  check('ポイントと強化の欄が保存される', stored.points === 60 * C.perXp && stored.perm && stored.perm.boots === 0);

  // ---- 4. 購入: ポイントを使い、段階が上がり、次のプレイから効く ----
  await page.evaluate(() => { game.save.points = 100000; writeSave(); });
  const price0 = await page.evaluate(() => permPrice('boots', 0));
  const bought = await page.evaluate(() => { const before = game.save.points; const ok = buyPerm('boots'); return { ok, spent: before - game.save.points, lv: game.save.perm.boots }; });
  check('買うとポイントが減り、段階が1つ上がる', bought.ok && bought.lv === 1 && bought.spent === price0, JSON.stringify(bought));
  check('値段は段階ごとに高くなる', (await page.evaluate(() => permPrice('boots', 1))) > price0);

  await page.evaluate(() => { game.start(); });
  const boosted = await page.evaluate(() => upgradeEffects({}).bootsMul);
  check('買った移動速度は次のプレイから効く（+4%）', Math.abs(boosted - (1 + C.perm.boots.per)) < 1e-9, String(boosted));

  // 体力・磁石・威力・冷却も、買った分だけ効く
  const eff = await page.evaluate(() => {
    game.save.perm.hp = 2; game.save.perm.magnet = 1; game.save.perm.bullet = 3; game.save.perm.cool = 4;
    game.start();
    const fx = upgradeEffects({});
    return { maxHp: game.player.maxHp, magnet: fx.magnet, dmg: fx.dmgMul, cool: game.player.gatling.overheatLength() };
  });
  check('体力アップ・磁石・威力・冷却が買った分だけ効く', eff.maxHp === C.playerHp + 2 * C.perm.hp.per && eff.magnet === C.magnetRange + C.perm.magnet.per && Math.abs(eff.dmg - (1 + 3 * C.perm.bullet.per)) < 1e-9 && eff.cool < 3 && eff.cool > 0, JSON.stringify(eff));

  // 段階の上限と、ポイント不足
  const capped = await page.evaluate(() => {
    game.save.perm.hp = CONFIG.perm.maxLevel;
    const atMax = buyPerm('hp');
    game.save.perm.hp = 0; game.save.perm.cool = 0; game.save.points = 0;
    const poor = buyPerm('cool');
    return { atMax, poor, lv: game.save.perm.cool };
  });
  check('最大段階では買えない', capped.atMax === false);
  check('ポイントが足りないと買えない（段階も増えない）', capped.poor === false && capped.lv === 0);

  // 強化画面が開いて、買うボタンが出る（ポイント不足は押せない）
  await page.evaluate(() => { game.save.points = 100000; game.save.perm = { boots: 0, cool: 0, bullet: 0, magnet: 0, hp: 0 }; doAction('shop'); });
  check('強化画面に入れる', (await page.evaluate(() => game.screen)) === 'shop');
  await page.waitForTimeout(150);   // 画面を1コマ描いて、ボタンを作る
  const shopBtns = await page.evaluate(() => game.buttons.filter((b) => b.action && b.action.startsWith('buy:')).length);
  check('強化画面に5つの買うボタン', shopBtns === 5, String(shopBtns));
  await page.evaluate(() => { game.save.points = 0; });
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(outDir, 'shop.png') });
  await page.evaluate(() => { game.save.points = 100000; });
  await page.evaluate(() => doAction('shopBack'));
  check('もどるでタイトルへ', (await page.evaluate(() => game.screen)) === 'title');

  // ---- 5. エンドレス: クリアのあと「エンドレスで続ける」で続く。時間で終わらない。体力0で終わる ----
  await page.evaluate(() => { game.start(); game.totalXp = 20; endRun('clear'); });
  const scoreAtClear = await page.evaluate(() => game.score());
  await page.waitForTimeout(2600);   // ボタンは数え終わってから出る（数え上げは約2秒）
  const clearButtons = await page.evaluate(() => game.buttons.map((b) => b.action));
  check('クリアの結果に「エンドレスで続ける」と「おわる」', clearButtons.includes('endless') && clearButtons.includes('title') && !clearButtons.includes('start'), clearButtons.join(','));
  await page.screenshot({ path: path.join(outDir, 'result-clear-endless.png') });

  await page.evaluate(() => doAction('endless'));
  check('エンドレスに入ると、また遊べる', (await page.evaluate(() => game.screen)) === 'play' && (await page.evaluate(() => game.endless)));
  await page.evaluate(() => { game.player.hp = 1e6; game.time = CONFIG.timeLimit + 5; });
  await page.evaluate(() => game.simulate(3));
  check('エンドレス中は10分で終わらない', (await page.evaluate(() => game.screen)) === 'play');
  check('エンドレスの時間が進む', (await page.evaluate(() => game.endlessT)) > 2.9);
  const scoreAfter = await page.evaluate(() => game.score());
  check('クリアの点は続けても残る（スコアが減らない）', scoreAfter >= scoreAtClear, `${scoreAtClear} -> ${scoreAfter}`);

  // 強さは時間とともに上がる（素の数値は変えず、段階ごとに上乗せ）
  const ramp = await page.evaluate((c) => {
    const keep = game.endlessT;
    game.endlessT = c.rampSec;
    const s1 = endlessSpawnMul(), h1 = endlessHpMul();
    game.endlessT = c.rampSec * 3;
    const s3 = endlessSpawnMul(), h3 = endlessHpMul();
    game.endlessT = keep;
    return { s1, h1, s3, h3 };
  }, C);
  check('エンドレスは段階ごとに出現・体力が上がる', Math.abs(ramp.s1 - (1 + C.spawnPerStep)) < 1e-9 && Math.abs(ramp.h3 - (1 + 3 * C.hpPerStep)) < 1e-9 && ramp.s3 > ramp.s1, JSON.stringify(ramp));
  check('エンドレスでは雑魚の体力が段階で上がる（素の数値は変えない）', await page.evaluate(() => {
    const keep = game.endlessT;
    game.endlessT = CONFIG.endless.rampSec * 2;   // 2段階目
    game.enemies.spawn('rat', game.player, stage, game.time);
    const r = game.enemies.list[game.enemies.list.length - 1];
    game.endlessT = keep;
    return Math.abs(r.maxHp - CONFIG.enemies.rat.hp * (1 + 2 * CONFIG.endless.hpPerStep)) < 1e-9;
  }));

  // 体力0で終わる → 最長生存時間が保存される
  await page.evaluate(() => { game.player.hp = 0; });
  await page.evaluate(() => game.simulate(0.2));
  // 倒れた後のアニメを終わらせる
  await page.evaluate(() => game.simulate(3));
  const over = await page.evaluate(() => ({ screen: game.screen, best: game.save.endless.living, run: game.endlessRun }));
  check('体力0でエンドレスが終わる', over.screen === 'over', over.screen);
  check('エンドレスの最長生存時間が保存される', over.best >= 3 && over.run === true, JSON.stringify(over));
  const hasBest = await page.evaluate(() => game.save.endless.living);
  check('最長生存時間は再読み込み後も残る', (await (async () => { await page.reload(); await page.waitForTimeout(300); return page.evaluate(() => game.save.endless.living); })()) === hasBest);

  // タイトル（強化・おやつポイント・エンドレス最長が見える）
  await page.evaluate(() => { game.screen = 'title'; game.titleT = 999; });
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(outDir, 'title-perm.png') });

  check('起動エラーなし', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
  console.log(failures === 0 ? '\nすべて合格' : `\n失敗 ${failures} 件`);
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
