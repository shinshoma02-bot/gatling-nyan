// 画面ごとのBGMの切り替え: node tests/bgm-screens.js
// タイトル曲 → 通常戦闘 → リザルト → もう一度 → タイトルへ戻る → タイトル曲、を確かめる
// 音源ファイルは無くても動く。ここでは読み込みを「ダミーの曲」に差し替えて、切り替わった曲の名前を見る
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
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(url);
  await page.waitForTimeout(300);

  // 曲の設定（ファイル名）
  const cfg = await page.evaluate(() => ({ title: CONFIG.bgm.title.url, result: CONFIG.bgm.result.url }));
  check('タイトル曲・リザルト曲の設定がある', cfg.title === 'assets/bgm/title.ogg' && cfg.result === 'assets/bgm/result.ogg', JSON.stringify(cfg));

  // 読み込みを、ダミーの曲に差し替える（切り替わった名前が見えるように）
  await page.evaluate(() => {
    Sound.ensure();
    Bgm.load = (name) => Promise.resolve({
      buffer: Sound.ac.createBuffer(1, 4410, 44100), loopStart: 0, loopEnd: 0.1,
    });
  });
  // 起動直後はタイトル曲の指示になっている
  const boot = await page.evaluate(() => Bgm.mode);
  check('起動直後はタイトル曲の指示', boot === 'title', String(boot));

  // 1回の操作のあとに、いま鳴っている曲の名前を見る
  const now = async (fn) => {
    await page.evaluate(fn);
    await page.waitForTimeout(60);
    return page.evaluate(() => (Bgm.cur ? Bgm.cur.name : null));
  };
  const t0 = await page.evaluate(() => { Bgm.mode = null; Bgm.pending++; Bgm.setMode('title'); });
  await page.waitForTimeout(60);
  const titleNow = await page.evaluate(() => (Bgm.cur ? Bgm.cur.name : null));
  check('タイトル表示中はタイトル曲', titleNow === 'title', String(titleNow));

  const battle = await now(() => doAction('start'));
  check('プレイ開始で戦闘曲', battle === 'main', String(battle));

  const result1 = await now(() => endRun('over'));
  check('ゲームオーバーでリザルト曲', result1 === 'result', String(result1));

  const again = await now(() => doAction('start'));
  check('リザルトからもう一度遊ぶと戦闘曲', again === 'main', String(again));

  const clear = await now(() => endRun('clear'));
  check('クリアでもリザルト曲', clear === 'result', String(clear));

  const back = await now(() => doAction('title'));
  check('タイトルへ戻るとタイトル曲', back === 'title', String(back));

  // ショップを開いても、タイトル曲のまま
  const shop = await now(() => doAction('shop'));
  check('ショップではタイトル曲のまま', shop === 'title', String(shop));

  // 音量は今の曲と同じ（音OFFで0）
  await page.evaluate(() => { Sound.enabled = false; Bgm.update(); });
  await page.waitForTimeout(250);
  const off = await page.evaluate(() => Bgm.master.gain.value);
  check('音OFFならリザルト・タイトル曲も無音', Math.abs(off) < 0.02, String(off));
  await page.evaluate(() => { Sound.enabled = true; Bgm.update(); });

  const realErrors = errors.filter((t) => !/Fetch API cannot load|assets\/bgm\/|AudioContext/.test(t));
  check('エラーなし', realErrors.length === 0, realErrors.join(' | '));
  await browser.close();
  console.log(failures ? `\n${failures} failed` : '\nall passed');
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
