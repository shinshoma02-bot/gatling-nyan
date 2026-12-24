// 歩行アニメーション2件の確認: 隊長の歩行（4コマ）と、オーバーヒート中のヘトヘト歩行（8コマ）。
// 移動中は歩行コマを回し、止まると静止（座り絵）に戻ることを確かめる。実行: node tests/walk-anim.js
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
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(url);
  await page.waitForTimeout(400);

  // ---- 1. 大ネズミ隊長: 移動中は4コマを回す。静止画（mouse-captain）は、止まっている間だけ（歩いていない時は歩行コマを使わない） ----
  const cap = await page.evaluate(() => {
    game.start();
    game.enemies.timer = 1e9;
    game.enemies.list = [];
    const player = game.player;
    player.x = 600; player.y = 900;
    const e = new Rat(200, 500, 'captain');
    e.speed = 60;   // 移動させる
    game.enemies.list.push(e);
    const used = new Set();
    const frames = ART.mouseWalk.captain.map((im) => im.src);
    const orig = drawArt;
    drawArt = (ctx, img, ...rest) => { if (img && img.src) used.add(img.src); return orig(ctx, img, ...rest); };
    const ctx = document.createElement('canvas').getContext('2d');
    let distinctWhileMoving;
    try {
      for (let i = 0; i < 90; i++) { e.update(1 / 60, player, game.stage); e.draw(ctx, player); }
      distinctWhileMoving = [...used].filter((s) => frames.includes(s)).length;
      used.clear();
      // 止まる: 他のネズミと同じく、止まった時のコマで止まる（静止画には戻さない）
      e.speed = 0;
      for (let i = 0; i < 30; i++) { e.update(1 / 60, player, game.stage); e.draw(ctx, player); }
      var stillUsed = [...used];
    } finally { drawArt = orig; }
    return { distinctWhileMoving, frames, stillUsed, staticSrc: ART.mouse.captain.src };
  });
  check('隊長: 移動中は4コマすべてを回す', cap.distinctWhileMoving === 4, `distinct=${cap.distinctWhileMoving}`);
  check('隊長: 止まっている間は、そのコマで止まる（他のネズミと同じ）', cap.stillUsed.length === 1 && cap.frames.includes(cap.stillUsed[0]), JSON.stringify(cap.stillUsed));

  // ---- 2. 猫のヘトヘト歩行: オーバーヒート中に動くと walktired、止まると座り絵（overheat）に戻る ----
  const tired = await page.evaluate(() => {
    game.start();
    game.enemies.timer = 1e9;
    game.enemies.list = [];
    const p = game.player;
    p.x = 600; p.y = 900;
    const g = p.gatling;
    g.overheated = true; g.overheatLeft = 1e9; g.overheatTotal = 1e9; g.firing = false;
    const seen = new Set();
    const states = new Set();
    let movingImgs = 0;
    let tiredFrames = 0;
    // 動く（右へ）。ヘトヘト歩行は遅いので、8コマ全部を見るまで4秒
    let movingFeet = null;
    for (let i = 0; i < 240; i++) {
      p.update(1 / 60, { x: 1, y: 0 }, game.stage);
      states.add(p.state());
      const info = p.spriteInfo();
      const idx = WALKT_IMAGES.indexOf(info.img);
      if (idx >= 0) { tiredFrames++; seen.add(idx); movingFeet = info.feet; }
    }
    const movingState = p.state();
    // 止まる
    for (let i = 0; i < 30; i++) p.update(1 / 60, { x: 0, y: 0 }, game.stage);
    const stopped = { state: p.state(), img: p.spriteInfo().img === PLAYER_IMAGES.overheat };
    // 発射中のオーバーヒートは、移動していても座り絵のまま（通常歩行にもならない）
    return { states: [...states], distinct: seen.size, tiredFrames, movingState, stopped, feetX: movingFeet };
  });
  check('ヘトヘト歩行: 動いている間は tired 状態', tired.states.includes('tired') && tired.movingState === 'tired', JSON.stringify(tired.states));
  check('ヘトヘト歩行: 8コマすべてを回す', tired.distinct === 8, `distinct=${tired.distinct}`);
  check('ヘトヘト歩行: 止まると座り絵（overheat）に戻る', tired.stopped.state === 'overheat' && tired.stopped.img, JSON.stringify(tired.stopped));
  check('ヘトヘト歩行: 足元は通常歩行と同じ（y=440）', tired.feetX.y === 440, JSON.stringify(tired.feetX));

  // ---- 3. 画像の大きさ・足元（480×480・接地点の揃い）と、読み込み ----
  const imgs = await page.evaluate(() => ({
    tired: WALKT_IMAGES.map((im) => [im.complete, im.naturalWidth, im.naturalHeight]),
    cap: ART.mouseWalk.captain.map((im) => [im.complete, im.naturalWidth, im.naturalHeight]),
    tanuki: ART.mouseWalk[CONFIG.enemies.tanuki.art].map((im) => [im.complete, im.naturalWidth, im.naturalHeight]),
  }));
  check('ヘトヘト歩行の画像 8 枚が読める（480×480）', imgs.tired.length === 8 && imgs.tired.every(([d, w, h]) => d && w === 480 && h === 480), JSON.stringify(imgs.tired));
  check('隊長の歩行画像 4 枚が読める（480×480）', imgs.cap.length === 4 && imgs.cap.every(([d, w, h]) => d && w === 480 && h === 480), JSON.stringify(imgs.cap));
  check('タヌキの歩行画像 8 枚が読める（480×480）', imgs.tanuki.length === 8 && imgs.tanuki.every(([d, w, h]) => d && w === 480 && h === 480), JSON.stringify(imgs.tanuki));
  check('エラーなし', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILED`);
  process.exit(failures === 0 ? 0 : 1);
})();
