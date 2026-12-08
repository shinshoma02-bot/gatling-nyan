// M1 動作確認: node tests/smoke.js
// 起動エラー・移動速度（短足0.8倍）・障害物の当たり判定・仮想スティック・スクリーンショットを確認する
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const root = path.join(__dirname, '..');
const outDir = path.join(root, 'docs', 'screenshots');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png' };

const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/') p = '/index.html';
  const f = path.join(root, p);
  fs.readFile(f, (err, data) => {
    if (err) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' });
    res.end(data);
  });
});

let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`);
  if (!ok) failures++;
}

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

(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch();
  fs.mkdirSync(outDir, { recursive: true });

  // ---- PC ----
  const pc = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  pc.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  pc.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  let pcBgm404 = 0;
  pc.on('response', (r) => { if (r.status() === 404 && r.url().includes('/assets/bgm/')) pcBgm404++; });
  await pc.goto(url);
  await pc.waitForTimeout(300);
  check('起動エラーなし', withoutBgmMissing(errors, pcBgm404).length === 0, withoutBgmMissing(errors, pcBgm404).join(' | '));

  // 計測中は実時間で進まないよう止める（simulate で手動に進める）
  // 敵が出ると、ガトリングの回転で移動が遅くなるので、移動テストでは出現を止める
  await pc.evaluate(() => { game.frozen = true; game.start(); game.enemies.timer = 1e9; });
  // 移動は左スティック（タッチと同じ経路）で行う。press(dx,dy): 土台から、向き(dx,dy)へ半径いっぱい倒す
  await pc.evaluate(() => {
    const c = document.getElementById('game');
    const ev = (type, x, y) => c.dispatchEvent(new PointerEvent(type, { pointerId: 9, pointerType: 'touch', clientX: x, clientY: y, bubbles: true }));
    window.__press = (dx, dy) => { const L = game.input.layout(); ev('pointerdown', L.left.x, L.left.y); ev('pointermove', L.left.x + dx * L.R, L.left.y + dy * L.R); };
    window.__release = () => ev('pointerup', 0, 0);
  });

  // 移動速度: 左スティックを右へ1秒倒す → 標準180 × 0.8 = 144 px/s
  // 家具のない所から測る（新しい部屋の配置に合わせる）
  await pc.evaluate(() => { game.player.x = 400; game.player.y = 700; });
  let x0 = await pc.evaluate(() => game.player.x);
  await pc.evaluate(() => window.__press(1, 0));
  await pc.evaluate(() => game.simulate(1));
  await pc.evaluate(() => window.__release());
  let dx = (await pc.evaluate(() => game.player.x)) - x0;
  check('短足の移動速度（右1秒）が 144 px', Math.abs(dx - 144) < 0.5, `dx=${dx.toFixed(2)}`);
  check('標準比 0.8 倍', Math.abs(dx / 180 - 0.8) < 0.005, `ratio=${(dx / 180).toFixed(3)}`);

  // 斜め移動でも速度が上がらない（長さを1に正規化）
  const p0 = await pc.evaluate(() => ({ x: game.player.x, y: game.player.y }));
  await pc.evaluate(() => window.__press(1, 1));
  await pc.evaluate(() => game.simulate(0.5));
  await pc.evaluate(() => window.__release());
  const p1 = await pc.evaluate(() => ({ x: game.player.x, y: game.player.y }));
  const dist = Math.hypot(p1.x - p0.x, p1.y - p0.y);
  check('斜め移動も 0.5秒で 72 px（速度は増えない）', Math.abs(dist - 72) < 0.5, `dist=${dist.toFixed(2)}`);

  // 家具（ソファ x:90-410, y:130-260）へ真下から突っ込んでも中に入らない
  // ソファ（下の横の座面）の真下から、上へ進む
  await pc.evaluate(() => { game.player.x = 1300; game.player.y = 1062; });
  await pc.evaluate(() => window.__press(0, -1));
  await pc.evaluate(() => game.simulate(2));
  await pc.evaluate(() => window.__release());
  const sofa = await pc.evaluate(() => {
    const r = game.stage.obstacles.find((o) => o.name === 'sofa-base');
    const p = game.player;
    const inside = p.x > r.x && p.x < r.x + r.w && p.y > r.y && p.y < r.y + r.h;
    return { y: p.y, inside, bottom: r.y + r.h };
  });
  check('ソファにめり込まない', !sofa.inside && sofa.y >= sofa.bottom + 17, `y=${sofa.y.toFixed(1)}, sofa bottom=${sofa.bottom}`);

  // 壁の外へ出ない
  await pc.evaluate(() => { game.player.x = 100; game.player.y = 900; });
  await pc.evaluate(() => window.__press(-1, 0));
  await pc.evaluate(() => game.simulate(3));
  await pc.evaluate(() => window.__release());
  const wallX = await pc.evaluate(() => game.player.x);
  // 壁は絵の端（余白0）。体の半径（18）の分だけ内側で止まる
  check('壁の内側で止まる', wallX >= 18 - 0.01 && wallX < 40, `x=${wallX.toFixed(2)}`);

  // 移動スティック（スマホ想定の touch ポインタ）: 左下の固定の土台を押して、右へ強く倒すと右へ動く
  await pc.evaluate(() => { game.player.x = 600; game.player.y = 900; });
  await pc.evaluate(() => {
    const c = document.getElementById('game');
    const base = game.input.layout().left;          // 左下の固定の位置
    const fire = (type, x, y) => c.dispatchEvent(new PointerEvent(type, {
      pointerId: 7, pointerType: 'touch', clientX: x, clientY: y, bubbles: true,
    }));
    fire('pointerdown', base.x, base.y);
    fire('pointermove', base.x + 60, base.y); // 半径いっぱい右へ
  });
  const mv = await pc.evaluate(() => game.input.move());
  check('移動スティック右倒しで x 方向 +1', Math.abs(mv.x - 1) < 0.01 && Math.abs(mv.y) < 0.01, `move=${JSON.stringify(mv)}`);
  await pc.evaluate(() => game.simulate(0.5));
  const stickX = await pc.evaluate(() => game.player.x);
  check('スティックで右へ移動', stickX > 600 + 60, `x=${stickX.toFixed(1)}`);
  await pc.evaluate(() => {
    const c = document.getElementById('game');
    c.dispatchEvent(new PointerEvent('pointerup', { pointerId: 7, pointerType: 'touch', bubbles: true }));
  });
  const mvAfter = await pc.evaluate(() => game.input.move());
  check('指を離すと止まる', mvAfter.x === 0 && mvAfter.y === 0);

  // スクリーンショット（人が見る用なので DPR 2）
  await pc.evaluate(() => { game.player.x = 600; game.player.y = 900; });
  await pc.waitForTimeout(200);
  await pc.screenshot({ path: path.join(outDir, 'm1-desktop.png') });
  await pc.close();

  // ---- スマホ（縦持ち・タッチ） ----
  const ctxM = await browser.newContext({
    viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2,
  });
  const mob = await ctxM.newPage();
  const mErrors = [];
  mob.on('pageerror', (e) => mErrors.push('pageerror: ' + e.message));
  mob.on('console', (m) => { if (m.type() === 'error') mErrors.push('console: ' + m.text()); });
  let mobBgm404 = 0;
  mob.on('response', (r) => { if (r.status() === 404 && r.url().includes('/assets/bgm/')) mobBgm404++; });
  await mob.goto(url);
  await mob.waitForTimeout(300);
  await mob.evaluate(() => {
    const c = document.getElementById('game');
    const base = game.input.layout().left;
    c.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 3, pointerType: 'touch', clientX: base.x, clientY: base.y, bubbles: true }));
    c.dispatchEvent(new PointerEvent('pointermove', { pointerId: 3, pointerType: 'touch', clientX: base.x + 30, clientY: base.y - 30, bubbles: true }));
  });
  await mob.waitForTimeout(150);
  await mob.screenshot({ path: path.join(outDir, 'm1-mobile.png') });
  check('スマホ表示でエラーなし', withoutBgmMissing(mErrors, mobBgm404).length === 0, withoutBgmMissing(mErrors, mobBgm404).join(' | '));
  await ctxM.close();

  await browser.close();
  server.close();
  console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILED`);
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
