// 永続強化の初期化の確認: node tests/perm-reset.js
// 初期化は確認を挟む（押した直後には実行しない）。実行すると、強化は0に戻り、使ったおやつポイントが全部戻る。保存されて、再読み込みしても戻らない
const path = require('path');
const { chromium } = require('playwright');
const url = 'file://' + path.join(__dirname, '..', 'index.html');
const PERM = ['boots', 'cool', 'bullet', 'magnet', 'hp'];   // 永続強化の一覧（テストの中で持つ）
let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`);
  if (!ok) failures++;
}

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await page.goto(url);
  await page.waitForTimeout(300);

  // 画面のボタンを、本物のクリックで押す
  const clickAction = async (action) => {
    await page.waitForTimeout(80);
    const r = await page.evaluate((a) => {
      const b = game.buttons.find((x) => x.action === a);
      if (!b) return null;
      const c = document.getElementById('game').getBoundingClientRect();
      return { x: c.left + b.x + b.w / 2, y: c.top + b.y + b.h / 2, disabled: !!b.disabled };
    }, action);
    if (!r) return null;
    await page.mouse.click(r.x, r.y);
    return r;
  };

  // 準備: ポイントを渡して、強化を3つ買う（段階を上げる）
  await page.evaluate(() => {
    localStorage.clear();
    game.save.points = 100000;
    buyPerm('boots'); buyPerm('boots'); buyPerm('hp');
    buyPerm('bullet');
    game.save.points = 300;    // 買った後の残りを、わかりやすい数にする
    writeSave();
  });
  const before = await page.evaluate(() => ({ perm: { ...game.save.perm }, points: game.save.points, spent: permSpent() }));
  check('準備: 強化を買った状態（使ったポイントが分かる）', before.perm.boots === 2 && before.perm.hp === 1 && before.perm.bullet === 1 && before.spent > 0, JSON.stringify(before));

  // 強化画面へ（タップで）
  await page.evaluate(() => { game.screen = 'title'; game.titleT = titleIntroEnd() + 0.1; });
  await clickAction('shop');
  await page.waitForTimeout(80);
  check('強化画面に「初期化」ボタンがある', (await page.evaluate(() => game.buttons.map((b) => b.action).includes('permReset'))) === true);

  // 1回目: 確認が出るだけ。強化もポイントも変わらない
  const r1 = await clickAction('permReset');
  await page.waitForTimeout(80);
  const afterFirst = await page.evaluate(() => ({ confirm: game.permConfirm, perm: { ...game.save.perm }, points: game.save.points, actions: game.buttons.map((b) => b.action) }));
  check('押すと確認が出る（まだ実行しない）', afterFirst.confirm === true && afterFirst.perm.boots === 2 && afterFirst.points === 300, JSON.stringify(afterFirst));
  check('確認の間は、「初期化する」と「やめる」だけ押せる', afterFirst.actions.join() === 'permResetYes,permResetNo', afterFirst.actions.join(','));

  // 「やめる」: 何も変わらない
  await clickAction('permResetNo');
  await page.waitForTimeout(80);
  const cancel = await page.evaluate(() => ({ confirm: game.permConfirm, perm: { ...game.save.perm }, points: game.save.points }));
  check('「やめる」で確認が閉じて、何も変わらない', cancel.confirm === false && cancel.perm.boots === 2 && cancel.points === 300, JSON.stringify(cancel));

  // もう一度押して、「初期化する」: 全部0に戻り、使ったポイントが戻る
  await clickAction('permReset');
  await clickAction('permResetYes');
  await page.waitForTimeout(80);
  const done = await page.evaluate(() => ({ perm: { ...game.save.perm }, points: game.save.points, spent: permSpent(), stored: JSON.parse(localStorage.getItem(CONFIG.saveKey)) }));
  check('初期化: 強化が全部0に戻る', PERM.every((id) => done.perm[id] === 0), JSON.stringify(done.perm));
  check('初期化: 使ったおやつポイントが全部戻る（300 + 使った分）', done.points === 300 + before.spent, `${done.points} = 300 + ${before.spent}`);
  check('初期化を保存している（保存の中身も0）', PERM.every((id) => (done.stored.perm[id] || 0) === 0) && done.stored.points === done.points);

  // 再読み込みしても戻らない
  await page.reload();
  await page.waitForTimeout(300);
  const reloaded = await page.evaluate(() => ({ perm: { ...game.save.perm }, points: game.save.points }));
  check('再読み込みしても、初期化した状態のまま', PERM.every((id) => reloaded.perm[id] === 0) && reloaded.points === done.points, JSON.stringify(reloaded));

  // 買った強化が無いときは、初期化は押せない
  await page.evaluate(() => { game.screen = 'title'; game.titleT = titleIntroEnd() + 0.1; });
  await clickAction('shop');
  await page.waitForTimeout(80);
  const nothing = await page.evaluate(() => game.buttons.find((b) => b.action === 'permReset'));
  check('買った強化が無いときは「初期化」は押せない', !!nothing && nothing.disabled === true);

  check('起動・操作でエラーなし', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILED`);
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
