// ガトリング（連射の加速・オーバーヒート・自動ねらい）と毛玉（弾）
class Gatling {
  constructor() {
    this.spin = 0;          // 回転の強さ 0〜1（連射の速さを決める）
    this.atMaxTime = 0;     // 最大回転のまま撃ち続けた秒数（オーバーヒート判定用）
    this.overheated = false;
    this.overheatLeft = 0;  // オーバーヒート残り秒数
    this.overheatCount = 0; // オーバーヒートした回数
    this.shotAcc = 0;       // 次の1発までの溜まり（1で1発）
    this.aim = -Math.PI / 2;
    this.barrelAngle = 0;   // 銃身の回転の見た目用
    this.firing = false;
    this.shots = 0;         // 撃った総数（テスト・HUD用）
  }

  // 今の連射レート（発/秒）
  rate() {
    const c = CONFIG.gatling;
    return c.startRate + (c.maxRate - c.startRate) * this.spin;
  }

  // target: 最寄りの敵（なければ null）。origin: 猫の位置。bullets: 毛玉の配列
  update(dt, target, origin, bullets) {
    const c = CONFIG.gatling;
    if (target) {
      this.aim = Math.atan2(target.y - origin.y, target.x - origin.x);
    }
    this.barrelAngle += this.rate() * dt * 0.5;

    if (this.overheated) {
      // オーバーヒート中: 撃てない。回転は0へ戻っていく（舌を出す時間）
      this.firing = false;
      this.overheatLeft -= dt;
      this.spin = Math.max(0, this.spin - dt / c.spinDownSec);
      if (this.overheatLeft <= 0) this.overheated = false;
      return;
    }

    this.firing = !!target;
    if (this.firing) {
      this.spin = Math.min(1, this.spin + dt / c.rampSec);
      if (this.spin >= 1 - 1e-9) this.atMaxTime += dt;
      if (this.atMaxTime >= c.overheatAfterSec) {
        this.startOverheat();
        return;
      }
      this.shotAcc += this.rate() * dt;
      while (this.shotAcc >= 1) {
        this.shotAcc -= 1;
        this.fire(origin, bullets);
      }
    } else {
      // 撃ち止め: 回転は少しずつ戻る。最大連射の時間もリセット
      this.spin = Math.max(0, this.spin - dt / c.spinDownSec);
      this.atMaxTime = 0;
      this.shotAcc = 0;
    }
  }

  startOverheat() {
    this.overheated = true;
    this.overheatLeft = CONFIG.gatling.overheatSec;
    this.overheatCount += 1;
    this.atMaxTime = 0;
    this.shotAcc = 0;
    this.firing = false;
  }

  fire(origin, bullets) {
    const muzzle = 40; // 銃口の位置（猫の中心から）
    bullets.push(new Bullet(
      origin.x + Math.cos(this.aim) * muzzle,
      origin.y + Math.sin(this.aim) * muzzle,
      this.aim,
    ));
    this.shots += 1;
  }

  // 移動速度の倍率（回転が上がっているほど遅くなる）
  speedFactor() {
    return 1 - CONFIG.gatling.slowdownAtMax * this.spin;
  }
}

// 毛玉（弾）: 直進し、敵・家具・壁に当たると消える
class Bullet {
  constructor(x, y, angle) {
    this.x = x;
    this.y = y;
    this.vx = Math.cos(angle) * CONFIG.bullet.speed;
    this.vy = Math.sin(angle) * CONFIG.bullet.speed;
    this.life = CONFIG.bullet.life;
    this.radius = CONFIG.bullet.radius;
    this.damage = CONFIG.bullet.damage;
    this.spin = Math.random() * Math.PI * 2;
    this.dead = false;
  }

  // 家具の中にいるか
  insideObstacle(stage) {
    for (const r of stage.obstacles) {
      if (this.x > r.x && this.x < r.x + r.w && this.y > r.y && this.y < r.y + r.h) return true;
    }
    return false;
  }

  update(dt, stage, enemies) {
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.spin += dt * 12;
    this.life -= dt;
    if (this.life <= 0) { this.dead = true; return; }

    // 壁の外・家具の中に出たら消える
    const wall = stage.wall;
    if (this.x < wall || this.y < wall || this.x > stage.w - wall || this.y > stage.h - wall) {
      this.dead = true;
      return;
    }
    if (this.insideObstacle(stage)) { this.dead = true; return; }

    // 敵に当たったら、ダメージを与えて消える（貫通なし）
    for (const e of enemies.list) {
      if (e.dead) continue;
      const d = Math.hypot(e.x - this.x, e.y - this.y);
      if (d < e.radius + this.radius) {
        e.takeDamage(this.damage);
        this.dead = true;
        return;
      }
    }
  }

  draw(ctx) {
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.rotate(this.spin);
    // 毛玉（毛糸のまり）: 茶色の丸に毛の筋
    ctx.fillStyle = '#d98a3d';
    ctx.beginPath();
    ctx.arc(0, 0, this.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(90,40,10,0.7)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, this.radius * 0.6, 0.3, 4.2);
    ctx.moveTo(-this.radius * 0.8, 0);
    ctx.lineTo(this.radius * 0.8, 0);
    ctx.stroke();
    ctx.restore();
  }
}
