// おやつ（敵を倒すと落ちる。拾うと経験値）
class Snack {
  constructor(x, y, xp) {
    this.x = x;
    this.y = y;
    this.xp = xp;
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
    const y = this.y + Math.sin(this.bob) * 2;
    // おやつ（ちゅーるの袋風の小さな四角）
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(this.x, this.y + 5, 7, 3, 0, 0, Math.PI * 2);
    ctx.fill();
    // 絵（光る小魚）。絵が読めない時は、小さな四角で代わりに描く
    if (!drawArt(ctx, ART.snack, this.x, y, 38, ART_ANCHORS.snack)) {
      ctx.fillStyle = '#ffb3d1';
      ctx.fillRect(this.x - 6, y - 5, 12, 10);
    }
  }
}
