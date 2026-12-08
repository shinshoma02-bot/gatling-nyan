// カラス（影→急降下→跳ねる→飛び去る）と、またたび弾（ふらふら追尾・うっとり止め）を確認する
// 実行: node tests/crow-tabi.js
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

  // Node 側の検査で使う設定の値（ページの中から読む）
  const C = await page.evaluate(() => ({
    contactDamage: CONFIG.crow.contactDamage, diveDistance: CONFIG.crow.diveDistance,
    maxAlive: CONFIG.crow.maxAlive, minDist: CONFIG.spawn.minDist,
    tabiDamage: CONFIG.sub.tabi.damage, tabiStun: CONFIG.sub.tabi.stunSec,
  }));

  // ---- 1. 既存の数値は変えていない ----
  const nums = await page.evaluate(() => ({
    rat: CONFIG.enemies.rat.hp, large: CONFIG.enemies.large.hp, captain: CONFIG.enemies.captain.hp, boss: CONFIG.enemies.boss.hp,
    bullet: CONFIG.bullet.damage, matCd: CONFIG.sub.matatabi.cd, matDmg: CONFIG.sub.matatabi.damage, hp: CONFIG.player.hp,
    matName: CONFIG.sub.matatabi.name, maxMat: subMaxLv('matatabi'), maxOther: subMaxLv('laser'),
  }));
  check('既存の敵・毛玉・またたびボムの数値は従来どおり',
    nums.rat === 20 && nums.large === 100 && nums.captain === 300 && nums.boss === 600 && nums.bullet === 10 && nums.matCd === 4 && nums.matDmg === 15 && nums.hp === 100, JSON.stringify(nums));
  check('既存のまたたび（爆発）は名前だけ「またたびボム」に', nums.matName === 'またたびボム');
  check('既存の武器の段階の上限は従来どおり（3）', nums.maxMat === 3 && nums.maxOther === 3);

  // 絵の差し替え口
  await page.waitForTimeout(300); // 絵の読み込みを待つ
  const art = await page.evaluate(() => {
    const ok = (img) => !!(img && img.complete && img.naturalWidth > 0);
    return {
      crowFrames: ART.crow.length === 2 && ART.crow.every(ok),
      tabi: ok(ART.tabi), bullet: ok(ART.bullet),
      anchors: !!(ART_ANCHORS.crow && ART_ANCHORS.tabi && ART_ANCHORS.bullet),
    };
  });
  check('カラス（2コマ）・またたび弾・毛玉の絵が読めている', art.crowFrames && art.tabi && art.bullet && art.anchors, JSON.stringify(art));
  const frames = await page.evaluate(() => {
    const c = new Crow(0, 0);            // 影の間は羽ばたきのコマが進む
    const seen = new Set();
    for (let i = 0; i < 60; i++) { c.update(1 / 60, { x: 9999, y: 9999 }, { bounds: { x0: -1e9, y0: -1e9, x1: 1e9, y1: 1e9 } }); seen.add(c.frame); }
    c.setPhase('dive'); c.height = 100; c.update(1 / 60, { x: 0, y: 0 }, null); const diveFrame = c.frame;
    return { shadowFrames: [...seen].sort().join(','), diveFrame };
  });
  check('羽ばたきは影の間に2コマ切り替わり、急降下の間は羽を上げた姿', frames.shadowFrames === '0,1' && frames.diveFrame === 0, JSON.stringify(frames));

  // ---- 2. カラス: 3分より前は出ず、3分以降に出る（数は少なめ） ----
  await page.evaluate(() => { game.start(); game.enemies.timer = 9999; game.time = 170; game.enemies.update(0.1, game.player, stage, game); });
  check('3分より前はカラスが出ない', (await page.evaluate(() => game.enemies.list.filter((e) => e.kind === 'crow').length)) === 0);
  const spawned = await page.evaluate(() => {
    // 部屋の真ん中に置く（壁ぎわだと、出現の場所が部屋の中へ寄せられて、距離が短くなるため）
    game.player.x = CONFIG.room.w / 2; game.player.y = CONFIG.room.h / 2;
    game.time = 181;
    // 出た瞬間（その1コマ）の距離を測る（そのあとは影が猫へ寄る）
    let dist = null;
    for (let i = 0; i < 180 && dist === null; i++) {
      game.enemies.update(1 / 60, game.player, stage, game);
      const c = game.enemies.list.find((e) => e.kind === 'crow');
      if (c) dist = Math.hypot(c.x - game.player.x, c.y - game.player.y);
    }
    const c = game.enemies.list.filter((e) => e.kind === 'crow');
    return { n: c.length, phase: c[0] && c[0].phase, hidden: c[0] && c[0].hidden, dist };
  });
  check('3分を過ぎるとカラスが出る（影だけ・当たらない）', spawned.n === 1 && spawned.phase === 'shadow' && spawned.hidden === true, JSON.stringify(spawned));
  check('カラスは遠く（出現の距離）から出る', spawned.dist >= C.minDist - 5, String(spawned.dist));
  const cap = await page.evaluate(() => {
    game.enemies.timer = 9999;
    for (let i = 0; i < 600; i++) game.enemies.update(1 / 60, game.player, stage, game);
    return game.enemies.list.filter((e) => e.kind === 'crow').length;
  });
  check('カラスは同時に maxAlive まで', cap <= C.maxAlive, String(cap));

  // ---- 3. 影が寄って、急降下、当たる ----
  await page.evaluate(() => {
    game.start(); game.enemies.timer = 9999; game.enemies.crowTimer = 9999; game.time = 200;
    game.player.hp = 100;
    game.enemies.list = [];
    const c = new Crow(game.player.x + 300, game.player.y);
    game.enemies.list.push(c);
    window.__c = c;
  });
  const shadowT = await page.evaluate(() => {
    let steps = 0;
    while (window.__c.phase === 'shadow' && steps < 60 * 15) { game.simulate(1 / 60); steps++; }
    return { phase: window.__c.phase, dist: Math.hypot(window.__c.x - game.player.x, window.__c.y - game.player.y), sec: steps / 60 };
  });
  check('影が猫に近づくと急降下に入る', shadowT.phase === 'dive' && shadowT.dist <= C.diveDistance + 12, JSON.stringify(shadowT));
  const landed = await page.evaluate(() => {
    game.player.hp = 100;
    let steps = 0;
    while (window.__c.phase === 'dive' && steps < 600) { game.simulate(1 / 60); steps++; }
    return { phase: window.__c.phase, hp: game.player.hp };
  });
  check('急降下の着地で猫に当たり、ダメージ（1回）', landed.hp === 100 - C.contactDamage && landed.phase === 'bounce', JSON.stringify(landed));

  // 急降下の着地が猫からずれていれば、当たらない
  await page.evaluate(() => {
    game.start(); game.enemies.timer = 9999; game.enemies.crowTimer = 9999; game.time = 200;
    game.enemies.list = [];
    const c = new Crow(game.player.x + 300, game.player.y);
    c.setPhase('dive');
    game.enemies.list.push(c);
    window.__c = c;
    game.player.hp = 100;
  });
  const miss = await page.evaluate(() => { game.simulate(0.6); return { hp: game.player.hp, phase: window.__c.phase }; });
  check('着地の場所から外れていれば、当たらない', miss.hp === 100 && miss.phase === 'bounce', JSON.stringify(miss));

  // ---- 4. 跳ねて、飛び去る（倒していなければ数えない・おやつも出ない） ----
  const esc = await page.evaluate(() => {
    game.start(); game.enemies.timer = 9999; game.enemies.crowTimer = 9999; game.time = 200;
    game.enemies.list = [];
    const c = new Crow(game.player.x + 300, game.player.y);
    c.setPhase('dive');
    game.enemies.list.push(c);
    window.__c = c;
    game.player.hp = 100;
    game.simulate(12);
    return { phase: c.phase, escaped: c.escaped, dead: c.dead, kills: game.enemies.kills, snacks: game.snacks.length, hops: c.hops };
  });
  check('跳ねてから飛び去り、消える', esc.escaped === true && esc.dead === true, JSON.stringify(esc));
  check('飛び去った敵は、倒した数に入らず、おやつも落ちない', esc.kills === 0 && esc.snacks === 0, JSON.stringify(esc));

  // ---- 5. 地面で倒せば、倒した扱い（おやつも落ちる。大きめのおやつ） ----
  const killed = await page.evaluate(() => {
    game.start(); game.enemies.timer = 9999; game.enemies.crowTimer = 9999; game.time = 200;
    game.enemies.list = [];
    const c = new Crow(game.player.x + 200, game.player.y);
    c.setPhase('dive');
    game.enemies.list.push(c);
    window.__c = c;
    game.simulate(0.6);            // 跳ね始め（低い所なので当たる）
    const hidden = c.hidden;
    c.takeDamage(999);
    game.simulate(1 / 60);
    const snack = game.snacks[game.snacks.length - 1];
    return { hidden, kills: game.enemies.kills, tier: snack && snack.tier, escaped: c.escaped };
  });
  check('地面の上なら毛玉が当たる（影の間・高い所だけ当たらない）', killed.hidden === false);
  check('倒すと数えて、大きめのおやつが出る', killed.kills === 1 && killed.tier === 'big' && killed.escaped === false, JSON.stringify(killed));

  // 影の間は、狙われない（最寄りの対象にならない）
  const notTarget = await page.evaluate(() => {
    game.start(); game.enemies.timer = 9999; game.enemies.crowTimer = 9999; game.time = 200;
    game.enemies.list = [];
    const c = new Crow(game.player.x + 100, game.player.y);   // 影の段階
    game.enemies.list.push(c);
    return game.enemies.nearest(game.player.x, game.player.y, 400) === null;
  });
  check('影の間のカラスは、狙われない', notTarget);

  // ---- 6. またたび弾: 段階の上限5・取れる候補に出る ----
  const cand = await page.evaluate(() => {
    game.start();
    return upgradeCandidates(game).map((c) => c.id);
  });
  check('レベルアップの候補に「またたび弾」が出る', cand.includes('sub_tabi'), cand.join(','));
  const lv = await page.evaluate(() => {
    game.start();
    for (let i = 0; i < 7; i++) applyChoice(game, { id: 'sub_tabi' });
    return game.subs.get('tabi').lv;
  });
  check('またたび弾は5段階まで（それ以上は上がらない）', lv === 5, String(lv));

  // ---- 7. またたび弾: 一番近い敵へ飛んで、当たると小ダメージ＋うっとり止まる ----
  const tabi = await page.evaluate(() => {
    game.start(); game.enemies.timer = 9999; game.enemies.crowTimer = 9999; game.time = 200;
    game.enemies.list = [];
    game.subs.add('tabi');
    const r = new Rat(game.player.x + 200, game.player.y - 40, 'rat');
    game.enemies.list.push(r);
    window.__r = r;
    return { hp0: r.hp };
  });
  let stunnedAt = null;
  for (let i = 0; i < 60 * 8 && stunnedAt === null; i++) {
    stunnedAt = await page.evaluate(() => { game.simulate(1 / 60); return window.__r.dazeT > 0 ? { x: window.__r.x, y: window.__r.y } : null; });
  }
  check('またたび弾が当たると、敵がうっとり止まる', stunnedAt !== null);
  const hit = await page.evaluate(() => ({ hp: window.__r.hp, daze: window.__r.dazeT }));
  check('当たると小さいダメージ（ネズミ20→14）', hit.hp === 20 - C.tabiDamage, JSON.stringify(hit));
  const frozen = await page.evaluate(() => {
    const r = window.__r;
    const before = { x: r.x, y: r.y };
    game.simulate(0.4);
    return { moved: Math.hypot(r.x - before.x, r.y - before.y), daze: r.dazeT };
  });
  check('うっとりの間は動かない', frozen.moved < 0.001 && frozen.daze > 0, JSON.stringify(frozen));
  // 並んでいた次のまたたび弾が再びうっとりさせないよう、いったん外す
  await page.evaluate(() => { game.subs.list = []; game.subs.tabis = []; game.simulate(1.5); });
  const after = await page.evaluate(() => ({ daze: window.__r.dazeT }));
  check('うっとりは時間が過ぎると解ける', after.daze === 0);

  // 段階が上がると、止まる時間が延びる
  const stun = await page.evaluate(() => ({
    lv1: new TabiBullet(0, 0, { x: 1, y: 0 }, 1).stunSec,
    lv3: new TabiBullet(0, 0, { x: 1, y: 0 }, 3).stunSec,
  }));
  check('段階が上がると、うっとりの時間が延びる', stun.lv3 > stun.lv1 && Math.abs(stun.lv1 - C.tabiStun) < 1e-9, JSON.stringify(stun));

  // 大ネズミ隊長・ボスは、うっとりにならない（ダメージだけ）
  const capOk = await page.evaluate(() => {
    const cap = new Rat(500, 500, 'captain');
    const b = new TabiBullet(cap.x, cap.y, cap, 1);
    b.update(1 / 60, { list: [cap], nearest: () => null });
    return { hp: cap.hp, daze: cap.dazeT };
  });
  check('大ネズミ隊長はうっとりにならず、ダメージだけ受ける', capOk.hp < 300 && capOk.daze === 0, JSON.stringify(capOk));

  // ---- 8. 見た目（影・急降下・またたび弾） ----
  await page.evaluate(() => {
    game.start(); game.frozen = true; game.enemies.timer = 9999; game.enemies.crowTimer = 9999; game.time = 200;
    game.enemies.list = [];
    const a = new Crow(game.player.x - 150, game.player.y - 60); a.setPhase('shadow'); a.alpha = 1;
    const d = new Crow(game.player.x + 130, game.player.y - 40); d.setPhase('dive'); d.t = 0.2; d.height = 150;
    game.enemies.list.push(a, d);
    game.subs.add('tabi');
    game.subs.tabis.push(new TabiBullet(game.player.x + 60, game.player.y + 50, { x: game.player.x + 200, y: game.player.y + 80 }, 1));
  });
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(outDir, 'crow-tabi.png') });

  check('起動エラーなし', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
  console.log(failures === 0 ? '\nすべて合格' : `\n失敗 ${failures} 件`);
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
