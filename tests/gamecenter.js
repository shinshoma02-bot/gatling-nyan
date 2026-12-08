// Game Center（ランキング）の確認: node tests/gamecenter.js
// Web版では何も起きないこと、アプリ版（Capacitor の偽物を入れて）では送信とボタンが動くことを確かめる。
// 実機の Game Center は確かめられないので、ここではコードの組み込みだけを見る。
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const root = path.join(__dirname, '..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.ogg': 'audio/ogg' };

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

// 音源（assets/bgm/）が無い時の404は想定内。その分だけエラーから外す
function withoutBgmMissing(list, n) {
  const out = [];
  let left = n;
  for (const t of list) {
    if (left > 0 && /status of 404/.test(t)) { left--; continue; }
    out.push(t);
  }
  return out;
}

// アプリ版の偽物（Capacitor の GameCenter プラグイン）。呼ばれた内容を window.__gc に残す
function nativeStub({ signedIn, failSubmit }) {
  return `
    window.__gc = [];
    window.Capacitor = {
      isNativePlatform: () => true,
      Plugins: {
        Browser: { open: () => {} },
        GameCenter: {
          signIn: async () => { __gc.push(['signIn']); return { signedIn: ${signedIn} }; },
          submitScore: async (o) => {
            __gc.push(['submit', o.board, o.value]);
            if (${failSubmit} && o.board === 'gatlingnyan_endless_time') throw new Error('boom');
            return {};
          },
          showLeaderboards: async () => { __gc.push(['show']); return {}; },
        },
      },
    };
  `;
}

// 1回分の流れ: タイトル（ボタン確認）→ ボタン押下 → エンドレスの終わり（送信確認）→ リザルト（ボタン確認）
async function runScenario(browser, init) {
  const page = await browser.newPage({ viewport: { width: 844, height: 390 } });
  const errors = [];
  let bgm404 = 0;
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  page.on('response', (r) => { if (r.status() === 404 && r.url().includes('/assets/bgm/')) bgm404++; });
  if (init) await page.addInitScript(init);
  await page.goto(url);
  await page.waitForTimeout(300);
  return { page, errors, bgm404 };
}

let url;
(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  url = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch();

  // ---- 1. Web版: 何も起きない ----
  {
    const { page, errors, bgm404 } = await runScenario(browser, null);
    const web = await page.evaluate(() => {
      game.titleT = titleIntroEnd();
      return { plugin: GameCenter.plugin() === null, canShow: GameCenter.canShowBoards() };
    });
    await page.waitForTimeout(150);
    const titleBtn = await page.evaluate(() => game.buttons.some((b) => b.action === 'gcBoards'));
    check('Web版: GameCenter のプラグインが無い（null）', web.plugin === true);
    check('Web版: ランキングのボタンを出さない（タイトル）', web.canShow === false && titleBtn === false);
    await page.evaluate(() => {
      game.start();
      game.endlessRun = true;
      game.endlessT = 42.7;
      game.endless = true;
      endRun('over');
    });
    await page.waitForTimeout(100);
    check('Web版: エンドレスの終わりでも送信の例外なし', withoutBgmMissing(errors, bgm404).length === 0,
      withoutBgmMissing(errors, bgm404).join(' | '));
    await page.close();
  }

  // ---- 2. アプリ版・サインイン済み: サインイン、ボタン、送信、リーダーボード ----
  {
    const { page, errors, bgm404 } = await runScenario(browser, nativeStub({ signedIn: true, failSubmit: false }));
    await page.waitForTimeout(100);
    const signed = await page.evaluate(() => GameCenter.signedIn === true);
    check('アプリ版: 起動時に静かにサインインを試す（済み）', signed, `calls=${JSON.stringify(await page.evaluate(() => __gc))}`);

    await page.evaluate(() => { game.titleT = titleIntroEnd(); });
    await page.waitForTimeout(150);
    const titleBtn = await page.evaluate(() => game.buttons.some((b) => b.action === 'gcBoards'));
    check('アプリ版: タイトルにランキングのボタン', titleBtn);

    await page.evaluate(() => doAction('gcBoards'));
    await page.waitForTimeout(50);
    const shown = await page.evaluate(() => __gc.some((c) => c[0] === 'show'));
    check('アプリ版: ランキングのボタンでリーダーボードを開く', shown);

    await page.evaluate(() => {
      game.start();
      game.endlessRun = true;
      game.endlessT = 42.7;
      game.endless = true;
      game.enemies.kills = 7;   // 撃破を入れて、スコアを0以外にする
      game.totalXp = 13;
      window.__expScore = Math.floor(game.score());
      endRun('over');
    });
    await page.waitForTimeout(100);
    const sent = await page.evaluate(() => __gc.filter((c) => c[0] === 'submit'));
    const exp = await page.evaluate(() => ({ score: window.__expScore, s: CONFIG.gamecenter.scoreBoard, t: CONFIG.gamecenter.timeBoard }));
    check('アプリ版: エンドレスの終わりに、スコアを送る（0より大きい値）',
      exp.score > 0 && sent.some((c) => c[1] === exp.s && c[2] === exp.score), JSON.stringify(sent));
    check('アプリ版: エンドレスの終わりに、生存時間（秒）を送る',
      sent.some((c) => c[1] === exp.t && c[2] === 42), JSON.stringify(sent));

    // リザルトのボタン（数え終わった後に出る）
    await page.evaluate(() => { game.endAt -= 1e6; });
    await page.waitForTimeout(150);
    const resBtn = await page.evaluate(() => game.buttons.some((b) => b.action === 'gcBoards'));
    check('アプリ版: リザルトにランキングのボタン', resBtn);
    check('アプリ版: 送信やボタンでエラーなし', withoutBgmMissing(errors, bgm404).length === 0,
      withoutBgmMissing(errors, bgm404).join(' | '));
    await page.close();
  }

  // ---- 3. アプリ版・未サインイン: ボタンを出さず、送信もしない。ゲームは進む ----
  {
    const { page, errors, bgm404 } = await runScenario(browser, nativeStub({ signedIn: false, failSubmit: false }));
    await page.waitForTimeout(100);
    await page.evaluate(() => { game.titleT = titleIntroEnd(); });
    await page.waitForTimeout(150);
    const titleBtn = await page.evaluate(() => game.buttons.some((b) => b.action === 'gcBoards'));
    check('未サインイン: ランキングのボタンを出さない', titleBtn === false);
    await page.evaluate(() => {
      game.start();
      game.endlessRun = true;
      game.endlessT = 5;
      game.endless = true;
      endRun('over');
    });
    await page.waitForTimeout(100);
    const sent = await page.evaluate(() => __gc.filter((c) => c[0] === 'submit').length);
    check('未サインイン: 送信しない', sent === 0, `submits=${sent}`);
    const screen = await page.evaluate(() => game.screen);
    check('未サインイン: ゲームは止まらず、リザルトに進む', screen === 'over', `screen=${screen}`);
    check('未サインイン: エラーなし', withoutBgmMissing(errors, bgm404).length === 0,
      withoutBgmMissing(errors, bgm404).join(' | '));
    await page.close();
  }

  // ---- 4. アプリ版・送信が失敗しても、ゲームは続く（例外にならない） ----
  {
    const { page, errors, bgm404 } = await runScenario(browser, nativeStub({ signedIn: true, failSubmit: true }));
    await page.waitForTimeout(100);
    await page.evaluate(() => {
      game.start();
      game.endlessRun = true;
      game.endlessT = 9;
      game.endless = true;
      endRun('over');
    });
    await page.waitForTimeout(150);
    const screen = await page.evaluate(() => game.screen);
    check('送信が失敗しても: リザルトに進み、エラーにならない', screen === 'over' && withoutBgmMissing(errors, bgm404).length === 0,
      withoutBgmMissing(errors, bgm404).join(' | '));
    await page.close();
  }

  await browser.close();
  server.close();
  console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILED`);
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
