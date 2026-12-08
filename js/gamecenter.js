// Game Center（ランキング）の橋渡し。アプリ版（Capacitor）でだけ動く。
// Web版（GitHub Pages）では GameCenter.plugin() が null になり、送信もボタンも何もしない。
// 中身は ios/App/App/GameCenterPlugin.swift（GameKit を呼ぶ薄いブリッジ）。
const GameCenter = {
  signedIn: false,   // 起動時に静かに試したサインインの結果

  // アプリ版の GameCenter プラグインを返す。Web版やプラグインが無ければ null
  plugin() {
    const cap = window.Capacitor;
    if (!cap || !cap.isNativePlatform || !cap.isNativePlatform()) return null;
    return (cap.Plugins && cap.Plugins.GameCenter) || null;
  },

  // 起動時に一度だけ、静かにサインインを試す。サインイン画面は出さない。失敗しても何もしない（ゲームは止めない）
  async init() {
    const p = this.plugin();
    if (!p) return;
    try {
      const r = await p.signIn();
      this.signedIn = !!(r && r.signedIn);
    } catch (e) {
      this.signedIn = false;
    }
  },

  // ランキングのボタンを出してよいか（アプリ版で、サインイン済みの時だけ）
  canShowBoards() {
    return this.plugin() !== null && this.signedIn;
  },

  // エンドレスが終わった時に、スコアと生存時間を両方送る。送れなくても何もしない
  submitEndless(score, seconds) {
    if (!this.canShowBoards()) return;
    const p = this.plugin();
    const C = CONFIG.gamecenter;
    p.submitScore({ board: C.scoreBoard, value: Math.floor(score) }).catch(() => {});
    p.submitScore({ board: C.timeBoard, value: Math.floor(seconds) }).catch(() => {});
  },

  // Game Center のリーダーボード画面を開く（標準の画面）
  openBoards() {
    if (!this.canShowBoards()) return;
    this.plugin().showLeaderboards().catch(() => {});
  },
};
