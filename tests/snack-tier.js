// おやつの段階（強い敵ほど良いおやつ）・ちゅーる（隊長のたまの落とし物・拾うと回復）を確認する
// 実行: node tests/snack-tier.js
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
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await page.goto(url);
  await page.waitForTimeout(300);

  // ---- 1. 敵の数値と経験値の必要数のカーブは変えていない ----
  const nums = await page.evaluate(() => ({
    rat: CONFIG.enemies.rat.hp, fast: CONFIG.enemies.fast.hp, large: CONFIG.enemies.large.hp,
    captain: CONFIG.enemies.captain.hp, boss: CONFIG.enemies.boss.hp,
    ratSpeed: CONFIG.enemies.rat.speed, largeSpeed: CONFIG.enemies.large.speed,
    bossDmg: CONFIG.enemies.boss.chargeDamage ?? null,
    xp: CONFIG.xp,
  }));
  check('敵の体力は従来どおり（ネズミ20・早ネズミ10・大ネズミ100・隊長300・ボス600）',
    nums.rat === 20 && nums.fast === 10 && nums.large === 100 && nums.captain === 300 && nums.boss === 600, JSON.stringify(nums));
  check('敵の速さは従来どおり（ネズミ90・大ネズミは0.6倍）', nums.ratSpeed === 90 && Math.abs(nums.largeSpeed - 54) < 1e-9, `${nums.ratSpeed}/${nums.largeSpeed}`);
  check('経験値の必要数のカーブは従来どおり（first 5・step 3）', nums.xp.first === 5 && nums.xp.step === 3);

  // ---- 2. 段階: 倒した敵ごとに、落とすおやつの段階と経験値 ----
  const drops = await page.evaluate(() => {
    const out = {};
    const saved = CONFIG.churu.chance;
    CONFIG.churu.chance = 0;   // この検査ではちゅーるは出さない
    for (const kind of ['rat', 'fast', 'large', 'captain', 'boss']) {
      game.start();
      game.dropSnack({ x: 500, y: 500, kind });
      const s = game.snacks[game.snacks.length - 1];
      out[kind] = { tier: s.tier, xp: s.xp, heal: s.heal };
    }
    CONFIG.churu.chance = saved;
    return out;
  });
  check('ネズミ・早ネズミは小魚（経験値1）', drops.rat.tier === 'fish' && drops.rat.xp === 1 && drops.fast.tier === 'fish' && drops.fast.xp === 1, JSON.stringify([drops.rat, drops.fast]));
  check('大ネズミは大きめのおやつ（経験値3）', drops.large.tier === 'big' && drops.large.xp === 3, JSON.stringify(drops.large));
  check('大ネズミ隊長は豪華なおやつ（経験値10）', drops.captain.tier === 'feast' && drops.captain.xp === 10, JSON.stringify(drops.captain));
  check('ボスの落とし物は従来どおり経験値100', drops.boss.tier === 'boss' && drops.boss.xp === 100, JSON.stringify(drops.boss));

  // ---- 3. 大ネズミ隊長のちゅーる: 確率で落ちる（確率を1にすると必ず落ちる、0なら落ちない） ----
  const churu = await page.evaluate(() => {
    const saved = CONFIG.churu.chance;
    const count = (p) => {
      CONFIG.churu.chance = p;
      game.start();
      game.dropSnack({ x: 500, y: 500, kind: 'captain' });
      return game.snacks.filter((s) => s.heal > 0).length;
    };
    const always = count(1), never = count(0);
    CONFIG.churu.chance = saved;
    // 確率どおりに落ちるか（300回のうち、おおむね 30%）
    let hits = 0;
    CONFIG.churu.chance = CONFIG.churu.chance;
    for (let i = 0; i < 300; i++) { game.start(); game.dropSnack({ x: 500, y: 500, kind: 'captain' }); if (game.snacks.some((s) => s.heal > 0)) hits++; }
    return { always, never, rate: hits / 300, chance: CONFIG.churu.chance, heal: CONFIG.churu.heal };
  });
  check('確率1ならちゅーるが必ず落ちる', churu.always === 1, String(churu.always));
  check('確率0ならちゅーるは落ちない', churu.never === 0, String(churu.never));
  check('確率（仮30%）はおおむね守られる', churu.rate > 0.2 && churu.rate < 0.4 && churu.chance === 0.3, `rate=${churu.rate.toFixed(2)}`);
  check('ちゅーるの回復量は CONFIG（仮20）', churu.heal === 20, String(churu.heal));

  // ---- 4. ちゅーるを拾うと体力が回復する（最大体力は超えない） ----
  const heal = await page.evaluate(() => {
    game.start();
    const p = game.player;
    p.hp = 50;
    game.snacks.push(new Churu(p.x, p.y));   // 猫の真上で拾える位置
    game.simulate(1 / 60);
    const afterPickup = p.hp;
    const left = game.snacks.filter((s) => s.heal > 0).length;
    p.hp = p.maxHp - 5;
    game.snacks.push(new Churu(p.x, p.y));
    game.simulate(1 / 60);
    return { afterPickup, left, capped: p.hp, max: p.maxHp };
  });
  check('ちゅーるで体力が回復（50→70）', heal.afterPickup === 70, String(heal.afterPickup));
  check('拾ったちゅーるは消える', heal.left === 0);
  check('回復しても最大体力は超えない', heal.capped === heal.max, `${heal.capped}/${heal.max}`);

  // ---- 5. 拾わなければ回復しない（遠くのちゅーる） ----
  const far = await page.evaluate(() => {
    game.start();
    const p = game.player;
    p.hp = 50;
    game.snacks.push(new Churu(p.x + 400, p.y));
    game.simulate(0.1);
    return p.hp;
  });
  check('遠くのちゅーるは拾えず、回復もしない', far === 50, String(far));

  // ---- 6. 見た目: 段階で大きさと光が変わる（5種類を並べて描く） ----
  await page.evaluate(() => {
    game.start();
    game.frozen = true;
    game.snacks = [];
    const p = game.player;
    const kinds = ['fish', 'big', 'feast', 'boss'];
    kinds.forEach((t, i) => game.snacks.push(new Snack(p.x - 300 + i * 200, p.y - 150, 0, { tier: t })));
    game.snacks.push(new Churu(p.x - 300 + 4 * 200, p.y - 150));
  });
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(outDir, 'snack-tiers.png') });
  const sizes = await page.evaluate(() => ['fish', 'big', 'feast', 'boss'].map((t) => CONFIG.snackTier[t].size));
  check('大きさは小魚<大<豪華<ボス', sizes.every((v, i) => i === 0 || v > sizes[i - 1]), sizes.join('<'));

  check('起動エラーなし', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
  console.log(failures === 0 ? '\nすべて合格' : `\n失敗 ${failures} 件`);
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
