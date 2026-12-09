// 解放の案内（「リビングをクリアで庭が開く」）: 初期表示では出ず、ステージ名をタップした時だけ吹き出しで出る。
// 吹き出しは、チップ・他のボタンと重ならない。スクショは docs/screenshots/stage-hint-*.png。実行: node tests/stage-hint-shot.js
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
  for (const [w, h] of [[844, 390], [956, 440], [390, 844]]) {
    const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(url);
    await page.evaluate(() => { game.save.unlocked = { living: true, garden: false, park: false }; game.stageId = 'living'; game.stageHintAt = null; });
    await page.waitForFunction(() => game.buttons.some((b) => b.action === 'stage'), null, { timeout: 15000 });
    await page.waitForTimeout(300);
    // 初期表示: 案内は出ていない（吹き出しの描画を、文字の有無で確かめる）
    const hintText = '「リビング」をクリアで「庭」が開く';
    const before = await page.evaluate(() => {
      const L = titleLayout(innerWidth, innerHeight);
      const hits = [];
      const orig = text;
      text = function (...a) { if (String(a[1]).includes('が開く')) hits.push(a[1]); return orig(...a); };
      try { drawTitle(document.createElement('canvas').getContext('2d'), game, innerWidth, innerHeight); } finally { text = orig; }
      return hits.length;
    });
    check(`${w}x${h}: 初期表示では案内文が出ていない`, before === 0, `hits=${before}`);
    await page.screenshot({ path: path.join(__dirname, '..', 'docs', 'screenshots', `stage-hint-before-${w}x${h}.png`) });
    // ステージ名ボタンをタップ（押した時刻を入れる）→ 吹き出しが出る
    await page.evaluate(() => doAction('stage'));
    await page.waitForTimeout(250);
    const after = await page.evaluate((t) => {
      const L = titleLayout(innerWidth, innerHeight);
      const hits = [];
      const orig = text;
      text = function (...a) { if (String(a[1]).includes('が開く')) hits.push(a[1]); return orig(...a); };
      try { drawTitle(document.createElement('canvas').getContext('2d'), game, innerWidth, innerHeight); } finally { text = orig; }
      const b = L.stageBubble;
      const hit = (a, c) => a.x < c.x + c.w && c.x < a.x + a.w && a.y < c.y + c.h && c.y < a.y + a.h;
      const bad = [];
      L.chips.forEach((c, i) => { if (hit(b, c)) bad.push('チップ' + (i + 1)); });
      game.buttons.forEach((o) => { if (o.action !== 'stage' && hit(b, o)) bad.push(o.label); });
      return { hits: hits.length, text: hits[0] || '', bad, bubble: [b.x, b.y, b.w, b.h] };
    }, hintText);
    check(`${w}x${h}: ステージ名をタップすると案内文が出る`, after.hits === 1 && after.text === hintText, JSON.stringify(after.text));
    check(`${w}x${h}: 吹き出しが、チップ・他のボタンと重ならない`, after.bad.length === 0, after.bad.join('・') || 'なし');
    await page.screenshot({ path: path.join(__dirname, '..', 'docs', 'screenshots', `stage-hint-after-${w}x${h}.png`) });
    if (errors.length) { check(`${w}x${h}: エラーなし`, false, errors.join(' | ')); }
    await page.close();
  }
  await browser.close();
  console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILED`);
  process.exit(failures ? 1 : 0);
})();
