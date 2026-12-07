// 「何が起きたか」を伝える演出（画像は使わず、図形と文字だけで描く）
// 数値は CONFIG.feedback のグレードで決める。小＝当たりの数字など、中＝レベルアップ・被ダメ、大＝新記録・クリア
// 数値は変えない。見た目と音だけ。音は Sound.play に任せる（音OFFなら鳴らない）
const Feedback = {
  popups: [],   // ダメージの数字 { x, y0, v, t }
  sparks: [],   // キラキラ { x, y, vx, vy, t, life, c }
  hurtT: 0,     // 被ダメの赤の残り時間
  flashT: 0,    // 明るさの残り時間
  flashDur: 0,  // 明るさの全体の時間
  flashPeak: 0, // 明るさの最大
  hpBlinkT: 0,  // HPバーの点滅の残り時間
  heatBlinkT: 0,// 熱ゲージの点滅の残り時間

  reset() {
    this.popups = [];
    this.sparks = [];
    this.hurtT = this.flashT = this.hpBlinkT = this.heatBlinkT = 0;
  },

  // 敵に当たった（小）: 数字を小さくポップさせる
  hit(x, y, amount) {
    const G = CONFIG.feedback.small;
    if (this.popups.length >= G.popupMax) this.popups.shift();
    this.popups.push({
      x: x + (Math.random() * 12 - 6),
      y0: y,
      v: Math.max(1, Math.round(amount)),
      t: 0,
    });
  },

  // 被ダメ（中の赤＋小のHP点滅）: 画面の端が赤く光り、HPバーが点滅する
  hurt() {
    this.hurtT = CONFIG.feedback.medium.hurtSec;
    this.hpBlinkT = CONFIG.feedback.small.hpBlinkSec;
  },

  // 明るさ（画面全体が一瞬明るくなる）
  flash(G) {
    this.flashDur = G.flashSec;
    this.flashT = G.flashSec;
    this.flashPeak = G.flashAlpha;
  },

  // キラキラを出す（x, y は描く座標と同じ。ワールドでも画面でも使える）
  burst(x, y, G) {
    const colors = ['#ffe27a', '#ffb3d1', '#fff1d6', '#9fe3ff'];
    for (let i = 0; i < G.sparkCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 40 + Math.random() * 50;
      this.sparks.push({
        x: x + Math.cos(a) * 14,
        y: y + Math.sin(a) * 10,
        vx: Math.cos(a) * sp * 0.6,
        vy: -Math.abs(Math.sin(a)) * sp - 50, // 上へ浮く
        t: 0,
        life: G.sparkLifeSec,
        c: colors[i % colors.length],
      });
    }
  },

  // レベルアップ（中）: 猫の周りにキラキラ、画面が一瞬明るくなる
  levelUp(x, y) {
    const G = CONFIG.feedback.medium;
    this.flash(G);
    this.burst(x, y, G);
  },

  // 新記録・クリア（大）: キラキラを多めに、明るさも少し強く
  celebrate(x, y) {
    const G = CONFIG.feedback.large;
    this.flash(G);
    this.burst(x, y, G);
  },

  // オーバーヒートの始まり（小）: 熱ゲージが点滅する（警告音は Sound 側）
  overheatStart() {
    this.heatBlinkT = CONFIG.feedback.small.heatBlinkSec;
  },

  update(dt) {
    for (const p of this.popups) p.t += dt;
    this.popups = this.popups.filter((p) => p.t < CONFIG.feedback.small.popupLifeSec);
    for (const s of this.sparks) {
      s.t += dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vy += 120 * dt; // 少しずつ落ち着く
    }
    this.sparks = this.sparks.filter((s) => s.t < s.life);
    this.hurtT = Math.max(0, this.hurtT - dt);
    this.flashT = Math.max(0, this.flashT - dt);
    this.hpBlinkT = Math.max(0, this.hpBlinkT - dt);
    this.heatBlinkT = Math.max(0, this.heatBlinkT - dt);
  },

  // 点滅の on/off（残り時間から決める。止まっている時も同じ見た目になる）
  hpBlinkOn() {
    return this.hpBlinkT > 0 && Math.floor(this.hpBlinkT * CONFIG.feedback.small.hpBlinkHz) % 2 === 0;
  },
  heatBlinkOn() {
    return this.heatBlinkT > 0 && Math.floor(this.heatBlinkT * CONFIG.feedback.small.heatBlinkHz) % 2 === 0;
  },

  // ワールド座標の演出（数字・キラキラ）
  drawWorld(ctx) {
    this.drawPopups(ctx);
    this.drawSparks(ctx);
  },

  drawPopups(ctx) {
    const G = CONFIG.feedback.small;
    ctx.save();
    ctx.font = `${FONT_BODY} ${G.popupSize}px ${FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    for (const p of this.popups) {
      const k = p.t / G.popupLifeSec;                       // 0〜1
      const rise = G.popupRisePx * (1 - (1 - k) * (1 - k)); // 最初は速く、後は緩やか
      const alpha = k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4;
      const pop = k < 0.15 ? 1 + (1 - k / 0.15) * 0.4 : 1;  // 出る瞬間だけ少し大きい
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(p.x, p.y0 - rise);
      ctx.scale(pop, pop);
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#0b0a1a';
      ctx.strokeText(String(p.v), 0, 0);
      ctx.fillStyle = '#fff8d6';
      ctx.fillText(String(p.v), 0, 0);
      ctx.restore();
    }
    ctx.restore();
  },

  drawSparks(ctx) {
    ctx.save();
    for (const s of this.sparks) {
      const k = s.t / s.life;
      ctx.globalAlpha = 1 - k;
      ctx.fillStyle = s.c;
      const r = 5 * (1 - k * 0.6);
      ctx.beginPath();
      ctx.moveTo(s.x, s.y - r);
      ctx.quadraticCurveTo(s.x, s.y, s.x + r, s.y);
      ctx.quadraticCurveTo(s.x, s.y, s.x, s.y + r);
      ctx.quadraticCurveTo(s.x, s.y, s.x - r, s.y);
      ctx.quadraticCurveTo(s.x, s.y, s.x, s.y - r);
      ctx.fill();
    }
    ctx.restore();
  },

  // 画面全体の演出（被ダメの端の赤・明るさ）
  drawScreen(ctx, w, h) {
    const M = CONFIG.feedback.medium;
    ctx.save();
    if (this.hurtT > 0) {
      const a = M.hurtAlpha * (this.hurtT / M.hurtSec);
      const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.75);
      g.addColorStop(0, 'rgba(255,40,40,0)');
      g.addColorStop(1, `rgba(255,40,40,${a})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
    if (this.flashT > 0) {
      ctx.fillStyle = `rgba(255,250,225,${this.flashPeak * (this.flashT / this.flashDur)})`;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.restore();
  },
};
