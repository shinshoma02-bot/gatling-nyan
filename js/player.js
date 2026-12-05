// プレイヤー（ガトリングを担いだマンチカン）
class Player {
  constructor(x, y) {
    this.x = x;
    this.y = y;
    this.radius = CONFIG.player.radius;
    this.hp = CONFIG.player.hp;
    this.maxHp = CONFIG.player.hp;
    this.facing = -Math.PI / 2; // 向き（ラジアン）。初期は上
    this.walk = 0;              // 歩きのアニメ用の位相
    this.moving = false;
  }

  // 移動速度の倍率（M2で回転による減速を足す）
  speedFactor() {
    return 1;
  }

  // 実効の移動速度（px/s）
  speed() {
    return CONFIG.player.standardSpeed * CONFIG.player.legMultiplier * this.speedFactor();
  }

  // move: { x, y } 入力方向（-1〜1、斜めは長さ1以下）
  update(dt, move, stage) {
    this.moving = move.x !== 0 || move.y !== 0;
    if (this.moving) {
      const v = this.speed();
      this.facing = Math.atan2(move.y, move.x);
      this.walk += dt * v * 0.12;

      // 軸ごとに動かして壁・家具に当たったら押し出す（すり抜け防止）
      this.x += move.x * v * dt;
      stage.clampToPlayable(this);
      stage.pushOutOfObstacles(this);
      this.y += move.y * v * dt;
      stage.clampToPlayable(this);
      stage.pushOutOfObstacles(this);
    }
  }

  draw(ctx) {
    const step = Math.sin(this.walk);
    ctx.save();
    ctx.translate(this.x, this.y);

    // 影
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(3, 5, 26, 20, 0, 0, Math.PI * 2);
    ctx.fill();

    // 体の向きに回転させて描く（上から見た絵）
    ctx.rotate(this.facing);

    // 短い足（4本）。歩くたびに交互に動く
    ctx.fillStyle = '#c97f2e';
    const legs = [
      [-10, -14, step],
      [-10, 14, -step],
      [10, -14, -step],
      [10, 14, step],
    ];
    for (const [lx, ly, s] of legs) {
      ctx.beginPath();
      ctx.ellipse(lx + s * 2, ly, 6, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // 胴体（ずんぐり）
    ctx.fillStyle = '#e8a040';
    ctx.beginPath();
    ctx.ellipse(0, 0, 18, 15, 0, 0, Math.PI * 2);
    ctx.fill();
    // しましま模様
    ctx.strokeStyle = 'rgba(120,60,10,0.6)';
    ctx.lineWidth = 2;
    for (const sx of [-8, 0, 8]) {
      ctx.beginPath();
      ctx.moveTo(sx, -13);
      ctx.lineTo(sx - 2, -5);
      ctx.moveTo(sx, 13);
      ctx.lineTo(sx - 2, 5);
      ctx.stroke();
    }

    // 頭（前方＝+x 方向）
    ctx.fillStyle = '#f0ad52';
    ctx.beginPath();
    ctx.arc(17, 0, 10, 0, Math.PI * 2);
    ctx.fill();
    // 耳
    ctx.beginPath();
    ctx.moveTo(15, -8); ctx.lineTo(18, -16); ctx.lineTo(22, -7);
    ctx.moveTo(15, 8); ctx.lineTo(18, 16); ctx.lineTo(22, 7);
    ctx.fill();
    // 目
    ctx.fillStyle = '#222';
    ctx.beginPath();
    ctx.arc(20, -4, 1.8, 0, Math.PI * 2);
    ctx.arc(20, 4, 1.8, 0, Math.PI * 2);
    ctx.fill();

    // ガトリング（前足の代わり。前方へ伸びる）
    ctx.fillStyle = '#555a66';
    ctx.fillRect(12, -4, 30, 8);
    ctx.fillStyle = '#2d3039';
    ctx.fillRect(38, -6, 8, 12);
    // 銃身の回転リング（M2で回転の見た目に使う）
    ctx.strokeStyle = '#9aa3b2';
    ctx.lineWidth = 1.5;
    for (const bx of [20, 28]) {
      ctx.beginPath();
      ctx.moveTo(bx, -5);
      ctx.lineTo(bx, 5);
      ctx.stroke();
    }

    ctx.restore();
  }
}
