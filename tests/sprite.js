// 猫の絵の確認: node tests/sprite.js
// 画像が読めているか・状態で絵が切り替わるか・狙いの左右で反転するか・毛玉が銃口から出るか・スクリーンショット
const path = require('path');
const { chromium } = require('playwright');

const url = 'file://' + path.join(__dirname, '..', 'index.html');
const outDir = path.join(__dirname, '..', 'docs', 'screenshots');
let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`);
  if (!ok) failures++;
}

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 });
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await page.goto(url);
  // 「右へ動く」: 左スティックを右いっぱいに倒す（タッチと同じ入力。キーボードは使わない）
  await page.evaluate(() => {
    window.__right = (on) => {
      const L = game.input.layout().left;
      game.input.stickL = on ? { id: 9, x: L.x + Input.STICK_RADIUS, y: L.y } : null;
    };
  });
  await page.waitForTimeout(300);
  await page.evaluate(() => { game.frozen = true; game.start(); game.enemies.timer = 1e9; game.input.fire = () => true; });

  // ---- 画像が読めている（3枚とも 480×480） ----
  const imgs = await page.evaluate(() => Object.fromEntries(Object.entries(PLAYER_IMAGES).map(([k, im]) => [k, [im.complete, im.naturalWidth, im.naturalHeight]])));
  for (const k of ['base', 'overheat']) {
    const [done, w, h] = imgs[k];
    check(`画像 player-${k}.png が読める（480×480）`, done && w === 480 && h === 480, `${done} ${w}x${h}`);
  }

  // ---- 状態で絵が切り替わる ----
  const st = await page.evaluate(() => {
    game.enemies.list = [];
    game.simulate(0.1);
    const idle = game.player.state();
    const r = new Rat(game.player.x + 200, game.player.y);
    r.speed = 0;
    game.enemies.list.push(r);
    game.simulate(0.1);
    const firing = game.player.state();
    game.player.gatling.overheated = true;
    game.player.gatling.overheatLeft = 2;
    const oh = game.player.state();
    game.player.gatling.overheated = false;
    return { idle, firing, oh };
  });
  check('止まっている時は base（立ち絵）', st.idle === 'base', st.idle);
  check('止まって撃つと威嚇版（threat）', st.firing === 'threat', st.firing);
  check('オーバーヒート中は overheat', st.oh === 'overheat', st.oh);

  const walkImgs = await page.evaluate(() => WALK_IMAGES.map((im) => [im.complete, im.naturalWidth, im.naturalHeight]));
  check('歩行コマ walk-1〜8 が読める（480×480）', walkImgs.length === 8 && walkImgs.every(([d, w, h]) => d && w === 480 && h === 480));
  const walkfImgs = await page.evaluate(() => WALKF_IMAGES.map((im) => [im.complete, im.naturalWidth, im.naturalHeight]));
  check('威嚇版の歩行コマ walkf-1〜8 が読める（480×480）', walkfImgs.length === 8 && walkfImgs.every(([d, w, h]) => d && w === 480 && h === 480));

  // ---- 歩行: 移動中はコマが進み（毎秒約11コマ）、止まると立ち絵に戻る。射撃中は射撃の絵 ----
  const anim = await page.evaluate(() => {
    game.enemies.list = [];
    game.input.fire = () => false;             // 撃たずに歩く
    const p = game.player;
    p.x = 600; p.y = 900; p.gatling.overheated = false;
    window.__right(true);
    const idxOf = () => WALK_IMAGES.indexOf(p.spriteInfo().img);   // 歩くだけのとき（通常版）
    let changes = 0; let prev = idxOf(); const seen = new Set();
    let movingState = '';
    for (let i = 0; i < 60; i++) {             // 1秒間
      game.simulate(1 / 60);
      const idx = idxOf();
      if (idx !== prev && idx >= 0) { changes++; prev = idx; seen.add(idx); }
      movingState = p.state();
    }
    window.__right(false);
    game.simulate(0.3);
    const stopped = p.state();
    // 撃ちながら歩く → 歩行コマは止まらず進む（射撃の絵には変えない）
    game.input.fire = () => true;
    const r = new Rat(p.x + 250, p.y); r.speed = 0; r.hp = 1e9; game.enemies.list = [r];
    window.__right(true);
    let fChanges = 0; let fPrev = p.frameIndex(); const fSeen = new Set();
    const shots0 = p.gatling.shots;
    let fOk = true;                            // 撃っている間は威嚇版のコマを使う
    for (let i = 0; i < 120; i++) {            // 2秒間、撃ちながら歩く（撃つと移動が遅いので、コマ送りも遅い。8コマを見るには2秒要る）
      game.simulate(1 / 60);
      const idx = p.frameIndex();
      if (p.spriteInfo().img !== WALKF_IMAGES[idx]) fOk = false;
      if (idx !== fPrev && idx >= 0) { fChanges++; fPrev = idx; fSeen.add(idx); }
    }
    const firingWhileWalking = p.state();
    const shotsWhileWalking = p.gatling.shots - shots0;
    window.__right(false);
    game.input.fire = () => false;
    game.enemies.list = [];
    // 撃つのをやめると通常版の歩行に戻る
    window.__right(true);
    game.input.fire = () => false;
    game.simulate(0.2);
    const backToWalk = { state: p.state(), img: WALK_IMAGES[p.frameIndex()] === p.spriteInfo().img };
    window.__right(false);
    return { changes, distinct: seen.size, movingState, stopped, firingWhileWalking, fChanges, fDistinct: fSeen.size, shotsWhileWalking, fOk, backToWalk };
  });
  // 基準は walkFps（50ms/コマ＝毎秒20コマ）。撃ちながらは移動が遅くなるので、コマ送りも少し遅くなる
  const fps = await page.evaluate(() => CONFIG.player.sprite.walkFps);
  check('移動中は歩行コマが進む（毎秒約20コマ・50ms/コマ）', anim.changes >= fps * 0.8 && anim.changes <= fps * 1.2, `changes/s=${anim.changes} fps=${fps.toFixed(2)}`);
  check('歩行は8コマすべてを使う', anim.distinct === 8, `distinct=${anim.distinct}`);
  check('移動中の状態は walk', anim.movingState === 'walk', anim.movingState);
  check('止まると立ち絵（base）に戻る', anim.stopped === 'base', anim.stopped);
  // 撃ちながらは移動が firingSpeedMul 倍なので、コマ送りも同じ割合で遅くなる（足が滑らないように）
  const fireFps = fps * (await page.evaluate(() => CONFIG.gatling.firingSpeedMul));
  check('撃ちながら歩くと、コマ送りも移動と同じ割合で遅くなる（毎秒約 ' + fireFps.toFixed(1) + ' コマ）', anim.fChanges / 2 >= fireFps * 0.75 && anim.fChanges / 2 <= fireFps * 1.25 && anim.shotsWhileWalking > 0, `changes/s=${(anim.fChanges / 2).toFixed(2)} shots=${anim.shotsWhileWalking}`);
  check('撃ちながら歩いても8コマすべてを使う', anim.fDistinct === 8, `distinct=${anim.fDistinct}`);
  check('撃ちながら歩くと威嚇版（threat）のコマを使う', anim.firingWhileWalking === 'threat' && anim.fOk, anim.firingWhileWalking);
  check('撃つのをやめると通常版の歩行に戻る', anim.backToWalk.state === 'walk' && anim.backToWalk.img, JSON.stringify(anim.backToWalk));

  // 止まって撃つと、威嚇版のコマが1つに固定される（今のコマで止まる）
  const standFire = await page.evaluate(() => {
    game.enemies.list = [];
    const p = game.player; p.x = 600; p.y = 900; p.gatling.overheated = false; p.gatling.spin = 0.5; p.gatling.atMaxTime = 0;
    window.__right(false);
    game.input.fire = () => true;
    const r = new Rat(p.x + 250, p.y); r.speed = 0; r.hp = 1e9; game.enemies.list = [r];
    const idxs = new Set();
    for (let i = 0; i < 60; i++) { game.simulate(1 / 60); idxs.add(p.frameIndex()); }
    const ok = p.spriteInfo().img === WALKF_IMAGES[p.frameIndex()];
    game.input.fire = () => false;
    game.enemies.list = [];
    return { frames: idxs.size, ok };
  });
  check('止まって撃つ間は威嚇版のコマを使う（コマは1つに固定）', standFire.ok && standFire.frames === 1, JSON.stringify(standFire));

  // ---- 歩行コマごとの銃口: 各コマの銃口を使う（実測した値と一致） ----
  // 歩行（walk-1〜8）は muzzle.walk、撃ちながらの威嚇版（walkf-1〜8）は muzzle.fire。どちらも同じ番号のコマで使う
  const muz = await page.evaluate(() => {
    const p = game.player;
    const S = CONFIG.player.sprite;
    const run = (firing) => {
      p.moving = true; p.gatling.firing = firing; p.hurtLeft = 0;
      const out = [];
      for (let i = 0; i < S.walkFrames; i++) {
        p.walkT = (i + 0.5) / S.walkFps;   // そのコマの真ん中
        const info = p.spriteInfo();
        const img = firing ? WALKF_IMAGES[i] : WALK_IMAGES[i];
        out.push({ idx: p.frameIndex(), img: info.img === img, m: info.muzzle, want: (firing ? S.muzzle.fire : S.muzzle.walk)[i] });
      }
      return out;
    };
    const walk = run(false);
    const fire = run(true);
    p.moving = false; p.gatling.firing = false;
    return { walk, fire };
  });
  check('歩行コマごとに、そのコマの絵と銃口を使う（walk-1〜8・描き起こし）', muz.walk.every((o) => o.img && o.m.x === o.want.x && o.m.y === o.want.y), JSON.stringify(muz.walk.filter((o) => !o.img || o.m.x !== o.want.x)));
  check('撃ちながらの歩行（威嚇版）は、今の絵と銃口を使う', muz.fire.every((o) => o.img && o.m.x === o.want.x && o.m.y === o.want.y));
  // 銃は水平のまま、体と一緒に少し上下するだけ（コマごとに銃が暴れない）
  const steady = await page.evaluate(() => Object.entries(CONFIG.player.sprite.muzzle).filter(([, a]) => Array.isArray(a)).map(([k, a]) => {
    const r = (n) => Math.max(...a.map((m) => m[n])) - Math.min(...a.map((m) => m[n]));
    return { k, n: a.length, dx: r('x'), dy: r('y') };
  }));
  check('歩行・射撃・被弾の銃口は、8コマの間ほとんど動かない（銃が暴れない）', steady.length === 3 && steady.every((o) => o.n === 8 && o.dx <= 2 && o.dy <= 10), JSON.stringify(steady));
  // 止まって撃つ時は、足が全部着いているコマで止まる
  const still = await page.evaluate(() => {
    const q = new Player(0, 0); const S = CONFIG.player.sprite; const got = new Set();
    for (let i = 0; i < 8; i++) { q.walkT = (i + 0.5) / S.walkFps; got.add(q.frameIndex()); }
    return { got: [...got].sort(), want: S.stillFrames };
  });
  check('止まって撃つ時は、4本の足が着いたコマで止まる', JSON.stringify(still.got) === JSON.stringify(still.want), JSON.stringify(still));

  // ---- 射撃の見た目: 撃つと銃口フラッシュか硝煙が出る。オーバーヒート中は出ない ----
  const fxTest = await page.evaluate(() => {
    game.enemies.list = [];
    const p = game.player; p.x = 600; p.y = 900; p.gatling.overheated = false; p.gatling.spin = 0; p.gatling.atMaxTime = 0;
    window.__right(false);
    game.input.fire = () => true;
    const r = new Rat(p.x + 250, p.y); r.speed = 0; r.hp = 1e9; game.enemies.list = [r];
    let flashSeen = false; let puffMax = 0; let anyFx = false;
    for (let i = 0; i < 120; i++) {            // 2秒間、止まったまま撃つ
      game.simulate(1 / 60);
      if (p.fx.flashT > 0) flashSeen = true;
      puffMax = Math.max(puffMax, p.fx.puffs.length);
      if (p.fx.flashT > 0 || p.fx.puffs.length > 0) anyFx = true;
    }
    const firingNow = p.gatling.firing;
    // オーバーヒート: 撃てず、光も煙も出さない（今ある煙も消える）
    p.gatling.overheated = true; p.gatling.overheatLeft = 2;
    let ohFx = false;
    for (let i = 0; i < 30; i++) {
      game.simulate(1 / 60);
      if (p.fx.flashT > 0 || p.fx.puffs.length > 0) ohFx = true;
    }
    p.gatling.overheated = false;
    game.input.fire = () => false;
    game.enemies.list = [];
    return { flashSeen, puffMax, anyFx, firingNow, ohFx, shots: p.gatling.shots };
  });
  check('射撃中は銃口フラッシュか硝煙が出ている', fxTest.anyFx && fxTest.flashSeen && fxTest.puffMax > 0, `flash=${fxTest.flashSeen} puffs=${fxTest.puffMax}`);
  check('オーバーヒート中はフラッシュも硝煙も出ない', fxTest.ohFx === false);

  // ---- 撃ちながら歩く場面（スクリーンショット用に、撃った瞬間の絵を残す） ----
  const walkFire = await page.evaluate(() => {
    game.enemies.list = [];
    const p = game.player; p.x = 600; p.y = 900; p.gatling.overheated = false; p.gatling.spin = 0.6; p.gatling.atMaxTime = 0;
    game.input.fire = () => true;
    const r = new Rat(p.x + 260, p.y - 20); r.speed = 0; r.hp = 1e9; game.enemies.list = [r];
    window.__right(true);
    game.simulate(0.8);
    // 撃った瞬間で止める（フラッシュが見える）
    for (let i = 0; i < 120; i++) {
      const s0 = game.player.gatling.shots;
      game.simulate(1 / 60);
      if (game.player.gatling.shots > s0) break;
    }
    return { state: game.player.state(), flash: game.player.fx.flashT > 0, puffs: game.player.fx.puffs.length };
  });
  check('撃ちながら歩く場面の絵は威嚇版（threat）、フラッシュと硝煙あり', walkFire.state === 'threat' && walkFire.flash && walkFire.puffs > 0, JSON.stringify(walkFire));
  await page.screenshot({ path: path.join(outDir, 'm8-walk-firing.png') });
  await page.evaluate(() => { window.__right(false); game.input.fire = () => false; game.enemies.list = []; });

  // ---- 狙いの左右で反転（右を狙う → 右向き、左を狙う → 左向き） ----
  const flip = await page.evaluate(() => {
    game.enemies.list = [];
    const p = game.player;
    p.x = 600; p.y = 900;
    const right = new Rat(p.x + 250, p.y); right.speed = 0;
    game.enemies.list.push(right);
    game.simulate(0.2);                  // 方向転換（縮んでから反転）が終わるまで待つ
    const faceR = p.faceRight;
    const mR = p.muzzlePos();
    game.enemies.list = [];
    const left = new Rat(p.x - 250, p.y); left.speed = 0;
    game.enemies.list.push(left);
    game.simulate(0.2);
    const faceL = p.faceRight;
    const mL = p.muzzlePos();
    game.enemies.list = [];
    return { faceR, faceL, mR, mL, px: p.x };
  });
  check('右を狙うと右向き', flip.faceR === true);
  check('左を狙うと左向き', flip.faceL === false);
  check('銃口は狙いの側にある（右: 猫より右、左: 猫より左）', flip.mR.x > flip.px && flip.mL.x < flip.px, `R=${flip.mR.x.toFixed(1)} L=${flip.mL.x.toFixed(1)} px=${flip.px}`);

  // ---- 向きは回転しない（移動で向きが変わっても、角度は0のまま） ----
  // 絵は drawImage だけで描く。回転の命令が無いことは、ソースの確認で行う（下のテスト）
  const src = await page.evaluate(() => Player.prototype.draw.toString());
  check('絵の描画に回転（rotate）を使っていない', !/rotate\(/.test(src));

  // ---- 毛玉は銃口から出る ----
  const bullet = await page.evaluate(() => {
    game.enemies.list = [];
    game.bullets = [];
    const p = game.player;
    p.x = 600; p.y = 900;
    const r = new Rat(p.x + 300, p.y); r.speed = 0;
    game.enemies.list.push(r);
    game.input.fire = () => true;             // 射撃ボタンを押したまま
    game.player.gatling.update = Gatling.prototype.update; // 通常
    game.simulate(0.6);   // 撃ち始めから最初の1発まで約0.5秒
    const b = game.bullets[0];
    const m = p.muzzlePos();
    return { b: b ? { x: b.x, y: b.y } : null, m };
  });
  // 毛玉は発射後に進むので、「銃口の高さから、敵の方（右）へ飛んでいる」を確かめる
  check('毛玉が銃口の位置から出て、敵の方へ飛ぶ', !!bullet.b && bullet.b.x > bullet.m.x && bullet.b.x - bullet.m.x < 260 && Math.abs(bullet.b.y - bullet.m.y) < 5, JSON.stringify(bullet));

  // ---- スクリーンショット（待機・射撃（右）・射撃（左）・オーバーヒート） ----
  const shot = async (name, setup) => {
    await page.evaluate(setup);
    await page.waitForTimeout(80);
    await page.screenshot({ path: path.join(outDir, name) });
  };
  await shot('m6-normal.png', () => { game.enemies.list = []; game.player.gatling.overheated = false; game.player.gatling.spin = 0; game.player.x = 600; game.player.y = 900; game.player.faceRight = false; game.simulate(0.02); });
  await shot('m6-firing-right.png', () => {
    game.enemies.list = [];
    const r = new Rat(game.player.x + 230, game.player.y); r.speed = 0; game.enemies.list.push(r);
    game.player.gatling.spin = 1; game.simulate(0.05);
  });
  await shot('m6-firing-left.png', () => {
    game.enemies.list = [];
    const r = new Rat(game.player.x - 230, game.player.y); r.speed = 0; game.enemies.list.push(r);
    game.simulate(0.05);
  });
  await shot('m6-overheat.png', () => {
    game.enemies.list = [];
    game.player.gatling.overheated = true; game.player.gatling.overheatLeft = 2; game.simulate(0.02);
  });

  // ---- 歩行中のスクリーンショット（立ち絵と足元をそろえて見る） ----
  await page.evaluate(() => { game.enemies.list = []; game.input.fire = () => false; game.player.gatling.overheated = false; game.player.gatling.spin = 0; game.player.x = 600; game.player.y = 900; window.__right(true); game.simulate(0.3); });
  await page.waitForTimeout(80);
  await page.screenshot({ path: path.join(outDir, 'm7-walk.png') });
  await page.evaluate(() => { window.__right(false); game.simulate(0.3); });
  await page.waitForTimeout(80);
  await page.screenshot({ path: path.join(outDir, 'm7-base.png') });

  // ---- タイトル画面（通常の絵） ----
  await page.evaluate(() => { game.screen = 'title'; game.simulate(0.01); });
  await page.waitForTimeout(80);
  await page.screenshot({ path: path.join(outDir, 'm6-title.png') });

  check('起動・描画でエラーなし', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILED`);
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
