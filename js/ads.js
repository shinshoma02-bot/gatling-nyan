// 広告（リワードだけ）。アプリ版（iOS）でだけ動く。Web版では何もしない（ボタンも出さない）。
// 方針: プレイ中の割り込み広告・バナーは出さない。出すのは、ランの終わりに自分で選ぶリワード広告だけ。
// 会社は LevelPlay（Unity Ads をメディエーション）。AdMob は config（admob.enabled）で無効化して残してある。
const Ads = {
  ready: false,        // 初期化できたか
  loaded: false,       // 次のリワード広告を読み込めているか（読み込みを頼んだ後の状態）
  busy: false,         // 今、広告を読み込み・表示している（二重に出さない）
  starting: null,      // 起動時の処理（ATT の確認 → 初期化 → 最初の広告の読み込み）。一度だけ走らせる
  queued: false,       // 起動時の処理を予約したか
  // 診断（診断表示にだけ使う）: ATT の結果・初期化の成否・直近のエラー（コードとメッセージ）・通知・直前のリワードの結果。広告の動きには使わない
  diag: { att: '-', init: '-', sdk: '', err: [], ev: [], last: '-' },

  // 使う会社（config で1つだけ）: 'levelplay' か 'admob'。どちらも無効なら null。両方 true なら LevelPlay
  kind() {
    if (CONFIG.ads.levelplay.enabled) return 'levelplay';
    if (CONFIG.ads.admob.enabled) return 'admob';
    return null;
  },

  // アプリ版の広告プラグイン（使う会社の分だけ）。Web版・未対応の環境・どちらも無効なら null
  plugin() {
    const cap = window.Capacitor;
    if (!cap || !cap.isNativePlatform || !cap.isNativePlatform()) return null;
    const kind = this.kind();
    if (!kind) return null;
    const name = kind === 'levelplay' ? 'LevelPlay' : 'AdMob';
    return (cap.Plugins && cap.Plugins[name]) || null;
  },

  // 広告を出せるか（アプリ版で、広告除去を買っていない）。出せないなら、おやつ2倍のボタンも出さない
  available(save) {
    return this.plugin() !== null && !(save && save.adsRemoved);
  },

  // タイトルが出て、アプリが前面に来てから、起動時の処理を予約する（ATT のダイアログは、前面にいる時でないと出ないため）
  startWhenReady() {
    if (this.queued) return;
    this.queued = true;
    const go = () => setTimeout(() => this.start(), CONFIG.ads.trackingDelayMs);
    if (document.visibilityState === 'visible') {
      requestAnimationFrame(go);   // 最初の画面を描いた後
    } else {
      const wait = () => {
        if (document.visibilityState !== 'visible') return;
        document.removeEventListener('visibilitychange', wait);
        requestAnimationFrame(go);
      };
      document.addEventListener('visibilitychange', wait);
    }
  },

  // 起動時に一度だけ走る: ① 追跡の許可（ATT）を聞く → ② 許可・拒否の結果が出てから、広告を初期化 → ③ 最初の広告を読んでおく
  // ATT の結果が出る前には、初期化も広告の読み込みもしない（プロンプトは1本だけ。ATT は LevelPlay のプラグインで聞く）。失敗しても、ゲームは止めない
  start() {
    if (!this.starting) this.starting = this.runStart();
    return this.starting;
  },
  async runStart() {
    const p = this.plugin();
    if (!p) return;
    this.diag.init = '実行中';
    if (this.kind() === 'levelplay') this.listen(p);
    try {
      const r = await p.requestTrackingAuthorization();
      this.diag.att = (r && r.status) || '不明';
    } catch (e) { this.diag.att = '失敗'; this.note('ATT', e); /* 断られても広告は出せる（非対応の端末も同じ） */ }
    if (this.kind() === 'levelplay') {
      // 同意の設定は、初期化の前に渡す（LevelPlay の推奨）。失敗しても、初期化は続ける
      try { await p.setConsent(CONFIG.ads.consent); } catch (e) { this.note('同意', e); /* 同意の設定だけ失敗しても、広告は止めない */ }
    }
    try {
      if (this.kind() === 'levelplay') {
        const r = await p.initialize({ appKey: this.levelplayIds().appKey });
        this.diag.sdk = (r && r.sdkVersion) || '';
      } else {
        await p.initialize({ initializeForTesting: CONFIG.ads.admob.testMode });
      }
      this.ready = true;
      this.diag.init = 'OK';
      await this.prepare();
    } catch (e) {
      this.ready = false;
      this.diag.init = 'NG';
      this.note('初期化', e);
    }
  },

  // 診断: エラーを残す（コードとメッセージを、直近4件まで）。広告の流れは変えない
  note(where, e) {
    const code = e && e.code !== undefined ? e.code : '';
    const msg = e && typeof e === 'object' ? (e.message || e.error || '') : String(e || '');
    const text = `${where} ${code} ${msg}`.replace(/\s+/g, ' ').trim().slice(0, 90);
    this.diag.err = [text, ...this.diag.err].slice(0, 4);
  },

  // 診断: LevelPlay からの通知（読み込み・表示・閉じた・報酬）を残す。失敗の通知は、エラーとして残す
  listen(p) {
    for (const name of ['loaded', 'loadFailed', 'displayed', 'displayFailed', 'closed', 'rewarded']) {
      try {
        Promise.resolve(p.addListener(name, (d) => {
          if (name === 'loadFailed' || name === 'displayFailed') this.note(name, d && d.error);
          else this.diag.ev = [name, ...this.diag.ev].slice(0, 4);
        })).catch((e) => this.note('通知の登録', e));
      } catch (e) { this.note('通知の登録', e); }
    }
  },

  // 診断表示の文字（アプリ版だけ。CONFIG.ads.diag.show が false なら空）
  diagLines() {
    const cap = window.Capacitor;
    if (!cap || !cap.isNativePlatform || !cap.isNativePlatform()) return [];
    if (!CONFIG.ads.diag || !CONFIG.ads.diag.show) return [];
    const d = this.diag;
    const kind = this.kind();
    const lines = [
      `広告 診断: ${kind === 'levelplay' ? 'LevelPlay' : (kind || '切')} / プラグイン${this.plugin() ? 'あり' : 'なし'} / ATT ${d.att} / 初期化 ${d.init}${d.sdk ? ' (SDK ' + d.sdk + ')' : ''}`,
      `読込: ${this.loaded ? '済' : '未'} / 直前のリワード: ${d.last}`,
    ];
    for (const s of d.err) lines.push('エラー ' + s);
    if (d.ev.length) lines.push('通知 ' + d.ev.join(' > '));
    return lines;
  },

  // 診断表示を描く（画面の左下・小さく）。描けなくても、ゲームは止めない
  drawDiag(ctx, w, h) {
    try {
      const lines = this.diagLines();
      if (!lines.length) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.save();
      ctx.font = '11px sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      const maxW = Math.min(w - 16, 800) - 12;
      const rows = lines.map((s) => {
        let t = s;
        while (t.length > 1 && ctx.measureText(t).width > maxW) t = t.slice(0, -1);
        return t;
      });
      const lh = 15;
      const top = h - rows.length * lh - 10;
      const boxW = Math.min(maxW + 12, Math.max(...rows.map((t) => ctx.measureText(t).width)) + 12);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
      ctx.fillRect(6, top, boxW, rows.length * lh + 6);
      ctx.fillStyle = '#ffe9a8';
      rows.forEach((t, i) => ctx.fillText(t, 12, top + 14 + i * lh));
      ctx.restore();
    } catch (e) { /* 表示だけの失敗は、ゲームを止めない */ }
  },

  // 次のリワード広告を読み込む（表示の後にも呼ぶ）
  async prepare() {
    const p = this.plugin();
    if (!p || !this.ready || this.busy) return;
    try {
      if (this.kind() === 'levelplay') {
        await p.loadRewarded({ adUnitId: this.unitId() });   // 読み込みを頼むだけ（完了は表示の時に isReady で確かめる）
      } else {
        await p.prepareRewardVideoAd({ adId: this.unitId(), isTesting: CONFIG.ads.admob.testMode });
      }
      this.loaded = true;
    } catch (e) {
      this.loaded = false;
      this.note('読込', e);
    }
  },

  // 広告ユニットの ID（テスト中は、テスト用の ID。本番の広告を踏まない）
  unitId() {
    if (this.kind() === 'levelplay') return this.levelplayIds().rewardId;
    return CONFIG.ads.admob.testMode ? CONFIG.ads.admob.testRewardId : CONFIG.ads.admob.rewardId;
  },

  // LevelPlay の App Key と リワードの ID（テスト中は、Unity 公式のテスト用の ID）
  levelplayIds() {
    const L = CONFIG.ads.levelplay;
    return L.testMode
      ? { appKey: L.testAppKey, rewardId: L.testRewardId }
      : { appKey: L.appKey, rewardId: L.rewardId };
  },

  // リワード広告を見る。最後まで見て報酬をもらえたら true。途中で閉じた・読めなかった・失敗は false
  async showReward() {
    const p = this.plugin();
    if (!p) { this.diag.last = 'プラグインなし'; return false; }
    if (this.busy) { this.diag.last = '読込・表示の途中'; return false; }
    this.busy = true;
    let why = '';   // 診断: 結果の理由（画面の表示だけに使う）
    try {
      // 起動時の処理（ATT の確認と初期化）が終わるまで待つ。ATT の前には広告を出さない
      if (!this.starting) this.start();
      await this.starting;
      if (!this.loaded) await this.prepare();
      if (!this.loaded) { why = '未読込（初期化か読込が失敗）'; return false; }
      let rewarded = false;
      if (this.kind() === 'levelplay') {
        // 表示できる状態かを確かめてから出す（まだ読み込み中なら出せず false。ボタンは残るので、もう一度押せる）
        const { ready } = await p.isReady({ format: 'rewarded', adUnitId: this.unitId() });
        if (ready) {
          // 閉じるまで待つ。報酬は「視聴が完了した」時だけ rewarded が true（途中で閉じたら false）
          const r = await p.showRewarded({ adUnitId: this.unitId() });
          rewarded = !!(r && r.rewarded);
          if (r && r.error) this.note('表示', r.error);
          why = rewarded ? '報酬あり' : (r && r.error ? '表示エラー' : '途中で閉じた');
        } else {
          why = '準備できず（isReady=false）';
        }
      } else {
        rewarded = !!(await p.showRewardVideoAd());
        why = rewarded ? '報酬あり' : '報酬なし';
      }
      this.loaded = false;
      return rewarded;
    } catch (e) {
      this.loaded = false;
      this.note('表示', e);
      why = '例外';
      return false;
    } finally {
      this.busy = false;
      this.diag.last = why || '-';
      this.prepare();   // 次の広告を先に読んでおく
    }
  },
};

// おやつポイントの広告の受け口（課金）。課金の仕組みは、まだつないでいない（商品を作ってから、ここに入れる）
const Purchases = {
  productId: CONFIG.iap.removeAdsProductId,
  // 広告を消す（買い切り）を買う。買えたら true（保存して、広告を出さない）。今は未接続なので false
  async buyRemoveAds() {
    return false;
  },
  // 買ったものを復元する（機種変更など）。今は未接続なので false
  async restoreRemoveAds() {
    return false;
  },
};

// ---- リワード広告の拡張: 結果の報酬の選択（A・B・C）・ルーレット・復活・1日1回のボーナス ----
// 方針: 割り込み広告・バナーは無し。広告は、自分で押した時だけ。報酬は、1回の視聴で1つだけ、必ず1回だけ付く。

// 重み付きの抽選（rnd は 0 以上 1 未満の乱数。テストでは固定値を入れる）
function pickWeighted(items, rnd = Math.random) {
  const total = items.reduce((a, it) => a + it.weight, 0);
  let r = rnd() * total;
  for (const it of items) {
    r -= it.weight;
    if (r < 0) return it;
  }
  return items[items.length - 1];
}

// 今日の日付（端末の地域の日付。'YYYY-MM-DD'）。日付が変わると、1日1回のボーナスがまた使える
function dayKey(d = new Date()) {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

// 次に買える永続強化（一番安いもの。同じ値段なら一覧の上）。全部が上限なら null
function nextPermGoal(save = game.save) {
  let best = null;
  for (const id of PERM_IDS) {
    const lv = save.perm[id] || 0;
    if (lv >= CONFIG.perm.maxLevel) continue;
    const price = permPrice(id, lv);
    if (!best || price < best.price) best = { id, name: CONFIG.perm[id].name, lv: lv + 1, price };
  }
  if (!best) return null;
  return { ...best, need: Math.max(0, best.price - save.points) };
}

// 「あと少し」の文: 次の永続強化までの不足。広告のおやつ2倍（今のランの分）で届くなら、その旨を書く
function goalLine(save = game.save, earned = game.earned) {
  const g = nextPermGoal(save);
  if (!g) return null;
  if (g.need <= 0) return `いま買えます: ${g.name} Lv${g.lv}`;
  if (earned > 0 && g.need <= earned) return `あと${g.need}ptで ${g.name} Lv${g.lv}（広告のおやつ2倍で届く）`;
  return `あと${g.need}ptで ${g.name} Lv${g.lv}`;
}

// 報酬を1つ付ける（付けたら true）。double は、今のランのおやつを2倍にする（doubleEarned と同じ）
function applyRewardKind(kind) {
  if (kind === 'double') {
    game.save.points += game.earned;
    game.earned *= 2;
  } else if (kind === 'churu') {
    game.save.carry.churu += 1;
  } else if (kind === 'xp') {
    game.save.carry.xp += CONFIG.ads.carryXp;
  } else if (kind === 'pt') {
    game.save.points += CONFIG.ads.roulette.items.find((it) => it.id === 'pt').pt;
  } else {
    return false;
  }
  writeSave();
  return true;
}

// リザルトの広告ボタン: 押せるのは、おやつがあって、まだ報酬を選んでいない時。1ランの結果に1回
function resultAdOffer() {
  return (game.screen === 'over' || game.screen === 'clear') && game.earned > 0 && !game.doubled && !game.adWatched && Ads.available(game.save);
}

// リザルトの広告を見る。最後まで見たら、報酬の選択（A・B・C）を出す
async function watchResultAd() {
  if (!resultAdOffer() || game.doubling) return;
  game.doubling = true;
  const run = game.runId;
  const ok = await Ads.showReward();
  game.doubling = false;
  if (!ok || run !== game.runId || game.adWatched || game.doubled) return;
  game.adWatched = true;
  game.adPanel = { runId: run, stage: 'pick' };
}

// 選択: A（おやつ2倍）・B（次のランのちゅーる）・C（ルーレットを回す）。選んだものは1つだけ付く
function pickResultReward(kind) {
  const P = game.adPanel;
  if (!P || P.runId !== game.runId || game.roulette) return;
  if (kind === 'roulette') {
    game.roulette = { runId: game.runId, item: pickWeighted(CONFIG.ads.roulette.items), spinAt: 0 };
    game.adPanel = { ...P, stage: 'roulette' };
    return;
  }
  const done = kind === 'double' ? applyRewardKind('double') : applyRewardKind('churu');
  if (!done) return;
  game.doubled = true;
  game.adPanel = null;
}

// ルーレットを回す（一度だけ。結果は、回す前に決めてある）
function rouletteSpin() {
  const R = game.roulette;
  if (!R || R.runId !== game.runId || R.spinAt) return;
  R.spinAt = performance.now();
}

// 回り終わったか（spinAt から spinSec 秒後）
function rouletteDone(now = performance.now()) {
  const R = game.roulette;
  return !!(R && R.spinAt && now - R.spinAt >= CONFIG.ads.roulette.spinSec * 1000);
}

// ルーレットの結果を受け取る（回り終わってから、1回だけ）
function rouletteReceive() {
  const R = game.roulette;
  if (!R || R.runId !== game.runId || !rouletteDone()) return;
  applyRewardKind(R.item.id);
  game.doubled = true;
  game.roulette = null;
  game.adPanel = null;
}

// 次のランの開始: ちゅーる1本（持っていれば、1本使う）と、最初の経験値を取り出す
function takeCarryAtStart() {
  const c = game.save.carry;
  game.churuCarried = c.churu > 0 ? 1 : 0;
  if (c.churu > 0) c.churu -= 1;
  const xp = c.xp || 0;
  c.xp = 0;
  writeSave();
  return xp;
}

// やられの後: 復活の広告を出せるなら、復活の画面へ。出せない・使い切ったら、そのまま結果へ
function afterDown() {
  input.stickL = null;
  input.stickR = null;
  input.fireBtn = null;
  if (!game.revivedThisRun && Ads.available(game.save)) {
    game.screen = 'revive';
    game.buttons = [];
    return;
  }
  endRun('over');
}

// 復活の広告を見る。最後まで見たら、体力を半分にして、少しの間は無敵で続ける（1ランに1回）
async function watchRevive() {
  if (game.screen !== 'revive' || game.reviving || game.revivedThisRun) return;
  game.reviving = true;
  const run = game.runId;
  const ok = await Ads.showReward();
  game.reviving = false;
  if (!ok || run !== game.runId || game.screen !== 'revive' || game.revivedThisRun) return;
  const p = game.player;
  p.hp = Math.max(1, Math.round(p.maxHp * CONFIG.ads.revive.hpFrac));
  p.invulT = CONFIG.ads.revive.invulSec;
  p.downT = null;
  game.dying = null;
  game.lastHp = p.hp;
  game.revivedThisRun = true;
  game.screen = 'play';
  game.buttons = [];
}

// 1日1回のボーナス（タイトル）。今日まだなら、広告を見て、おやつを付ける
function dailyClaimable(now = new Date()) {
  return Ads.available(game.save) && game.save.dailyDate !== dayKey(now);
}
async function watchDaily() {
  if (!dailyClaimable() || game.dailyBusy) return;
  game.dailyBusy = true;
  const run = dayKey();
  const ok = await Ads.showReward();
  game.dailyBusy = false;
  if (!ok || game.save.dailyDate === run) return;   // 途中で閉じた・もう受け取った後は付けない
  game.save.dailyDate = run;
  game.save.points += CONFIG.ads.dailyPt;
  writeSave();
}
