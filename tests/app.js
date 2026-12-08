// アプリ化の確認: node tests/app.js
// 1) キャンバスは安全領域の中（PCでは余白0）・キャンバス基準の座標に直る（ずれていても押した所が合う）
// 2) 外部へ通信しない（フォント・素材は同梱。LINEボタンを押すまで外へは出ない＝オフラインで遊べる）
// 3) iOS の横向き固定・アプリの印（favicon・manifest）が入っている
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');
const root = path.join(__dirname, '..');
const url = 'file://' + path.join(root, 'index.html');
let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`);
  if (!ok) failures++;
}

(async () => {
  // --- 3) ファイルの確認（ブラウザ不要）---
  const plist = fs.readFileSync(path.join(root, 'app/ios/App/App/Info.plist'), 'utf-8');
  const orient = plist.match(/UISupportedInterfaceOrientations<\/key>\s*<array>([\s\S]*?)<\/array>/)[1];
  check('iPhoneは横向きだけ', orient.includes('LandscapeLeft') && !orient.includes('Portrait'));
  check('iPadも横向きだけ', /~ipad<\/key>\s*<array>[\s\S]*?<\/array>/.test(plist) &&
    !/~ipad<\/key>\s*<array>[\s\S]*?Portrait[\s\S]*?<\/array>/.test(plist));
  const man = JSON.parse(fs.readFileSync(path.join(root, 'manifest.webmanifest'), 'utf-8'));
  check('manifest は横向き・全画面', man.orientation === 'landscape' && man.display === 'fullscreen');
  check('仮アイコンがある', fs.existsSync(path.join(root, 'favicon.png')) && fs.existsSync(path.join(root, 'icon-512.png')));
  check('アプリのアイコン・スプラッシュが入っている',
    fs.existsSync(path.join(root, 'app/ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png')) &&
    fs.existsSync(path.join(root, 'app/ios/App/App/Assets.xcassets/Splash.imageset')));

  // アイコン・スプラッシュが、差し替えた絵（1024・2048）から作られている
  const { execSync } = require('child_process');
  const dims = (f) => execSync(`python3 -c "from PIL import Image;print(*Image.open('${f}').size)"`).toString().trim();
  const AS = path.join(root, 'app/ios/App/App/Assets.xcassets');
  check('アプリのアイコンは1024×1024', dims(path.join(AS, 'AppIcon.appiconset/AppIcon-512@2x.png')) === '1024 1024');
  check('スプラッシュの元は2048×2048', dims(path.join(root, 'app/resources/splash.png')) === '2048 2048');
  check('アイコンの元は1024×1024', dims(path.join(root, 'app/resources/icon.png')) === '1024 1024');
  const splashJson = JSON.parse(fs.readFileSync(path.join(AS, 'Splash.imageset/Contents.json'), 'utf-8'));
  const missing = splashJson.images.filter((i) => !fs.existsSync(path.join(AS, 'Splash.imageset', i.filename)));
  check('スプラッシュの設定が指す画像がすべてある', missing.length === 0, missing.map((i) => i.filename).join(' '));

  // --- 1)(2) ブラウザで確認 ---
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const external = [];
  page.on('request', (r) => { if (!r.url().startsWith('file:') && !r.url().startsWith('data:')) external.push(r.url()); });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(url);
  await page.waitForTimeout(400);
  const box = await page.evaluate(() => {
    const c = document.getElementById('game');
    const r = c.getBoundingClientRect();
    return { x: r.left, y: r.top, w: r.width, h: r.height, cw: c.clientWidth, ch: c.clientHeight, sw: screenW, sh: screenH };
  });
  check('PCではキャンバスが画面いっぱい', box.x === 0 && box.y === 0 && box.w === 1280 && box.h === 720, JSON.stringify(box));
  check('描く大きさ = キャンバスの大きさ', box.sw === box.cw && box.sh === box.ch);

  // 安全領域を想定して、キャンバスを左右上下に寄せても、押した点がキャンバス内で合う
  await page.evaluate(() => {
    const c = document.getElementById('game');
    c.style.left = '44px'; c.style.top = '20px'; c.style.width = '1192px'; c.style.height = '680px';
    window.dispatchEvent(new Event('resize'));
  });
  await page.waitForTimeout(100);
  const shifted = await page.evaluate(() => {
    const c = document.getElementById('game');
    const r = c.getBoundingClientRect();
    return { x: r.left, y: r.top, sw: screenW, sh: screenH, cw: c.clientWidth };
  });
  check('寄せた後も描く大きさが合う', shifted.sw === shifted.cw && shifted.x === 44, JSON.stringify(shifted));
  // タイトルの「LINE」ボタンの位置（画面の座標）を、キャンバスの位置を足して押す → ちゃんと押せる
  await page.evaluate(() => { game.screen = 'over'; game.endAt = performance.now() - 5000; game.buttons = []; });
  await page.waitForTimeout(50);
  const btn = await page.evaluate(() => {
    game.endAt = performance.now() - 5000;
    game.simulate(0);
    const b = game.buttons.find((x) => x.action === 'title');
    if (!b) return null;
    const r = document.getElementById('game').getBoundingClientRect();
    return { cx: r.left + b.x + b.w / 2, cy: r.top + b.y + b.h / 2 };
  });
  if (btn) {
    await page.mouse.click(btn.cx, btn.cy);
    const after = await page.evaluate(() => game.screen);
    check('ずらした後も、画面のボタンを押せる', after === 'title', `screen=${after}`);
  } else {
    check('ずらした後も、画面のボタンを押せる', false, 'ボタンが出ていない');
  }

  check('外部への通信がない（オフラインで遊べる）', external.length === 0, external.join(' '));
  check('エラーなし', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(failures ? `\n${failures} failed` : '\nall passed');
  process.exit(failures ? 1 : 0);
})();
