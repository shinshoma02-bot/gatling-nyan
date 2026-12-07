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
  warnT: 0,     // ボス登場の WARNING の帯の残り時間
  shakeT: 0,    // 画面の揺れの残り時間
  shakeDur: 0,  // 揺れの全体の時間
  shakeAmp: 0,  // 揺れの最大（px）
  slowT: 0,     // 大物撃破のスローの残り時間（実時間）

  reset() {
    this.popups = [];
    this.sparks = [];
    this.hurtT = this.flashT = this.hpBlinkT = this.heatBlinkT = 0;
    this.warnT = this.shakeT = this.slowT = 0;
    this.shakeDur = this.shakeAmp = 0;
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

  // 撃破の破裂（中）: 毛玉色の粒と、星が飛び散る（敵は Enemy 側で少し膨らんでから消える）
  pop(x, y, radius) {
    const G = CONFIG.feedback.medium;
    const furs = ['#c9bfcc', '#9a8f9e', '#d98a3d'];
    for (let i = 0; i < G.popSparkCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 60 + Math.random() * 70;
      const star = i % 3 === 0;   // 3つに1つは星、残りは毛玉の粒
      this.sparks.push({
        x: x + Math.cos(a) * radius * 0.5,
        y: y + Math.sin(a) * radius * 0.5,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 30,
        t: 0,
        life: G.popSparkLifeSec,
        c: star ? '#ffe27a' : furs[i % furs.length],
        shape: star ? 'star' : 'puff',
        r0: star ? 6 : 4,
      });
    }
  },

  // ボス登場（大）: WARNING の帯・画面の小さな揺れ（操作は止めない）。警告音は Sound 側
  warning() {
    const G = CONFIG.feedback.large;
    this.warnT = G.warnSec;
    this.shake(G.shakeSec, G.shakePx);
  },

  // 画面の小さな揺れ（sec 秒、最大 px）。ボス登場・第2フェーズの移行で使う
  shake(sec, px) {
    this.shakeDur = sec;
    this.shakeT = sec;
    this.shakeAmp = px;
  },

  // 大物撃破（大）: 一定の時間だけ、全体の時間がゆっくりになる
  slow() {
    this.slowT = CONFIG.feedback.large.slowSec;
  },

  // 今の時間の速さ（スロー中は小さい値。通常は 1）
  slowScale() {
    return this.slowT > 0 ? CONFIG.feedback.large.slowScale : 1;
  },

  // 揺れのずれ（ワールド座標に足す。揺れが止まると 0 に戻る）
  shakeOffset() {
    if (this.shakeT <= 0 || this.shakeDur <= 0) return { x: 0, y: 0 };
    const amp = this.shakeAmp * (this.shakeT / this.shakeDur);
    return { x: (Math.random() * 2 - 1) * amp, y: (Math.random() * 2 - 1) * amp };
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
    this.warnT = Math.max(0, this.warnT - dt);
    this.shakeT = Math.max(0, this.shakeT - dt);
    this.slowT = Math.max(0, this.slowT - dt);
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
      if (s.shape === 'puff') {            // 毛玉の粒（丸）
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r0 * (1 - k * 0.5), 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      if (s.shape === 'star') {            // 星（5つ角。回りながら小さくなる）
        const R = s.r0 * (1 - k * 0.5);
        ctx.beginPath();
        for (let i = 0; i < 10; i++) {
          const a = s.t * 8 + i * Math.PI / 5;
          const rr = i % 2 === 0 ? R : R * 0.45;
          const px = s.x + Math.cos(a) * rr;
          const py = s.y + Math.sin(a) * rr;
          if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
        continue;
      }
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
    this.drawWarning(ctx, w, h);
  },

  // ボス登場の WARNING の帯（画面の真ん中・左から入ってくる。下に重ねて、操作の邪魔はしない）
  drawWarning(ctx, w, h) {
    if (this.warnT <= 0) return;
    const G = CONFIG.feedback.large;
    const elapsed = G.warnSec - this.warnT;
    const slide = easeOut(Math.min(1, elapsed / G.warnSlideSec));
    const fade = Math.min(1, this.warnT / 0.3);   // 終わりの0.3秒でフェードアウト
    const bandH = 84;
    const y = h * 0.36;
    const x0 = -w * (1 - slide);
    ctx.save();
    ctx.globalAlpha = fade;
    // 帯の本体（黒に近い紫）
    ctx.fillStyle = 'rgba(12,6,24,0.86)';
    ctx.fillRect(x0, y, w, bandH);
    // 上下の縞（黄と黒の斜め縞）
    ctx.fillStyle = '#ffd23a';
    ctx.fillRect(x0, y - 6, w, 6);
    ctx.fillRect(x0, y + bandH, w, 6);
    ctx.save();
    ctx.beginPath();
    ctx.rect(x0, y, w, bandH);
    ctx.clip();
    ctx.fillStyle = '#12061a';
    for (let sx = -bandH; sx < w + bandH; sx += 28) {
      ctx.beginPath();
      ctx.moveTo(x0 + sx, y + bandH);
      ctx.lineTo(x0 + sx + 14, y + bandH);
      ctx.lineTo(x0 + sx + 14 + bandH, y);
      ctx.lineTo(x0 + sx + bandH, y);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    // 文字（WARNING ＋ ボスの名前）。見出しの太さで、縁取りつき
    const cx = x0 + w / 2; // 帯と一緒に動く
    const blink = Math.floor(elapsed * 6) % 2 === 0 ? '#ffd23a' : '#ff5a4a';
    ctx.font = `${FONT_HEAD} 40px ${FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#0b0a1a';
    ctx.strokeText('WARNING', cx, y + bandH * 0.46);
    ctx.fillStyle = blink;
    ctx.fillText('WARNING', cx, y + bandH * 0.46);
    ctx.font = `${FONT_BODY} 14px ${FONT_STACK}`;
    ctx.lineWidth = 3;
    ctx.strokeText(`${CONFIG.enemies.boss.name} 接近！`, cx, y + bandH * 0.86);
    ctx.fillStyle = '#fff8d6';
    ctx.fillText(`${CONFIG.enemies.boss.name} 接近！`, cx, y + bandH * 0.86);
    ctx.restore();
  },
};
