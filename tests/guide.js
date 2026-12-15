// ガイド（図鑑）の確認: node tests/guide.js
// タイトルから開く・4つのカテゴリの中身（今のゲームのものが全部）・数字（CONFIG と一致）・スクロール・もどる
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

  const clickAction = async (action) => {
    await page.waitForTimeout(80);
    const r = await page.evaluate((a) => {
      const b = game.buttons.find((x) => x.action === a);
      if (!b) return null;
      const c = document.getElementById('game').getBoundingClientRect();
      return { x: c.left + b.x + b.w / 2, y: c.top + b.y + b.h / 2 };
    }, action);
    if (!r) return false;
    await page.mouse.click(r.x, r.y);
    return true;
  };

  // 1. タイトルから開く
  await page.evaluate(() => { game.screen = 'title'; game.titleT = titleIntroEnd() + 0.1; });
  await page.waitForTimeout(120);
  const tb = await page.evaluate(() => game.buttons.map((b) => b.action));
  check('タイトルに「ガイド」ボタンがある', tb.includes('guide'), tb.join(','));
  await clickAction('guide');
  await page.waitForTimeout(100);
  check('ガイドを開くと、ガイドの画面', (await page.evaluate(() => game.screen)) === 'guide');

  // 2. 4つのカテゴリ（今のゲームのものが全部あるか）
  const cats = await page.evaluate(() => ({
    enemy: guideEntries('enemy').map((e) => e.name),
    snack: guideEntries('snack').map((e) => e.name),
    upgrade: guideEntries('upgrade').map((e) => e.name),
    perm: guideEntries('perm').map((e) => e.name),
    rule: guideEntries('rule').map((e) => e.name),
    E: CONFIG.enemies, U: CONFIG.upgrades, P: CONFIG.perm, S: CONFIG.sub, C: CONFIG.crow,
  }));
  const en = cats.E;
  const enemyNames = [en.rat.name, en.fast.name, en.large.name, en.tanuki.name, en.captain.name, cats.C.name, en.boss.name];
  check('敵: ネズミ・早ネズミ・大ネズミ・タヌキ・大ネズミ隊長・カラス・ボス（7種）が全部ある',
    enemyNames.every((n) => cats.enemy.includes(n)) && cats.enemy.length === 7, cats.enemy.join(','));
  check('アイテム: おやつ（小魚）・大きめ・豪華・ボスの落とし物・ちゅーる（5種）',
    cats.snack.length === 5 && cats.snack.includes('ちゅーる') && cats.snack.some((n) => n.includes('小魚')), cats.snack.join(','));
  const upNames = [cats.U.rate.name, cats.U.cool.name, cats.U.size.name, cats.U.boots.name, cats.U.magnet.name, cats.U.churu.name,
    cats.U.static.name, cats.U.giant.name, cats.U.long.name, cats.S.matatabi.name, cats.S.tabi.name, cats.S.laser.name, cats.S.nekojarashi.name,
    cats.U.minorPow.name, cats.U.minorSpd.name, cats.U.minorHp.name];
  check('強化: レベルアップの強化・毛玉の派生・サブ武器・小アップ（3種）が全部ある',
    upNames.every((n) => cats.upgrade.includes(n)) && cats.upgrade.length === 16, cats.upgrade.length + '件');
  check('ルール: 4項目（レベルアップ・サブ武器の上限・永続強化の上限・小アップ）',
    cats.rule.length === 4 && cats.rule.some((n) => n.includes('レベルアップ')) && cats.rule.some((n) => n.includes('サブ武器')) && cats.rule.some((n) => n.includes('永続強化')), cats.rule.join(','));
  const permNames = Object.keys(cats.P).filter((k) => cats.P[k] && cats.P[k].name).map((k) => cats.P[k].name);
  check('永続強化: 5種が全部ある', permNames.length === 5 && permNames.every((n) => cats.perm.includes(n)), cats.perm.join(','));

  // 3. 数字は CONFIG と一致する（説明文に入っている）
  const lines = await page.evaluate(() => {
    const get = (cat, name) => guideEntries(cat).find((e) => e.name === name).lines.join(' ');
    return {
      rat: get('enemy', CONFIG.enemies.rat.name),
      captain: get('enemy', CONFIG.enemies.captain.name),
      churu: get('snack', 'ちゅーる'),
      boss: get('enemy', CONFIG.enemies.boss.name),
      perm: get('perm', CONFIG.perm.boots.name),
      tabi: get('upgrade', CONFIG.sub.tabi.name),
    };
  });
  const cfg = await page.evaluate(() => ({ churu: CONFIG.churu.heal, tabiDmg: CONFIG.sub.tabi.damage, tabiStun: CONFIG.sub.tabi.stunSec }));
  const have = (s, n) => s.includes(String(n));
  check('ネズミの体力・当たりダメージ・経験値が、CONFIG と一致', have(lines.rat, en.rat.hp) && have(lines.rat, en.rat.contactDamage) && have(lines.rat, 1));
  check('ちゅーるの回復量が、CONFIG と一致', have(lines.churu, cfg.churu));
  check('ボスの体力・突撃ダメージが、CONFIG と一致', have(lines.boss, en.boss.hp) && have(lines.boss, en.boss.chargeDamage));
  check('永続強化の1段階めの値段が、計算どおり', have(lines.perm, await page.evaluate(() => permPrice('boots', 0))));
  check('またたび弾のダメージ・止まる時間が、CONFIG と一致', have(lines.tabi, cfg.tabiDmg) && have(lines.tabi, cfg.tabiStun));

  // 4. 4つのカテゴリを開いても、描画の例外がない（絵を描いても壊れない）
  for (const c of ['snack', 'upgrade', 'perm', 'rule', 'enemy']) {
    await clickAction(`guideCat:${c}`);
    await page.waitForTimeout(100);
    check(`カテゴリ「${c}」を開ける`, (await page.evaluate((cc) => game.guide.cat === cc && game.guide.scroll === 0, c)));
  }

  // 5. スクロール（ホイール・ドラッグ）。敵の一覧は、この大きさでは下に続く
  await page.evaluate(() => { game.guide.cat = 'enemy'; game.guide.scroll = 0; });
  await page.waitForTimeout(120);
  const max = await page.evaluate(() => game.guide.max);
  check('長い一覧は、スクロールできる（上限がある）', max > 0, `max=${max}`);
  await page.evaluate(() => {
    document.getElementById('game').dispatchEvent(new WheelEvent('wheel', { deltaY: 120, bubbles: true, cancelable: true }));
  });
  await page.waitForTimeout(60);
  check('ホイールで下へ動く', (await page.evaluate(() => game.guide.scroll)) > 0);
  await page.evaluate(() => {
    document.getElementById('game').dispatchEvent(new WheelEvent('wheel', { deltaY: 1e6, bubbles: true, cancelable: true }));
  });
  await page.waitForTimeout(60);
  check('下へ行き過ぎても、上限で止まる', (await page.evaluate(() => game.guide.scroll === game.guide.max)));
  // ドラッグ（指）で上へ戻す
  const drag = (type, id, y) => page.evaluate(([t, i, py]) => {
    const c = document.getElementById('game');
    const r = c.getBoundingClientRect();
    c.dispatchEvent(new PointerEvent(t, { pointerId: i, pointerType: 'touch', clientX: r.left + 300, clientY: r.top + py, bubbles: true }));
  }, [type, id, y]);
  await drag('pointerdown', 31, 250);
  await drag('pointermove', 31, 330);
  await drag('pointerup', 31, 330);
  await page.waitForTimeout(60);
  check('指でドラッグすると、一覧が動く（上へなぞると、上へ戻る）', (await page.evaluate(() => game.guide.scroll)) < (await page.evaluate(() => game.guide.max)));

  // 6. もどる: タイトルへ戻る
  await clickAction('guideBack');
  await page.waitForTimeout(100);
  check('もどるで、タイトルへ戻る', (await page.evaluate(() => game.screen)) === 'title');

  check('エラーなし', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILED`);
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
