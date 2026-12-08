// 広告（AdMob・リワードだけ）。アプリ版（iOS）でだけ動く。Web版では何もしない（ボタンも出さない）。
// 方針: プレイ中の割り込み広告・バナーは出さない。出すのは、ランの終わりに自分で選ぶリワード広告だけ。
const Ads = {
  ready: false,        // 初期化できたか
  loaded: false,       // 次のリワード広告を読み込めているか
  busy: false,         // 今、広告を読み込み・表示している（二重に出さない）
  trackingAsked: false,

  // アプリ版の AdMob プラグイン。Web版や未対応の環境では null
  plugin() {
    const cap = window.Capacitor;
    if (!cap || !cap.isNativePlatform || !cap.isNativePlatform()) return null;
    return (cap.Plugins && cap.Plugins.AdMob) || null;
  },

  // 広告を出せるか（アプリ版で、広告除去を買っていない）。出せないなら、おやつ2倍のボタンも出さない
  available(save) {
    return this.plugin() !== null && !(save && save.adsRemoved);
  },

  // 起動時に一度だけ、初期化して、最初の広告を読んでおく。失敗しても、ゲームは止めない
  async init() {
    const p = this.plugin();
    if (!p) return;
    try {
      await p.initialize({ initializeForTesting: CONFIG.ads.testMode });
      this.ready = true;
      await this.prepare();
    } catch (e) {
      this.ready = false;
    }
  },

  // 次のリワード広告を読み込む（表示の後にも呼ぶ）
  async prepare() {
    const p = this.plugin();
    if (!p || !this.ready || this.busy) return;
    try {
      await p.prepareRewardVideoAd({ adId: this.unitId(), isTesting: CONFIG.ads.testMode });
      this.loaded = true;
    } catch (e) {
      this.loaded = false;
    }
  },

  unitId() {
    return CONFIG.ads.testMode ? CONFIG.ads.testRewardId : CONFIG.ads.rewardId;
  },

  // リワード広告を見る。最後まで見て報酬をもらえたら true。途中で閉じた・読めなかった・失敗は false
  async showReward() {
    const p = this.plugin();
    if (!p || this.busy) return false;
    this.busy = true;
    try {
      // 追跡の許可は、広告を出す時に一度だけ聞く（iOS の決まり）。決まっていれば、すぐ返る
      if (!this.trackingAsked) {
        this.trackingAsked = true;
        try { await p.requestTrackingAuthorization(); } catch (e) { /* 断られても広告は出せる */ }
      }
      if (!this.loaded) await this.prepare();
      if (!this.loaded) return false;
      const reward = await p.showRewardVideoAd();
      this.loaded = false;
      return !!reward;
    } catch (e) {
      this.loaded = false;
      return false;
    } finally {
      this.busy = false;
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
