// 敵: ネズミ3種（ネズミ・早ネズミ・大ネズミ）、大ネズミ隊長、ボス（ロボット掃除機）と、出現の管理
// 数値は config.js の CONFIG.enemies / CONFIG.spawn にある
class Rat {
  constructor(x, y, kind = 'rat') {
    const c = CONFIG.enemies[kind];
    this.kind = kind;
    this.x = x;
    this.y = y;
    this.radius = c.radius;
    this.hp = c.hp;
    this.maxHp = c.hp;
    this.speed = c.speed;
    this.contactCd = 0;
    this.flash = 0;          // 被弾時に白く光る残り秒数
    this.phase = Math.random() * 10;
    this.featherCd = 0;      // 猫じゃらしに触れた後の待ち時間
    this.dead = false;
  }

  takeDamage(amount) {
    if (this.dead) return;
    this.hp -= amount;
    this.flash = 0.08;
    Feedback.hit(this.x, this.y - 26, amount);
    if (this.hp <= 0) this.dead = true;
  }

  // goal: 向かう先（猫、またはおとり）
  update(dt, goal, stage) {
    const dx = goal.x - this.x;
    const dy = goal.y - this.y;
    const d = Math.hypot(dx, dy) || 1;
    this.x += dx / d * this.speed * dt;
    this.y += dy / d * this.speed * dt;
    stage.pushOutOfObstacles(this);
    stage.clampToPlayable(this);
    this.contactCd = Math.max(0, this.contactCd - dt);
    this.flash = Math.max(0, this.flash - dt);
    this.featherCd = Math.max(0, this.featherCd - dt);
    this.phase += dt * 14;
  }

  draw(ctx, player) {
    const ang = Math.atan2(player.y - this.y, player.x - this.x);
    const wob = Math.sin(this.phase) * 2;
    const k = this.radius / 14; // 種類ごとの大きさ
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.scale(k, k);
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
    // 体（種類で色を変える）
    const body = this.kind === 'fast' ? '#c9b48a' : this.kind === 'large' ? '#6f6577' : this.kind === 'captain' ? '#5d6e8a' : '#9a8f9e';
    ctx.fillStyle = this.flash > 0 ? '#ffffff' : body;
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
    // 隊長の印（頭のリボン）
    if (this.kind === 'captain') {
      ctx.fillStyle = '#ffd34e';
      ctx.beginPath();
      ctx.arc(-4, 0, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

// ロボット掃除機（ボス）: 近づく → 直進突撃 → 休み を繰り返す。近くのプレイヤーを吸い込む
class Boss {
  constructor(x, y) {
    const c = CONFIG.enemies.boss;
    this.kind = 'boss';
    this.x = x;
    this.y = y;
    this.radius = c.radius;
    this.hp = c.hp;
    this.maxHp = c.hp;
    this.phase = 'approach';
    this.phaseLeft = 2.0;
    this.dirX = 0;
    this.dirY = 0;
    this.contactCd = 0;
    this.flash = 0;
    this.featherCd = 0;
    this.dead = false;
  }

  takeDamage(amount) {
    if (this.dead) return;
    this.hp -= amount;
    this.flash = 0.08;
    Feedback.hit(this.x, this.y - 26, amount);
    if (this.hp <= 0) this.dead = true;
  }

  // 突撃中かどうか（当たり判定・見た目で使う）
  charging() {
    return this.phase === 'charge';
  }

  update(dt, player, stage) {
    const c = CONFIG.enemies.boss;
    this.phaseLeft -= dt;
    this.contactCd = Math.max(0, this.contactCd - dt);
    this.flash = Math.max(0, this.flash - dt);
    this.featherCd = Math.max(0, this.featherCd - dt);

    if (this.phase === 'approach') {
      // 猫の方へゆっくり近づく
      const d = Math.hypot(player.x - this.x, player.y - this.y) || 1;
      this.x += (player.x - this.x) / d * c.approachSpeed * dt;
      this.y += (player.y - this.y) / d * c.approachSpeed * dt;
      if (this.phaseLeft <= 0) this.setPhase('charge', c.chargeSec);
    } else if (this.phase === 'charge') {
      // 突撃: 開始時の向きへまっすぐ
      const nx = this.x + this.dirX * c.chargeSpeed * dt;
      const ny = this.y + this.dirY * c.chargeSpeed * dt;
      this.x = nx;
      this.y = ny;
      stage.clampToPlayable(this);
      // 壁に当たった（押し戻された）か、時間が来たら突撃を終える
      const hitWall = this.x !== nx || this.y !== ny;
      if (hitWall || this.phaseLeft <= 0) this.setPhase('rest', c.restSec);
    } else {
      // 休み
      if (this.phaseLeft <= 0) this.setPhase('approach', 2.0);
    }
    stage.pushOutOfObstacles(this);
    stage.clampToPlayable(this);
  }

  setPhase(phase, sec) {
    this.phase = phase;
    this.phaseLeft = sec;
    if (phase === 'charge') {
      // 突撃の向きは、突撃を始めた瞬間の猫の方向で決める
      this.dirX = this.lastGoalX - this.x;
      this.dirY = this.lastGoalY - this.y;
      const d = Math.hypot(this.dirX, this.dirY) || 1;
      this.dirX /= d;
      this.dirY /= d;
    }
  }

  // 吸い込み: 届く範囲のプレイヤーを少しずつ引き寄せる
  suck(dt, player, stage) {
    const c = CONFIG.enemies.boss;
    const d = Math.hypot(this.x - player.x, this.y - player.y);
    if (d > c.suctionRange || d < 1) return false;
    player.x += (this.x - player.x) / d * c.suctionPull * dt;
    player.y += (this.y - player.y) / d * c.suctionPull * dt;
    stage.clampToPlayable(player);
    stage.pushOutOfObstacles(player);
    return true;
  }

  draw(ctx, player) {
    const c = CONFIG.enemies.boss;
    const r = this.radius;
    ctx.save();
    ctx.translate(this.x, this.y);
    // 影
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(4, 8, r, r * 0.9, 0, 0, Math.PI * 2);
    ctx.fill();
    // 吸い込みの輪（近くにいると見える）
    const d = Math.hypot(this.x - player.x, this.y - player.y);
    if (d < c.suctionRange) {
      ctx.strokeStyle = 'rgba(150,200,255,0.25)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, c.suctionRange * 0.6, 0, Math.PI * 2);
      ctx.stroke();
    }
    // 本体の円盤。突撃中は赤くなる
    const body = this.flash > 0 ? '#ffffff' : this.charging() ? '#8a3a3a' : '#3c4658';
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#1b2030';
    ctx.lineWidth = 3;
    ctx.stroke();
    // ブラシ（回転して見える線）
    ctx.strokeStyle = '#8f9bb3';
    ctx.lineWidth = 3;
    const ang = this.phaseLeft * 6;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.7, ang, ang + Math.PI * 0.9);
    ctx.stroke();
    // センサー（青いランプ）
    ctx.fillStyle = this.charging() ? '#ff5050' : '#66ccff';
    ctx.beginPath();
    ctx.arc(r * 0.45, 0, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

// 敵の出現と管理
class EnemyManager {
  constructor() {
    this.list = [];
    this.timer = 0.5;       // 次に出現するまでの秒数
    this.kills = 0;
    this.captainDone = [];  // 出した隊長の時刻（同じ時刻に2回出さないため）
    this.bossSpawned = false;
    this.log = [];          // 出現の記録（テスト用）
  }

  // 時刻 t での出現間隔（だんだん短くなる）
  spawnInterval(t) {
    const s = CONFIG.spawn;
    const k = Math.min(t / s.rampSec, 1);
    return s.startInterval + (s.minInterval - s.startInterval) * k;
  }

  // 時刻 t での出現の種類を、重みで1つ選ぶ
  pickKind(t) {
    const table = CONFIG.spawn.table;
    let w = table[0].weights;
    for (const row of table) if (t >= row.from) w = row.weights;
    let sum = 0;
    for (const k in w) sum += w[k];
    let r = Math.random() * sum;
    for (const k in w) {
      r -= w[k];
      if (r <= 0) return k;
    }
    return 'rat';
  }

  // プレイヤーから一定距離の、家具の外・部屋の中に出す
  placeNear(player, stage, minD, maxD, radius) {
    for (let i = 0; i < 12; i++) {
      const a = Math.random() * Math.PI * 2;
      const d = minD + Math.random() * (maxD - minD);
      const p = { x: player.x + Math.cos(a) * d, y: player.y + Math.sin(a) * d, radius };
      stage.clampToPlayable(p);
      if (!stage.overlapsObstacle(p)) return p;
    }
    return null;
  }

  spawn(kind, player, stage, t) {
    const s = CONFIG.spawn;
    const p = kind === 'boss'
      ? this.placeNear(player, stage, 500, 600, CONFIG.enemies.boss.radius)
      : this.placeNear(player, stage, s.minDist, s.maxDist, CONFIG.enemies[kind].radius);
    if (!p) return;
    const e = kind === 'boss' ? new Boss(p.x, p.y) : new Rat(p.x, p.y, kind);
    this.list.push(e);
    this.log.push({ t: +t.toFixed(2), kind });
  }

  update(dt, player, stage, game) {
    const t = game.time;
    const s = CONFIG.spawn;

    // 通常の出現（時間で種類と間隔が変わる）
    this.timer -= dt;
    if (this.timer <= 0) {
      this.timer = this.spawnInterval(t);
      if (this.list.length < s.maxAlive) this.spawn(this.pickKind(t), player, stage, t);
    }
    // 大ネズミ隊長（3分・6分）とボス（仮: 9分）: 決まった時刻に1回ずつ
    for (const at of s.captainAt) {
      if (t >= at && !this.captainDone.includes(at)) {
        this.captainDone.push(at);
        this.spawn('captain', player, stage, t);
      }
    }
    if (!this.bossSpawned && t >= s.bossAt) {
      this.bossSpawned = true;
      this.spawn('boss', player, stage, t);
    }

    for (const e of this.list) {
      if (e.dead) continue;
      if (e.kind === 'boss') {
        e.lastGoalX = player.x;
        e.lastGoalY = player.y;
        e.update(dt, player, stage);
        e.suck(dt, player, stage);
        const d = Math.hypot(e.x - player.x, e.y - player.y);
        if (d < e.radius + player.radius && e.contactCd <= 0) {
          player.hp -= CONFIG.enemies.boss.chargeDamage;
          e.contactCd = CONFIG.enemies.boss.chargeCooldown;
        }
        continue;
      }
      // 通常の敵: 猫か、近くのおとりへ向かう
      const goal = game.subs.goalFor(e, player);
      e.update(dt, goal, stage);
      const d = Math.hypot(e.x - player.x, e.y - player.y);
      const c = CONFIG.enemies[e.kind];
      if (d < e.radius + player.radius && e.contactCd <= 0) {
        player.hp -= c.contactDamage;
        e.contactCd = c.contactCooldown;
      }
    }

    // 倒れた敵: おやつを落とし、数を数えて取り除く
    const alive = [];
    for (const e of this.list) {
      if (!e.dead) { alive.push(e); continue; }
      this.kills += 1;
      game.dropSnack(e);
      if (e.kind === 'boss') game.bossDown = true;
    }
    this.list = alive;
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
