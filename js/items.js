// おやつ（敵を倒すと落ちる。拾うと経験値）
class Snack {
  // tier: おやつの段階（CONFIG.snackTier）。heal があれば、拾うと体力が回復する（ちゅーる）
  constructor(x, y, xp, opt = {}) {
    this.x = x;
    this.y = y;
    this.xp = xp;
    this.tier = opt.tier || 'fish';
    this.heal = opt.heal || 0;
    this.dead = false;
    this.bob = Math.random() * 10;
  }

  // magnet: 引き寄せ始める距離。近づいたら取る（取ったら経験値を返す）
  update(dt, player, magnet) {
    const S = CONFIG.snack;
    this.bob += dt * 6;
    const d = Math.hypot(player.x - this.x, player.y - this.y);
    if (d <= S.collectRadius) {
      this.dead = true;
      return this.xp;
    }
    if (d < magnet) {
      const k = Math.min(1, S.pullSpeed * dt / d);
      this.x += (player.x - this.x) * k;
      this.y += (player.y - this.y) * k;
    }
    return 0;
  }

  draw(ctx) {
    const T = CONFIG.snackTier[this.tier];
    const y = this.y + Math.sin(this.bob) * 2;
    // 影（大きい段階ほど大きい）
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(this.x, this.y + T.size * 0.13, T.size * 0.18, T.size * 0.08, 0, 0, Math.PI * 2);
    ctx.fill();
    // 段階の光（ぼんやり光る丸。小魚は光らない）
    if (T.glow > 0) {
      const r = T.size * 0.9;
      const g = ctx.createRadialGradient(this.x, y, 0, this.x, y, r);
      g.addColorStop(0, colorAlpha(T.color, T.glow));
      g.addColorStop(1, colorAlpha(T.color, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(this.x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    // 絵（小魚・大きめのおやつ・豪華なおやつ・ボスの落とし物）。絵が読めない時は、四角で代わりに描く
    if (!drawArt(ctx, ART.snack, this.x, y, T.size, ART_ANCHORS.snack)) {
      ctx.fillStyle = '#ffb3d1';
      ctx.fillRect(this.x - T.size * 0.16, y - T.size * 0.13, T.size * 0.32, T.size * 0.26);
    }
  }
}

// 色（#rrggbb）に透明度を付ける
function colorAlpha(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

// ちゅーる: 細長いチューブ（コード描画・仮の絵）。拾うと体力が回復する
class Churu extends Snack {
  constructor(x, y) {
    super(x, y, 0, { tier: 'fish', heal: CONFIG.churu.heal });
  }

  draw(ctx) {
    const L = CONFIG.churu.size;
    const y = this.y + Math.sin(this.bob) * 2;
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(this.x, this.y + 6, L * 0.4, 3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.translate(this.x, y);
    ctx.rotate(-0.5);
    // チューブ本体（ピンク）と口金（白）、光のすじ
    ctx.fillStyle = '#ff7fb0';
    ctx.strokeStyle = '#7a2a4e';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-L / 2, -5, L, 10, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.fillRect(-L / 2 - 3, -6, 5, 12);
    ctx.fillRect(L / 2 - 2, -6, 5, 12);
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.fillRect(-L / 2 + 6, -3, L - 16, 2);
    ctx.restore();
  }
}
