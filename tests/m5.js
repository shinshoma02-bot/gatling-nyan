// M5 動作確認: node tests/m5.js
// タイトル・3択・クリア/ゲームオーバーの画面、スコアとハイスコア、LINEスタンプ導線、起動エラーを確認する
const path = require('path');
const { chromium } = require('playwright');
const outDir = path.join(__dirname, '..', 'docs', 'screenshots');
const LINE = 'https://store.line.me/stickershop/author/1717696/ja';

const url = 'file://' + path.join(__dirname, '..', 'index.html');
let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`);
  if (!ok) failures++;
}

(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  await context.clearCookies();
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await page.goto(url);
  await page.evaluate(() => { localStorage.removeItem('gatling-nyan.hiscore'); location.reload(); });
  await page.waitForTimeout(400);

  // ---- タイトル ----
  check('最初はタイトル画面', (await page.evaluate(() => game.screen)) === 'title');
  await page.waitForTimeout(100);
  await page.screenshot({ path: path.join(outDir, 'm5-title.png') });

  // 登場が終わって、ボタンが出るまで待つ（登場中のタップはスキップになるため）
  await page.waitForFunction(() => game.buttons.length > 0, null, { timeout: 8000 });

  // LINEスタンプは「近日公開」: 押せない（無効）。押しても作者ページは開かない
  const btn = await page.evaluate(() => game.buttons.find((b) => b.action === 'line'));
  check('LINEボタンは「近日公開」で無効', !!btn && btn.disabled === true && btn.label === 'LINEスタンプ近日公開', btn ? btn.label : 'no button');
  const popupPromise = page.waitForEvent('popup', { timeout: 1500 }).catch(() => null);
  await page.mouse.click(btn.x + btn.w / 2, btn.y + btn.h / 2);
  const popup = await popupPromise;
  check('無効のLINEボタンを押しても何も開かない', !popup, popup ? popup.url() : '');
  const stillTitle = await page.evaluate(() => game.screen === 'title' && game.buttons.find((b) => b.action === 'line').pressedAt === undefined);
  check('無効のLINEボタンは沈まない・画面も変わらない', stillTitle);
  if (popup) await popup.close();

  // 「はじめる」を押すとプレイが始まる
  const start = await page.evaluate(() => game.buttons.find((b) => b.action === 'start'));
  await page.mouse.click(start.x + start.w / 2, start.y + start.h / 2);
  await page.evaluate(() => { game.frozen = true; });
  check('はじめるでプレイ開始', (await page.evaluate(() => game.screen)) === 'play');

  // ---- スコア計算（撃破10・経験値1・ボス500・クリア1000） ----
  const score = await page.evaluate(() => {
    game.enemies.kills = 3;
    game.totalXp = 7.9;
    game.bossDown = true;
    game.screen = 'play';
    const a = game.score();
    game.screen = 'clear';
    const b = game.score();
    game.screen = 'play';
    game.bossDown = false;
    game.enemies.kills = 0;
    game.totalXp = 0;
    return { a, b };
  });
  check('スコア: 撃破3×10 + 経験値7 + ボス500', score.a === 30 + 7 + 500, `score=${score.a}`);
  check('クリアでさらに1000', score.b === score.a + 1000, `score=${score.b}`);

  // ---- 3択: タップで選ぶと強化が適用され、時間が動き出す ----
  await page.evaluate(() => { game.addXp(5); game.enemies.timer = 1e9; game.simulate(0.1); });
  const open = await page.evaluate(() => !!game.levelUp);
  check('レベルアップで3択が出る', open);
  await page.evaluate(() => game.simulate(0.02)); // 画面を描いて、カードの位置を決める
  await page.waitForTimeout(100);
  await page.screenshot({ path: path.join(outDir, 'm5-levelup.png') });
  const card = await page.evaluate(() => {
    const r = game.levelUp.rects[1];
    return { x: r.x + r.w / 2, y: r.y + r.h / 2, id: game.levelUp.choices[1].id };
  });
  await page.mouse.click(card.x, card.y);
  await page.waitForTimeout(200);   // 押した反応（沈む）のあとに選ばれる
  check('カードをタップで選べる', (await page.evaluate(() => !game.levelUp)), `choice=${card.id}`);

  // ---- ゲームオーバー: 体力0で終わり、ハイスコアが保存される ----
  await page.evaluate(() => {
    game.player.hp = 0;
    game.simulate(0.02);
  });
  // やられアニメの途中は、まだ結果へ行かない（倒れ切るまで待つ）
  const mid = await page.evaluate(() => ({ screen: game.screen, dying: game.dying }));
  check('倒れるアニメの間はまだ結果へ行かない', mid.screen === 'play' && mid.dying !== null, JSON.stringify(mid));
  await page.evaluate(() => game.simulate(downTotalSec()));
  const over = await page.evaluate(() => ({ screen: game.screen, score: game.score(), hi: game.hiscore }));
  check('体力0でゲームオーバー', over.screen === 'over');
  const saved = await page.evaluate(() => Number(localStorage.getItem('gatling-nyan.hiscore')));
  check('ハイスコアが保存される', saved === over.score && over.hi === over.score, `saved=${saved}, score=${over.score}`);
  await page.waitForTimeout(100);
  await page.screenshot({ path: path.join(outDir, 'm5-over.png') });

  // もう一度（ボタン）で、新しいプレイが始まる
  // ボタンは数え上げが終わってから出る（tests/result.js で確認）ので、出るまで待つ
  await page.waitForFunction(() => game.buttons.some((b) => b.action === 'start'), null, { timeout: 5000 });
  const again = await page.evaluate(() => game.buttons.find((b) => b.action === 'start'));
  await page.mouse.click(again.x + again.w / 2, again.y + again.h / 2);
  check('もう一度で新しいプレイ', (await page.evaluate(() => game.screen === 'play' && game.time === 0)));

  // ---- クリア: 10分まで生き残る（残り0.1秒の状態から） ----
  await page.evaluate(() => { game.player.gatling.update = () => {}; game.enemies.timer = 1e9; game.time = 599.9; game.player.hp = 1e9; game.simulate(0.2); });
  const clear = await page.evaluate(() => ({ screen: game.screen, score: game.score() }));
  check('10分でクリア画面', clear.screen === 'clear', `score=${clear.score}`);
  await page.waitForTimeout(100);
  await page.screenshot({ path: path.join(outDir, 'm5-clear.png') });

  // 再読み込みしてもハイスコアが残っている
  await page.reload();
  await page.waitForTimeout(300);
  check('ハイスコアは再読み込み後も残る', (await page.evaluate(() => game.hiscore)) === clear.score, `hi=${await page.evaluate(() => game.hiscore)}`);

  // ---- タイトル画面の配置: テロップ・猫・文字・ボタン・操作説明が重ならない（画面の大きさを変えて確かめる） ----
  const layouts = await page.evaluate(() => [[390, 844], [1280, 720], [640, 720]].map(([w, h]) => {
    const L = titleLayout(w, h);
    const telopBottom = L.telop.cy + L.telop.h / 2;
    const catHead = L.kv.y + 233 * L.kv.k;      // 猫の頭の上端
    const catFoot = L.kv.y + 726 * L.kv.k;      // 猫の足元の下端
    // 縦長: 猫の下にボタンの列。横長: ボタンは左の列、猫は右寄りで、横に重ならない
    if (L.land) {
      const btnRight = L.btn.x0 + L.btn.bw;
      const catLeft = L.kv.x;
      const btnsEnd = L.btn.y3 + 48;
      const chipsOk = L.chips.every((c) => c.x > btnRight && c.x + c.w <= w && c.x > catLeft && c.y > telopBottom);
      return { w, h, ok: chipsOk && btnRight < catLeft && btnsEnd < h && L.btn.y1 > telopBottom && L.hintY + 30 < h };
    }
    const buttonsEnd = L.btn.y1 + 3 * 48 + 2 * 14;
    return { w, h, ok: L.chips.every((c) => c.y > telopBottom && c.y + c.h < catHead) && catFoot < L.btn.y1 && buttonsEnd < h - 140 };
  }));
  check('タイトル画面の配置が重ならない（スマホ・PC）', layouts.every((l) => l.ok), JSON.stringify(layouts));

  // ---- タイトル画面の演出: 飛び出した後、テロップは中央に収まり、そのまま動き続ける ----
  const anim = await page.evaluate(() => {
    game.screen = 'title'; game.titleT = 0;
    game.simulate(0.2);
    const early = game.titleT;
    game.simulate(3);
    return { t: game.titleT, early, screen: game.screen };
  });
  check('タイトル画面の時間が進む（演出の土台）', anim.screen === 'title' && anim.t > anim.early + 2.9, JSON.stringify(anim));
  await page.waitForTimeout(50);
  await page.screenshot({ path: path.join(outDir, 'm5-title-settled.png') });   // テロップが収まった後

  // ---- ロゴ: 1文字ずつ順に撃ち出し、行き過ぎて戻り、最後に「にゃん」で完成する（位置のつながりは tests/logo-check.js） ----
  const pose = await page.evaluate(() => {
    const L = titleLayout(390, 844);
    const T = CONFIG.title;
    const max = T.logoPieces.map((_, i) => { let m = 0; for (let lt = 0; lt <= T.flySec; lt += 0.01) { const q = logoPiecePose(i, lt, L); if (q) m = Math.max(m, q.scale); } return m; });
    return { order: T.shotAt.every((s, i) => i === 0 ? s === 0 : s > T.shotAt[i - 1]), n: T.shotAt.length, max, lastFits: T.shotAt[5] < T.flySec, fifthDone: T.shotAt[4] + T.pieceFlySec <= T.shotAt[5] + 1e-9, img: TITLE_IMAGES.telop.src.split('/').slice(-2).join('/') };
  });
  check('ロゴ: ガ・ト・リ・ン・グ・にゃん の順に撃ち出す', pose.order && pose.n === 6 && pose.lastFits, JSON.stringify(pose));
  check('ロゴ: 「ガトリング」がそろってから「にゃん」を撃つ', pose.fifthDone, '');
  check('ロゴ: 飛んでくる時に、行き過ぎて戻る（勢い）', pose.max.every((m) => m > 1.02), pose.max.map((m) => m.toFixed(2)).join(','));
  check('ロゴ: 使う絵は新しいロゴ', pose.img === 'assets/logo-full.png', pose.img);
  // 飛翔中の1枚（描画を止めて、テロップが手前へ飛んでいる時の姿を残す）
  await page.evaluate(() => { game.frozen = true; game.screen = 'title'; game.titleT = CONFIG.title.launchSec + 0.5; game.simulate(0.001); });
  await page.waitForTimeout(80);
  await page.screenshot({ path: path.join(outDir, 'm5-title-flying.png') });
  await page.evaluate(() => { game.frozen = false; });
  // ---- 猫の撃ち出し: 止まった後 狙い（1〜8）→ 打ち出し（9）→ 咆哮・反動（10・11）→ 収まりかけ（12）→ 通常（1）。待機中も短い連射 ----
  const cat = await page.evaluate(() => {
    const T = CONFIG.title;
    const L0 = T.launchSec, land = T.launchSec + T.flySec;
    const runs = (from, to) => {
      const out = [];
      for (let t = from; t < to; t += 0.01) { const i = catPose(t).idx; if (out[out.length - 1] !== i) out.push(i); }
      return out;
    };
    const volley = T.shotAt.slice(0, 5).map((s) => catPose(L0 + s + 0.005));      // 連射の1発ごとの姿
    const big = L0 + T.shotAt[5];
    const L = titleLayout(390, 844);
    const aimStart = T.runSec + T.stopSec;
    return {
      aim: runs(aimStart, L0 - 0.01).join('>'),            // 狙い: 1 → 8
      shot: runs(big + 0.002, big + 4 * T.catFrameSec * 1.4 - 0.01).join('>'),   // 最後の「にゃん」: 9 → 10 → 11 → 12
      after: runs(big + 0.05, land + 0.1).join('>'),       // 撃った後は通常の絵へ戻る
      volley: volley.every((v) => v.idx === 8 && v.flashIdx === 0),
      flashAtLaunch: catPose(L0 + 0.01).flashIdx,
      idle: runs(land + 0.6, land + 0.6 + T.sparkEverySec).join('>'),
      frames: TITLE_IMAGES.cat.length,
      launchFromShotFrame: Math.abs(L.muzzle.x - L.muzzles[T.catShotFrame - 1].x) < 1e-9 && Math.abs(L.muzzle.y - L.muzzles[T.catShotFrame - 1].y) < 1e-9,
      launchOk: Math.abs(T.launchSec - (T.runSec + T.stopSec + (T.catShotFrame - 1) * T.catFrameSec)) < 1e-9,
    };
  });
  check('猫: 絵は12コマ読み込み済み', cat.frames === 12, `frames=${cat.frames}`);
  check('猫: 止まった後、狙い（1→8）を順に進む', cat.aim === '0>1>2>3>4>5>6>7', cat.aim);
  check('猫: 最後の一発は 9→10→11→12 と大きく吠える', cat.shot === '8>9>10>11', cat.shot);
  check('猫: 撃った後は通常の絵へ戻る', cat.after.endsWith('0'), cat.after);
  check('猫: 連射の1発ごとに、撃つコマ（9）と銃口のフラッシュが出る', cat.volley, '');
  check('猫: 打ち出しの瞬間にフラッシュが出る', cat.flashAtLaunch === 0, `flash=${cat.flashAtLaunch}`);
  check('猫: 待機中の短い連射は 9→10→11→12→1 の順', cat.idle.includes('8>9>10>11>0'), cat.idle);
  check('猫: テロップは打ち出しのコマ（9）の銃口から打ち出す', cat.launchFromShotFrame, '');
  check('猫: 打ち出しの時刻は、走り→止まり→狙い8コマ', cat.launchOk, '');

  // ---- 登場の前半: 右奥の遠くから駆けてきて（小さい→大きく）、滑って急停止、そのあと撃つ ----
  const run = await page.evaluate(() => [[390, 844], [844, 390]].map(([w, h]) => {
    const T = CONFIG.title;
    const L = titleLayout(w, h);
    const home = { x: L.kv.x + T.runHeadX * L.kv.k, y: L.kv.y + T.catFeetY * L.kv.k };
    const a = runPose(0, L);
    const b = runPose(T.runSec - 1e-6, L);
    const s0 = runPose(T.runSec + 1e-6, L);
    const s1 = runPose(T.runSec + T.stopSec - 1e-6, L);
    const seq = []; const scales = []; const heads = new Set();
    for (let t = 0; t < T.runSec - 1e-9; t += 0.005) {
      const p = runPose(t, L); const i = TITLE_IMAGES.runfront.indexOf(p.img);
      if (seq[seq.length - 1] !== i) seq.push(i);
      scales.push(p.scale); heads.add((p.size * T.runCycle[i].head / p.scale).toFixed(3));
    }
    return {
      start: a.scale === T.runStartScale && a.x > w * 0.8 && a.x <= w && a.y < home.y,
      seq: seq.join(''), grows: scales.every((s, i) => i === 0 || s > scales[i - 1]), headSame: heads.size === 1,
      joint: Math.hypot(b.x - s0.x, b.y - s0.y) < 1 && Math.abs(b.scale - 1) < 1e-3,
      home: Math.hypot(s1.x - home.x, s1.y - home.y) < 1 && Math.abs(s1.lean) < 1e-3, stopImg: s0.img === TITLE_IMAGES.stop,
      after: runPose(T.runSec + T.stopSec + 0.01, L),
    };
  }));
  check('走り: 画面の右奥に、小さく現れる', run.every((r) => r.start), JSON.stringify(run));
  check('走り: 駆け足の5コマを4周、だんだん大きくなりながら来る', run.every((r) => r.seq === '01234'.repeat(4) && r.grows), run[0].seq);
  check('走り: どのコマも、猫の頭の大きさがそろっている（ガタつかない）', run.every((r) => r.headSame), '');
  check('急停止: 走りの終わりから位置が飛ばず、滑って定位置で止まる', run.every((r) => r.joint && r.home && r.stopImg && r.after === null), JSON.stringify(run));
  // ---- ボタン: 押すと沈む（押し感）。クリック音は音ONのときだけ ----
  // 登場が終わった時刻まで進めて、ボタンが出ている状態にする
  await page.evaluate(() => { game.screen = 'title'; game.titleT = titleIntroEnd() + 0.1; });
  await page.waitForTimeout(60);
  const pressTest = await page.evaluate(() => {
    const b = game.buttons.find((x) => x.action === 'start');
    b.pressedAt = performance.now();
    const full = pressAmount(b.pressedAt);
    b.pressedAt = performance.now() - 10000;
    const gone = pressAmount(b.pressedAt);
    b.pressedAt = 0;
    // 音OFFのとき、クリック音は鳴らない（音ノードを作らない）
    Sound.ensure();
    Sound.enabled = false;
    const ac = Sound.ac; let nodes = 0;
    const co = ac.createOscillator.bind(ac);
    ac.createOscillator = () => { nodes++; return co(); };
    Sound.play('click');
    ac.createOscillator = co;
    Sound.enabled = true;
    return { full, gone, nodes };
  });
  check("ボタンは押した直後に沈み、少しで元に戻る", pressTest.full >= 0.99 && pressTest.gone === 0, JSON.stringify(pressTest));
  check("音OFFの時は、クリック音を鳴らさない", pressTest.nodes === 0, `nodes=${pressTest.nodes}`);
  await page.evaluate(() => { game.screen = 'title'; game.titleT = titleIntroEnd() + 0.1; game.buttons.find((x) => x.action === 'start').pressedAt = performance.now() + 5000; game.simulate(0.001); });
  await page.waitForTimeout(80);
  await page.screenshot({ path: path.join(outDir, 'm5-button-press.png') });   // 押した「はじめる」（沈んでいる）
  await page.evaluate(() => { game.buttons.find((x) => x.action === 'start').pressedAt = 0; });

  // ---- 迫力の演出: 音（ON/OFF）・説明文が登場の後まで隠れる ----
  const fx = await page.evaluate(() => {
    const T = CONFIG.title;
    const land = T.launchSec + T.flySec;
    // 音の予定: 全部の音が1回ずつ鳴る（ON のとき）
    const got = [];
    const orig = Sound.play;
    Sound.play = (n) => got.push(n);
    for (let i = 0; i < 400; i++) titleSoundsBetween(i * 0.01, (i + 1) * 0.01);
    Sound.play = orig;
    const names = [...new Set(got)];
    // 音OFF: 1つも鳴らさない（ノードも作らない）
    Sound.ensure();
    Sound.enabled = false;
    const ac = Sound.ac;
    let nodes = 0;
    const cs = ac.createBufferSource.bind(ac); const co = ac.createOscillator.bind(ac);
    ac.createBufferSource = () => { nodes++; return cs(); };
    ac.createOscillator = () => { nodes++; return co(); };
    titleSoundsBetween(0, 3);
    ac.createBufferSource = cs; ac.createOscillator = co;
    Sound.enabled = true;
    // 文字（ハイスコアのチップ）の透明度: 登場の間は 0、収まった後は 1
    const alphas = {};
    const origText = text;
    const cv = document.createElement('canvas'); const c2 = cv.getContext('2d');
    text = (ctx, str, x, y) => { if (str.startsWith('ハイスコア')) alphas.sub = alphas.sub ?? [], alphas.sub.push(ctx.globalAlpha); };
    const at = (t) => { game.titleT = t; drawTitle(c2, game, 390, 844); };
    at(0.5); const a1 = alphas.sub.pop();
    at(land + 0.6); const a2 = alphas.sub.pop();
    text = origText;
    return { names, nodes, a1, a2 };
  });
  check('音: 走り・足音・発射・飛翔・着地の音がある', ['titleWind', 'titleStep', 'titleShot', 'titleWhoosh', 'titleLand', 'titleRatchet'].every((n) => fx.names.includes(n)), fx.names.join(','));
  check('音OFFの時は、音を1つも鳴らさない', fx.nodes === 0, `nodes=${fx.nodes}`);
  check('チップの文字は登場の間は隠れ、収まってから出る', fx.a1 === 0 && fx.a2 === 1, `a1=${fx.a1} a2=${fx.a2}`);

  // 走っている途中の1枚
  await page.evaluate(() => { game.frozen = true; game.screen = 'title'; game.titleT = 0.3; game.simulate(0.001); });
  await page.waitForTimeout(80);
  await page.screenshot({ path: path.join(outDir, 'm5-title-running.png') });
  // 走り始め（右奥・小さい）
  await page.evaluate(() => { game.frozen = true; game.screen = 'title'; game.titleT = 0.15; game.simulate(0.001); });
  await page.waitForTimeout(80);
  await page.screenshot({ path: path.join(outDir, 'm5-title-run-start.png') });
  await page.evaluate(() => { game.frozen = false; });
  await page.evaluate(() => { game.frozen = false; });

  const titleAgain = await page.evaluate(() => { game.titleT = 5; doAction('title'); return { t: game.titleT, screen: game.screen }; });
  check('タイトルに戻ると登場アニメを最初から再生する', titleAgain.t === 0 && titleAgain.screen === 'title', JSON.stringify(titleAgain));

  check('起動・操作でエラーなし', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILED`);
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
