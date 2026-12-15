// v1.2（G2）の確認: node tests/g2.js
// おやつ磁石 +15px/段（Lv6からは半分・Lv10で実効7.5段＝+112.5px）・サブ武器4種・
// 何度でも取れる小アップ3種（終盤に3択がちゅーるだけにならない）・ショップとルールの数字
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
  const page = await browser.newPage({ viewport: { width: 844, height: 390 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto(url);
  await page.waitForTimeout(300);

  // 1. 永続強化の磁石: 1段 +15px。Lv6からは半分。Lv10 は 7.5段ぶん（+112.5px）
  await page.evaluate(() => { game.save.perm = { boots: 0, cool: 0, bullet: 0, magnet: 0, hp: 0 }; });
  const mag = await page.evaluate(() => {
    const at = (lv) => { game.save.perm.magnet = lv; return permFx().magnet; };
    return { per: CONFIG.perm.magnet.per, l1: at(1), l5: at(5), l6: at(6), l10: at(10), base: CONFIG.player.magnetRange };
  });
  check('磁石の1段は +15px', mag.per === 15 && mag.l1 === 15, `per=${mag.per}, Lv1=${mag.l1}`);
  check('磁石 Lv5 は +75px（今までの段階は1段ずつ）', mag.l5 === 75, `Lv5=${mag.l5}`);
  check('磁石 Lv6 は +82.5px（6段目は半分）', mag.l6 === 82.5, `Lv6=${mag.l6}`);
  check('磁石 Lv10 は +112.5px（実効7.5段ぶん）', mag.l10 === 112.5, `Lv10=${mag.l10}`);
  const totalMag = await page.evaluate(() => {
    game.save.perm.magnet = 10;
    return upgradeEffects({}).magnet;
  });
  check('磁石の素の範囲に、Lv10の上乗せが足される', totalMag === mag.base + 112.5, `magnet=${totalMag}`);

  // 2. サブ武器: 4種すべて持てる（5つ目はない＝4種しかない）
  const subs = await page.evaluate(() => {
    game.subs = new SubWeapons();
    ['matatabi', 'laser', 'tabi'].forEach((t) => game.subs.add(t));
    const ok4 = game.subs.canAdd('nekojarashi');
    game.subs.add('nekojarashi');
    return { max: CONFIG.upgrades.subMax, n: game.subs.list.length, ok4, all: ['matatabi', 'laser', 'tabi', 'nekojarashi'].every((t) => game.subs.get(t)) };
  });
  check('サブ武器の上限は4、4種すべて持てる', subs.max === 4 && subs.n === 4 && subs.ok4 && subs.all, JSON.stringify(subs));

  // 3. 何度でも取れる小アップ: 有限の強化が全部尽きても、3択はちゅーるだけにならない
  const endless = await page.evaluate(() => {
    game.subs = new SubWeapons();
    ['matatabi', 'laser', 'tabi', 'nekojarashi'].forEach((t) => { game.subs.add(t); game.subs.get(t).lv = CONFIG.upgrades.subLvMax; });
    game.subs.get('tabi').lv = CONFIG.sub.tabi.maxLv;
    game.up = { n: { rate: 4, cool: 3, size: 4, boots: 4, magnet: 4, static: 1, giant: 1, long: 1 } };
    const ids = upgradeCandidates(game).map((c) => c.id);
    const picks = [];
    for (let i = 0; i < 200; i++) picks.push(buildChoices(game).map((c) => c.id));
    const badMany = picks.filter((p) => p.filter((id) => id === 'churu').length > 1 || p.length !== 3).length;
    const minorIn = picks.filter((p) => p.some((id) => id.startsWith('minor'))).length;
    const minorAll = picks.filter((p) => p.filter((id) => id.startsWith('minor')).length >= 2).length;
    return { ids, badMany, minorIn, minorAll };
  });
  check('有限候補が尽きても、小アップ3種が候補に残る', ['minorPow', 'minorSpd', 'minorHp'].every((id) => endless.ids.includes(id)), endless.ids.join(','));
  check('有限候補が尽きても、3択は毎回3つ（ちゅーるは1つまで）', endless.badMany === 0, `bad=${endless.badMany}`);
  check('3択の中に、小アップが常に2つ以上入る（ちゅーるだけにならない）', endless.minorAll === 200, `2つ以上=${endless.minorAll}/200, 1つ以上=${endless.minorIn}/200`);

  // 4. 小アップの効き目: 威力 +4%・移動 +3% が重なる。体力 +5 は最大と今の体力に入る
  const eff = await page.evaluate(() => {
    game.save.perm = { boots: 0, cool: 0, bullet: 0, magnet: 0, hp: 0 };
    const base = upgradeEffects({});
    const two = upgradeEffects({ minorPow: 2, minorSpd: 1 });
    return { dmg: two.dmgMul / base.dmgMul, boots: two.bootsMul / base.bootsMul };
  });
  check('威力 +4% を2回 → ×1.08（重なる）', Math.abs(eff.dmg - 1.08) < 1e-9, `×${eff.dmg}`);
  check('移動 +3% を1回 → ×1.03', Math.abs(eff.boots - 1.03) < 1e-9, `×${eff.boots}`);
  const hp = await page.evaluate(() => {
    game.player.maxHp = 100; game.player.hp = 90;
    applyChoice(game, { id: 'minorHp' });
    applyChoice(game, { id: 'minorHp' });
    return { maxHp: game.player.maxHp, hp: game.player.hp, n: game.up.n.minorHp };
  });
  check('体力 +5 を2回 → 最大110・今の体力100（今の体力も +5 ずつ）', hp.maxHp === 110 && hp.hp === 100 && hp.n === 2, JSON.stringify(hp));

  // 5. 描画が壊れない（小アップの絵・文字）
  const draw = await page.evaluate(() => {
    const ctx = document.getElementById('game').getContext('2d');
    game.up = { n: { minorPow: 3 } };
    for (const id of ['minorPow', 'minorSpd', 'minorHp']) drawUpgradeIcon(ctx, id, 50, 50, 20);
    return { text: upgradeLevel(game, { id: 'minorPow' }).text, desc: minorDesc('minorPow') };
  });
  check('小アップの絵と文字が描ける', draw.text === '何度でも取れる' && draw.desc === '毛玉の威力 +4%', JSON.stringify(draw));

  // 6. ショップの数字・ガイドのルール
  const shop = await page.evaluate(() => ({
    magnet: permStepText('magnet'), boots: permStepText('boots'), cool: permStepText('cool'), bullet: permStepText('bullet'), hp: permStepText('hp'),
    rule: guideEntries('rule').map((e) => e.lines.join(' ')).join(' '),
  }));
  check('ショップの数字: 磁石 +15px・移動 +4%・冷却 −6%・威力 +5%・体力 +5', shop.magnet.includes('+15px') && shop.boots.includes('+4%') && shop.cool.includes('−6%') && shop.bullet.includes('+5%') && shop.hp.includes('+5'), JSON.stringify(shop));
  check('ルール: レベルアップの必要経験値・サブ武器4つ・Lv6から半分が書いてある',
    shop.rule.includes(`${await page.evaluate(() => CONFIG.xp.first)}`) && shop.rule.includes('最大 4 つ') && shop.rule.includes('50%（半分）'), shop.rule.slice(0, 80));

  check('エラーなし', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILED`);
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
