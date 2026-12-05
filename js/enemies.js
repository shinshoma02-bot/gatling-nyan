// 敵: ネズミ（M2は1種類）と、出現・移動・体当たりの管理
class Rat {
  constructor(x, y) {
    const c = CONFIG.rat;
    this.x = x;
    this.y = y;
    this.radius = c.radius;
    this.hp = c.hp;
    this.speed = c.speed;
    this.contactCd = 0;
    this.flash = 0;          // 被弾時に白く光る残り秒数
    this.phase = Math.random() * 10;
    this.dead = false;
  }

  takeDamage(amount) {
    if (this.dead) return;
    this.hp -= amount;
    this.flash = 0.08;
    if (this.hp <= 0) this.dead = true;
  }

  update(dt, player, stage) {
    const dx = player.x - this.x;
    const dy = player.y - this.y;
    const d = Math.hypot(dx, dy) || 1;
    this.x += dx / d * this.speed * dt;
    this.y += dy / d * this.speed * dt;
    stage.pushOutOfObstacles(this);
    stage.clampToPlayable(this);
    this.contactCd = Math.max(0, this.contactCd - dt);
    this.flash = Math.max(0, this.flash - dt);
    this.phase += dt * 14;
  }

  draw(ctx, player) {
    const ang = Math.atan2(player.y - this.y, player.x - this.x);
    const wob = Math.sin(this.phase) * 2;
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(2, 4, 14, 10, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.rotate(ang);
    // しっぽ
    ctx.strokeStyle = '#d68a9a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-10, 0);
    ctx.quadraticCurveTo(-22, wob * 2, -20, -8 + wob);
    ctx.stroke();
    // 体
    ctx.fillStyle = this.flash > 0 ? '#ffffff' : '#9a8f9e';
    ctx.beginPath();
    ctx.ellipse(0, 0, 13, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    // 耳（内側はピンク）
    ctx.fillStyle = '#7d7283';
    ctx.beginPath();
    ctx.arc(-2, -9, 5, 0, Math.PI * 2);
    ctx.arc(-2, 9, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e9a7b5';
    ctx.beginPath();
    ctx.arc(-2, -9, 2.5, 0, Math.PI * 2);
    ctx.arc(-2, 9, 2.5, 0, Math.PI * 2);
    ctx.fill();
    // 目と鼻
    ctx.fillStyle = '#c0182b';
    ctx.beginPath();
    ctx.arc(8, -4, 1.8, 0, Math.PI * 2);
    ctx.arc(8, 4, 1.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e9a7b5';
    ctx.beginPath();
    ctx.arc(12, 0, 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

// 敵の出現と管理
class EnemyManager {
  constructor() {
    this.list = [];
    this.timer = 0.5;   // 次に出現するまでの秒数
    this.elapsed = 0;   // 出現の速さを上げるための経過時間
    this.kills = 0;
  }

  spawnInterval() {
    const s = CONFIG.spawn;
    const t = Math.min(this.elapsed / s.rampSec, 1);
    return s.startInterval + (s.minInterval - s.startInterval) * t;
  }

  // プレイヤーから一定距離の、家具の外・部屋の中に出す
  trySpawn(player, stage) {
    const s = CONFIG.spawn;
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * Math.PI * 2;
      const d = s.minDist + Math.random() * (s.maxDist - s.minDist);
      const r = new Rat(player.x + Math.cos(a) * d, player.y + Math.sin(a) * d);
      stage.clampToPlayable(r);
      if (!stage.overlapsObstacle(r)) {
        this.list.push(r);
        return;
      }
    }
  }

  update(dt, player, stage) {
    this.elapsed += dt;
    this.timer -= dt;
    if (this.timer <= 0) {
      this.timer = this.spawnInterval();
      if (this.list.length < CONFIG.spawn.maxAlive) this.trySpawn(player, stage);
    }

    for (const e of this.list) {
      if (e.dead) continue;
      e.update(dt, player, stage);
      // 体当たり（間隔つき）
      const d = Math.hypot(e.x - player.x, e.y - player.y);
      if (d < e.radius + player.radius && e.contactCd <= 0) {
        player.hp -= CONFIG.rat.contactDamage;
        e.contactCd = CONFIG.rat.contactCooldown;
      }
    }

    // 倒れた敵を取り除き、倒した数を数える
    const before = this.list.length;
    this.list = this.list.filter((e) => !e.dead);
    this.kills += before - this.list.length;
  }

  // 射程内で最も近い敵（なければ null）
  nearest(x, y, range) {
    let best = null;
    let bestD = range;
    for (const e of this.list) {
      if (e.dead) continue;
      const d = Math.hypot(e.x - x, e.y - y);
      if (d <= bestD) {
        bestD = d;
        best = e;
      }
    }
    return best;
  }

  draw(ctx, player) {
    for (const e of this.list) e.draw(ctx, player);
  }
}
