// 監査（2026-12-24）で見つけた不具合の回帰テスト: node tests/audit-fixes.js
// 1) 広告: 圏外で起動しても復帰する・読み込み失敗の後も1回目のタップで出る・出せない時は文が出る・待つ間にプレイを始めたら出さない
// 2) roundRect が無い端末（iOS 15）でも動く  3) ボス・隊長が必ず出る・猫のすぐそばに湧かない
// 6) 電話・広告などの後に音が戻る
// 4) OGG を鳴らせない端末で MP3 が鳴る  5) ctx.filter が無い端末でも、敵が光る
const path = require('path');
const http = require('http');
const fs = require('fs');
const { chromium } = require('playwright');
const root = path.join(__dirname, '..');
let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`);
  if (!ok) failures++;
}
const types = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2' };
const server = http.createServer((req, res) => {
  const p = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/, '') || 'index.html');
  fs.readFile(p, (err, data) => {
    if (err) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' });
    res.end(data);
  });
});

// LevelPlay の偽物。本物と同じく、読み込みは「頼む」だけで、結果は後から通知で来る。1回見ると、その広告は無くなる
const adStub = (o) => `
  window.__ad = { online: ${o.online}, init: 0, load: 0, show: 0, ready: false, fn: {}, loadMs: ${o.loadMs || 50}, initMs: ${o.initMs || 0} };
  window.Capacitor = { isNativePlatform: () => true, Plugins: { LevelPlay: {
    addListener: async (n, f) => { __ad.fn[n] = f; },
    requestTrackingAuthorization: async () => ({ status: 'denied' }),
    setConsent: async () => {},
    initialize: async () => { __ad.init++; await new Promise((r) => setTimeout(r, __ad.initMs)); if (!__ad.online) throw new Error('offline'); return {}; },
    loadRewarded: async () => { __ad.load++; setTimeout(() => {
      if (__ad.online) { __ad.ready = true; __ad.fn.loaded({ format: 'rewarded' }); }
      else __ad.fn.loadFailed({ format: 'rewarded', error: { code: 1, message: 'offline' } }); }, __ad.loadMs); },
    isReady: async () => ({ ready: __ad.ready }),
    showRewarded: async () => { __ad.show++; __ad.ready = false; return { shown: true, rewarded: true }; },
  } } };`;

server.listen(0, '127.0.0.1', async () => {
  const url = `http://127.0.0.1:${server.address().port}/index.html`;
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const open = async (init) => {
    const page = await browser.newPage({ viewport: { width: 844, height: 390 } });
    page.errs = [];
    page.on('pageerror', (e) => page.errs.push(e.message));
    if (init) await page.addInitScript(init);
    await page.goto(url);
    return page;
  };
  const done = async (page, name) => { check(`${name}: エラーなし`, page.errs.length === 0, page.errs.join(' | ')); await page.close(); };

  const ads = async () => {
    let p = await open(adStub({ online: false }));
    await p.waitForFunction(() => Ads.diag.init === 'NG', null, { timeout: 8000 });
    let r = await p.evaluate(async () => { const ok = await Ads.showReward(); return { ok, notice: Ads.notice && Ads.notice.text }; });
    check('広告: 圏外では報酬なし・「用意できませんでした」が出る', r.ok === false && /用意できません/.test(r.notice || ''), JSON.stringify(r));
    r = await p.evaluate(async () => { __ad.online = true; return { ok: await Ads.showReward(), ad: __ad }; });
    check('広告: 電波が戻れば、開き直さなくても1回目のタップで出る', r.ok === true && r.ad.show === 1, JSON.stringify(r));
    await done(p, '広告（圏外起動）');

    p = await open(adStub({ online: false }));
    await p.waitForFunction(() => Ads.diag.init === 'NG', null, { timeout: 8000 });
    await p.evaluate(() => { __ad.online = true; window.dispatchEvent(new Event('online')); });
    r = await p.waitForFunction(() => __ad.ready && Ads.loaded, null, { timeout: 3000 }).then(() => true, () => false);
    check('広告: 電波が戻った合図で、裏で読み込み直す', r);
    // 読み込みの失敗の通知 → 次のタップで読み直して出る
    r = await p.evaluate(async () => { __ad.ready = false; __ad.fn.loadFailed({ format: 'rewarded', error: {} }); const was = Ads.loaded; return { was, ok: await Ads.showReward() }; });
    check('広告: 読み込みに失敗した後も、1回目のタップで読み直して出る', r.was === false && r.ok === true, JSON.stringify(r));
    await done(p, '広告（復帰）');

    p = await open(adStub({ online: true, loadMs: 1200 }));
    await p.waitForFunction(() => __ad.load >= 1, null, { timeout: 8000 });
    r = await p.evaluate(async () => {
      const w = watchDaily(); game.start(); await w;
      return { show: __ad.show, screen: game.screen, pt: game.save.points, daily: game.save.dailyDate };
    });
    check('広告: 用意を待つ間にプレイを始めたら、途中で広告を出さない', r.show === 0 && r.screen === 'play' && !r.daily, JSON.stringify(r));
    await done(p, '広告（プレイ開始）');

    p = await open(adStub({ online: true, initMs: 60000 }));
    await p.waitForFunction(() => Ads.booted, null, { timeout: 8000 });
    r = await p.evaluate(async () => { const t = performance.now(); const ok = await Ads.showReward(); return { ok, ms: performance.now() - t, busy: Ads.busy }; });
    check('広告: 返事が来なくても、上限の時間で戻る（押せないままにならない）', r.ok === false && r.ms < 9500 && !r.busy, JSON.stringify(r));
    await done(p, '広告（返事なし）');
  };

  const draw = async () => {
    let p = await open('delete CanvasRenderingContext2D.prototype.roundRect; delete CanvasRenderingContext2D.prototype.filter;');
    const ok = await p.waitForFunction(() => game.buttons.some((b) => b.action === 'start'), null, { timeout: 10000 }).then(() => true, () => false);
    check('iOS 15: roundRect が無くても、タイトルのボタンが出る', ok);
    await p.waitForFunction(() => ART.boss.complete && ART.mouse.normal.complete && ART.boss.naturalWidth > 0);
    const c = await p.evaluate(() => {
      const mean = (filter) => {
        const cv = document.createElement('canvas'); cv.width = cv.height = 100;
        const g = cv.getContext('2d');
        drawArt(g, ART.boss, 50, 50, 100, ART_ANCHORS.boss, { filter });
        const d = g.getImageData(0, 0, 100, 100).data; let r = 0, b = 0, n = 0;
        for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) { r += d[i]; b += d[i + 2]; n++; }
        return { r: r / n, b: b / n, n };
      };
      return { base: mean(null), flash: mean(ART_FLASH), charge: mean(ART_CHARGE), rage: mean(ART_RAGE), sup: CANVAS_FILTER_OK };
    });
    check('iPhone: 被弾で白く光る', !c.sup && 255 - c.flash.r < (255 - c.base.r) * 0.55 && 255 - c.flash.b < (255 - c.base.b) * 0.55, JSON.stringify(c));
    check('iPhone: 突撃・第2フェーズで赤くなる', c.charge.r - c.charge.b > c.base.r - c.base.b + 40 && c.rage.r - c.rage.b > c.base.r - c.base.b + 40);
    check('iPhone: 絵の形は変わらない', Math.abs(c.flash.n - c.base.n) < c.base.n * 0.05);
    await done(p, '古い iOS の描画');
  };

  const spawn = async () => {
    const p = await open();
    const r = await p.evaluate(() => {
      const o = {}; const m = new EnemyManager();
      for (const s of CONFIG.stages) {
        stage.setStage(s.id);
        let none = 0, near = 0, bad = 0;
        for (let i = 0; i < 6000; i++) {
          const pl = { x: Math.random() * stage.w, y: Math.random() * stage.h, radius: 18 };
          stage.clampToPlayable(pl); stage.pushOutOfObstacles(pl);
          for (const [a, b, rad] of [[500, 600, CONFIG.enemies.boss.radius], [CONFIG.spawn.minDist, CONFIG.spawn.maxDist, CONFIG.enemies.captain.radius]]) {
            const q = m.placeNear(pl, stage, a, b, rad);
            if (!q) { none++; continue; }
            if (Math.hypot(q.x - pl.x, q.y - pl.y) < a - 0.01) near++;
            if (stage.overlapsObstacle(q)) bad++;
          }
        }
        // くじが全部外れても、必ず決まる
        const rnd = Math.random; Math.random = () => 0;
        for (const [x, y] of [[60, 60], [1860, 60], [60, 1020], [1860, 1020], [960, 540]]) {
          const pl = { x, y, radius: 18 }; stage.clampToPlayable(pl);
          if (!m.placeNear(pl, stage, 500, 600, CONFIG.enemies.boss.radius)) none++;
        }
        Math.random = rnd;
        o[s.id] = { none, near, bad };
      }
      return o;
    });
    for (const id in r) check(`出現（${id}）: 必ず出る・近すぎない・障害物に重ならない`, r[id].none + r[id].near + r[id].bad === 0, JSON.stringify(r[id]));
    await done(p, '出現');
  };

  const bgm = async () => {
    // OGG の再生も判定もできない端末のつもり（decodeAudioData が OGG を断る）
    const p = await open(`HTMLMediaElement.prototype.canPlayType = () => '';
      const dec = BaseAudioContext.prototype.decodeAudioData;
      BaseAudioContext.prototype.decodeAudioData = function (b) { const h = new Uint8Array(b, 0, 4); return h[0] === 0x4f && h[1] === 0x67 ? Promise.reject(new Error('no ogg')) : dec.call(this, b); };`);
    const got = [];
    p.on('request', (q) => { if (/bgm\//.test(q.url())) got.push(q.url().split('/').pop()); });
    const r = await p.evaluate(async () => {
      Bgm.ready(); const o = {};
      for (const n of ['title', 'main', 'boss', 'result']) {
        delete Bgm.cache[n]; delete Bgm.loading[n];
        const t = await Bgm.load(n);
        if (!t) { o[n] = null; continue; }
        // つなぎ目: ループの始まりと終わりの後ろの波形が同じなら、戻っても音が途切れない
        const d = t.buffer.getChannelData(0); const sr = t.buffer.sampleRate;
        const a = Math.round(t.loopStart * sr), b = Math.round(t.loopEnd * sr); let sa = 0, sb = 0, ab = 0;
        for (let i = 0; i < 8000; i++) { sa += d[a + i] ** 2; sb += d[b + i] ** 2; ab += d[a + i] * d[b + i]; }
        o[n] = { corr: +(ab / Math.sqrt(sa * sb)).toFixed(3), fits: t.loopEnd < t.buffer.duration };
      }
      return o;
    });
    for (const n in r) check(`BGM（${n}）: MP3 で読めて、ループのつなぎ目がそろう`, !!r[n] && r[n].fits && r[n].corr > 0.9, JSON.stringify(r[n]));
    check('BGM: 鳴らせない OGG は読みに行かない', got.length > 0 && got.every((f) => f.endsWith('.mp3')), got.join(','));
    await done(p, 'BGM');
  };

  const sound = async () => {
    const p = await open();
    const r = await p.evaluate(async () => {
      const wait = (ms) => new Promise((f) => setTimeout(f, ms));
      const o = {};
      const real = Sound.ac; const keep = Sound.out;
      const fake = (state) => ({ state, currentTime: 1, n: 0, s: 0, resume() { this.n++; this.state = 'running'; return Promise.resolve(); }, suspend() { this.s++; this.state = 'suspended'; return Promise.resolve(); } });
      Sound.out = {}; Sound.enabled = false;   // 偽物の間は、タイトルの効果音を鳴らさない
      const tick = setInterval(() => { if (Sound.ac && Sound.ac.n !== undefined && !Sound.ac.stuck) Sound.ac.currentTime += 0.1; }, 50);
      const by = { focus: () => window.dispatchEvent(new Event('focus')), pointerup: () => window.dispatchEvent(new Event('pointerup')),
        visible: () => document.dispatchEvent(new Event('visibilitychange')), tap: () => Sound.ensure() };
      const upd = Bgm.update; Bgm.update = () => {};
      for (const k in by) { const a = Sound.ac = fake('interrupted'); by[k](); o[k] = a.n; }
      await wait(700);
      // 普通に動いている時は、何もしない
      let a = Sound.ac = fake('running'); Sound.wake(); await wait(700); o.normal = a.n + a.s;
      // running なのに時計が止まっている
      a = Sound.ac = fake('running'); a.stuck = true; Sound.wake(); await wait(700); o.frozen = [a.s, a.n];
      // 隠れている間は起こさない
      a = Sound.ac = fake('interrupted'); Object.defineProperty(document, 'hidden', { value: true, configurable: true }); Sound.wake(); o.hidden = a.n; delete document.hidden;
      // 起こせなくても、エラーを散らさない
      a = Sound.ac = fake('interrupted'); a.resume = () => Promise.reject(new Error('no')); Sound.wake(); await wait(20);
      clearInterval(tick); Bgm.update = upd; Sound.ac = real; Sound.out = keep; Sound.enabled = true;
      // 本物の AudioContext: 止まったら、自分で戻る
      Sound.ensure(); await wait(200); await Sound.ac.suspend(); await wait(400); o.real = Sound.ac.state;
      return o;
    });
    check('音: 割り込み（interrupted）の後、復帰・タップのどれでも起こす', r.focus > 0 && r.pointerup > 0 && r.visible > 0 && r.tap > 0, JSON.stringify(r));
    check('音: 動いている時と隠れている時は触らない・固まった時だけ動かし直す', r.normal === 0 && r.hidden === 0 && r.frozen[0] === 1 && r.frozen[1] === 1, JSON.stringify(r));
    check('音: 本物の音声でも、止まったら戻る', r.real === 'running', r.real);
    await done(p, '音の復帰');
    const q = await open(adStub({ online: true }));
    await q.waitForFunction(() => Ads.loaded && __ad.ready, null, { timeout: 8000 });
    const n = await q.evaluate(async () => { let c = 0; const w = Sound.wake; Sound.wake = () => { c++; }; await Ads.showReward(); Sound.wake = w; return c; });
    check('音: 広告を見た後に起こす', n >= 1, String(n));
    await done(q, '音（広告の後）');
  };

  await Promise.all([ads(), draw(), spawn(), bgm(), sound()]);
  await browser.close();
  server.close();
  console.log(failures ? `\n${failures} FAILED` : '\nALL PASS');
  process.exit(failures ? 1 : 0);
});
