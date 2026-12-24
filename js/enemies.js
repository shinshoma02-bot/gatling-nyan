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
    this.squashT = 0;        // 当たった瞬間の変形（つぶれて跳ねる）の残り時間（見た目だけ）
    this.phase = Math.random() * 10;
    this.walkT = Math.random(); // 歩行コマ送りの時間（秒）。動いている間だけ進む（止まれば同じコマのまま）
    this.kx = 0;             // ノックバックの押し幅（px/コマ。毛玉の向きに下がって、減衰する）
    this.ky = 0;
    this.stopT = 0;          // ヒットストップ（凍結）の残り時間
    this.featherCd = 0;      // 猫じゃらしに触れた後の待ち時間
    this.dazeT = 0;          // またたび弾で「うっとり」止まっている残り秒数（動かない・攻撃しない）
    this.dead = false;
  }

  // dirX, dirY: 毛玉が飛んできた向き（単位ベクトル）。ノックバックは、ネズミ・早ネズミだけ
  takeDamage(amount, dirX = 0, dirY = 0) {
    if (this.dead) return;
    this.hp -= amount;
    this.flash = CONFIG.feedback.small.enemyFlashSec;
    this.squashT = CONFIG.feedback.small.squashSec;
    Feedback.hit(this.x, this.y - 26, amount);
    const kb = CONFIG.enemies[this.kind].knockPx;
    if (kb && (dirX || dirY)) {
      this.kx = dirX * kb;
      this.ky = dirY * kb;
    }
    if (this.hp <= 0) this.dead = true;
  }

  // goal: 向かう先（猫、またはおとり）
  update(dt, goal, stage) {
    // ノックバック: 毛玉の向きに押されて、だんだん弱まる（1コマ＝1/60秒で数える）
    if (this.kx || this.ky) {
      const f = dt * 60;
      this.x += this.kx * f;
      this.y += this.ky * f;
      const dec = Math.pow(CONFIG.enemies[this.kind].knockDecay, f);
      this.kx *= dec;
      this.ky *= dec;
      if (Math.hypot(this.kx, this.ky) < 0.01) { this.kx = 0; this.ky = 0; }
    }
    const dx = goal.x - this.x;
    const dy = goal.y - this.y;
    const d = Math.hypot(dx, dy) || 1;
    const x0 = this.x;
    const y0 = this.y;
    this.x += dx / d * this.speed * dt;
    this.y += dy / d * this.speed * dt;
    stage.pushOutOfObstacles(this);
    stage.clampToPlayable(this);
    // 実際に動いた時だけコマを進める（壁などで止まっている間は絵がパタパタしない）
    if (Math.hypot(this.x - x0, this.y - y0) > 0.01) this.walkT += dt;
    this.contactCd = Math.max(0, this.contactCd - dt);
    this.flash = Math.max(0, this.flash - dt);
    this.squashT = Math.max(0, this.squashT - dt);
    this.featherCd = Math.max(0, this.featherCd - dt);
    this.phase += dt * 14;
  }

  draw(ctx, player) {
    // 影（足元）。今の大きさ（種類ごとの半径）に合わせる
    const k = this.radius / 14;
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(2 * k, 4 * k, 14 * k, 10 * k, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    // 絵（静止画1枚。左向きが元の絵。猫が右にいる時は反転して、進む向きに合わせる）
    const key = ratArtKey(this.kind);
    const flip = player.x > this.x;
    const filter = this.flash > 0 ? ART_FLASH : (CONFIG.enemies[this.kind].tint || null);
    // 歩行コマ（4コマ）があればそれを使う。まだ読めていない時は静止画で代える
    const frames = ART.mouseWalk[key];
    const walkImg = frames ? frames[Math.floor(this.walkT * CONFIG.enemies[this.kind].walkFps) % frames.length] : null;
    const img = walkImg && walkImg.complete && walkImg.naturalWidth ? walkImg : ART.mouse[key];
    withHitSquash(ctx, this, () => {
      if (!drawArt(ctx, img, this.x, this.y, this.radius * 3.2, ART_ANCHORS.mouse[key], { flip, filter })) {
        // 絵が読めない時は、丸で代わりに描く
        ctx.fillStyle = '#9a8f9e';
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
        ctx.fill();
      }
    });
    if (this.dazeT > 0) drawDaze(ctx, this.x, this.y - this.radius * 2.4, this.dazeT);
  }

}

// ネズミ系の敵の絵のキー（ART.mouse / ART.mouseWalk / ART_ANCHORS.mouse）。CONFIG.enemies[kind].art で決まる
function ratArtKey(kind) {
  const c = CONFIG.enemies[kind];
  return (c && c.art) || 'normal';
}

// うっとり（止まっている敵の上で、星が回る）
function drawDaze(ctx, x, y, t) {
  ctx.save();
  ctx.fillStyle = '#ffe27a';
  for (let i = 0; i < 3; i++) {
    const a = t * 4 + (i * Math.PI * 2) / 3;
    ctx.beginPath();
    ctx.arc(x + Math.cos(a) * 10, y + Math.sin(a) * 3, 2.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// カラス: 上空から来る敵。影だけが地面に出て猫へ寄り、近づくと急降下して当たる。
// 降下の後は地面で少し跳ね、そのあと飛び去る（倒さなければ消える）
// phase: shadow（影だけ）→ dive（急降下）→ bounce（跳ねる）→ fly（飛び去る）
// x, y は地面（影）の位置。height は絵を地面から上げる高さ
class Crow {
  constructor(x, y) {
    const C = CONFIG.crow;
    this.kind = 'crow';
    this.x = x;
    this.y = y;
    this.radius = C.radius;
    this.hp = C.hp;
    this.maxHp = C.hp;
    this.phase = 'shadow';
    this.t = 0;                 // 今の段階の経過時間
    this.height = C.diveHeight;
    this.hops = 0;
    this.hopAng = Math.random() * Math.PI * 2;
    this.flyAng = Math.random() * Math.PI * 2;
    this.alpha = 0;             // 影の濃さ（0〜1）
    this.hidden = true;         // 毛玉が当たらない（影の間・高い所）
    this.wingT = Math.random() * 10;
    this.frame = 0;             // 羽ばたきのコマ（0: 羽を上げた姿 / 1: 下げた姿）
    this.dazeT = 0;
    this.flash = 0;
    this.squashT = 0;
    this.stopT = 0;
    this.featherCd = 0;
    this.dead = false;
    this.escaped = false;       // 飛び去った（倒していない。数えない・おやつを落とさない）
  }

  setPhase(p) {
    this.phase = p;
    this.t = 0;
  }

  takeDamage(amount) {
    if (this.dead) return;
    this.hp -= amount;
    this.flash = CONFIG.feedback.small.enemyFlashSec;
    this.squashT = CONFIG.feedback.small.squashSec;
    Feedback.hit(this.x, this.y - 26, amount);
    if (this.hp <= 0) this.dead = true;
  }

  // 戻り値: 急降下で当たったら true（ダメージは呼ぶ側が入れる）
  update(dt, player, stage) {
    const C = CONFIG.crow;
    let hit = false;
    this.t += dt;
    this.wingT += dt * 18;
    // 羽ばたき: 影の間と飛び去る時はコマを進める。急降下と跳ねの間は、羽を上げた姿のまま
    this.frame = (this.phase === 'shadow' || this.phase === 'fly') ? Math.floor(this.wingT / Math.PI) % 2 : 0;
    this.flash = Math.max(0, this.flash - dt);
    this.squashT = Math.max(0, this.squashT - dt);
    this.featherCd = Math.max(0, this.featherCd - dt);
    this.dazeT = Math.max(0, this.dazeT - dt);

    if (this.phase === 'shadow') {
      // 影だけが、猫の位置へ寄ってくる
      const dx = player.x - this.x;
      const dy = player.y - this.y;
      const d = Math.hypot(dx, dy) || 1;
      this.x += (dx / d) * C.shadowSpeed * dt;
      this.y += (dy / d) * C.shadowSpeed * dt;
      this.alpha = Math.min(1, this.t / 0.6);
      if (Math.hypot(player.x - this.x, player.y - this.y) <= C.diveDistance) this.setPhase('dive');
    } else if (this.phase === 'dive') {
      // 影の上へ急降下（だんだん速く落ちる）。影も猫の上へ寄り続ける。着地の瞬間に猫が下にいれば当たる
      const k = Math.min(1, this.t / C.diveSec);
      this.height = C.diveHeight * (1 - k * k);
      const dx = player.x - this.x;
      const dy = player.y - this.y;
      const d = Math.hypot(dx, dy) || 1;
      const step = Math.min(d, C.shadowSpeed * 2 * dt);
      this.x += (dx / d) * step;
      this.y += (dy / d) * step;
      if (k >= 1) {
        this.height = 0;
        hit = Math.hypot(player.x - this.x, player.y - this.y) < this.radius + player.radius;
        this.setPhase('bounce');
      }
    } else if (this.phase === 'bounce') {
      // 地面で少し跳ねる（跳ねるたびに、少し位置がずれる）
      const k = Math.min(1, this.t / C.hopSec);
      this.height = C.hopHeight * Math.sin(Math.PI * k);
      if (this.t >= C.hopSec) {
        this.hops += 1;
        this.height = 0;
        this.x += Math.cos(this.hopAng) * C.hopDist;
        this.y += Math.sin(this.hopAng) * C.hopDist;
        this.hopAng = Math.random() * Math.PI * 2;
        this.setPhase(this.hops >= C.hops ? 'fly' : 'bounce');
      }
    } else if (this.phase === 'fly') {
      // 飛び去る: 高く上がりながら、決めた向きへ。影は薄くなる
      this.height = Math.min(C.flyHeight, C.flyHeight * (this.t / 0.6));
      this.x += Math.cos(this.flyAng) * C.flySpeed * dt;
      this.y += Math.sin(this.flyAng) * C.flySpeed * dt;
      this.alpha = Math.max(0, 1 - this.t / C.flySec);
      const b = stage.bounds;
      const outside = this.x < b.x0 - 80 || this.x > b.x1 + 80 || this.y < b.y0 - 80 || this.y > b.y1 + 80;
      if (this.t >= C.flySec || outside) {
        this.dead = true;
        this.escaped = true;
      }
    }
    // 毛玉が当たるのは、影の間と高い所以外
    this.hidden = this.phase === 'shadow' || this.height > C.hittableHeight;
    return hit;
  }

  draw(ctx, player) {
    const C = CONFIG.crow;
    const lift = Math.min(1, this.height / C.diveHeight);
    // 影（地面）: 絵が高いほど小さく薄い。影はコード描画
    if (this.alpha > 0) {
      const rx = this.radius * (1.4 - 0.6 * lift);
      ctx.fillStyle = `rgba(0,0,0,${(0.4 * this.alpha).toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(this.x, this.y, rx, rx * 0.6, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    const by = this.y - this.height;
    const facingRight = player.x > this.x;
    const filter = this.flash > 0 ? ART_FLASH : null;
    const flip = facingRight;
    // 絵（差し替え用）。読めなければ、コード描画のカラス
    if (!drawArt(ctx, ART.crow[this.frame], this.x, by, this.radius * 3.2, ART_ANCHORS.crow, { flip, filter })) {
      const flap = Math.sin(this.wingT) * 0.6;
      ctx.save();
      ctx.translate(this.x, by);
      ctx.scale(flip ? -1 : 1, 1);
      ctx.fillStyle = this.flash > 0 ? '#ffffff' : '#2b2b38';
      // 羽（上下にパタパタ）
      for (const side of [-1, 1]) {
        ctx.save();
        ctx.rotate(side * (0.2 + flap));
        ctx.beginPath();
        ctx.ellipse(side * this.radius * 0.6, -this.radius * 0.3, this.radius * 0.9, this.radius * 0.35, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      // 体と頭
      ctx.beginPath();
      ctx.ellipse(0, 0, this.radius * 0.9, this.radius * 0.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffd34e';
      ctx.beginPath();
      ctx.moveTo(this.radius * 0.8, -this.radius * 0.1);
      ctx.lineTo(this.radius * 1.2, 0);
      ctx.lineTo(this.radius * 0.8, this.radius * 0.15);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(this.radius * 0.45, -this.radius * 0.2, this.radius * 0.14, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    if (this.dazeT > 0) drawDaze(ctx, this.x, by - this.radius * 1.6, this.dazeT);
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
    this.phase = 'approach';   // approach（近づく）→ windup（予備動作）→ charge（突撃）→ rest（休み）
    this.phaseLeft = c.approachSec;
    this.dirX = 0;             // 突撃の向き（予備動作の始めに決めて、固定する）
    this.dirY = 0;
    this.charges = 0;          // 今の突撃の連続数（第2フェーズは2連続まで）
    this.rage = false;         // 第2フェーズ（HPが半分を切ったら入る）
    this.rageT = 0;            // 移行の時の赤い脈打ちの残り時間
    this.clock = 0;            // 脈打ちの時計（見た目だけ）
    this.stopT = 0;            // ヒットストップ（毛玉が当たった時の凍結）の残り時間
    this.lastGoalX = x;
    this.lastGoalY = y;
    this.contactCd = 0;
    this.flash = 0;
    this.squashT = 0;        // 当たった瞬間の変形の残り時間（見た目だけ）
    this.featherCd = 0;
    this.dead = false;
  }

  takeDamage(amount) {
    if (this.dead) return;
    this.hp -= amount;
    this.flash = CONFIG.feedback.small.enemyFlashSec;
    this.squashT = CONFIG.feedback.small.squashSec;
    Feedback.hit(this.x, this.y - 26, amount);
    if (this.hp <= 0) { this.dead = true; return; }
    if (!this.rage && this.hp <= this.maxHp * CONFIG.enemies.boss.phase2.hpRatio) this.enterRage();
  }

  // 第2フェーズへの移行: 赤く脈打つ・小さく揺れる・音
  enterRage() {
    const p2 = CONFIG.enemies.boss.phase2;
    this.rage = true;
    this.rageT = p2.pulseSec;
    Feedback.shake(p2.shakeSec, p2.shakePx);
    Sound.play('rage');
  }

  // 突撃中かどうか（当たり判定・見た目で使う）
  charging() {
    return this.phase === 'charge';
  }

  update(dt, player, stage) {
    const c = CONFIG.enemies.boss;
    const p2 = c.phase2;
    this.clock += dt;
    this.phaseLeft -= dt;
    this.rageT = Math.max(0, this.rageT - dt);
    this.contactCd = Math.max(0, this.contactCd - dt);
    this.flash = Math.max(0, this.flash - dt);
    this.squashT = Math.max(0, this.squashT - dt);
    this.featherCd = Math.max(0, this.featherCd - dt);

    if (this.phase === 'approach') {
      // 猫の方へゆっくり近づく（第2フェーズは少し速い）
      const sp = c.approachSpeed * (this.rage ? p2.approachSpeedMul : 1);
      const d = Math.hypot(player.x - this.x, player.y - this.y) || 1;
      this.x += (player.x - this.x) / d * sp * dt;
      this.y += (player.y - this.y) / d * sp * dt;
      if (this.phaseLeft <= 0) this.startWindup(true);
    } else if (this.phase === 'windup') {
      // 予備動作: その場で止まって、予告の赤い帯を見せる（向きはもう変わらない）
      if (this.phaseLeft <= 0) this.startCharge();
    } else if (this.phase === 'charge') {
      // 突撃: 予告した向きへまっすぐ（追尾しない）
      const nx = this.x + this.dirX * c.chargeSpeed * dt;
      const ny = this.y + this.dirY * c.chargeSpeed * dt;
      this.x = nx;
      this.y = ny;
      stage.clampToPlayable(this);
      // 壁に当たった（押し戻された）か、時間が来たら突撃を終える
      const hitWall = this.x !== nx || this.y !== ny;
      if (hitWall || this.phaseLeft <= 0) {
        if (this.rage && this.charges < p2.chargeCount) this.startWindup(false);  // 第2フェーズは連続で突っ込む
        else this.setPhase('rest', c.restSec);
      }
    } else {
      // 休み
      if (this.phaseLeft <= 0) {
        this.charges = 0;
        this.setPhase('approach', c.approachSec);
      }
    }
    stage.pushOutOfObstacles(this);
    stage.clampToPlayable(this);
  }

  setPhase(phase, sec) {
    this.phase = phase;
    this.phaseLeft = sec;
  }

  // 予備動作の始まり: 今の猫の方向へ突撃する向きを決めて、固定する（fresh は新しい攻撃の始まり）
  startWindup(fresh) {
    const c = CONFIG.enemies.boss;
    if (fresh) this.charges = 0;
    const dx = this.lastGoalX - this.x;
    const dy = this.lastGoalY - this.y;
    const d = Math.hypot(dx, dy) || 1;
    this.dirX = dx / d;
    this.dirY = dy / d;
    this.setPhase('windup', c.windupSec);
  }

  startCharge() {
    this.charges += 1;
    this.setPhase('charge', CONFIG.enemies.boss.chargeSec);
  }

  // 吸い込み: 届く範囲のプレイヤーを少しずつ引き寄せる（常に有効）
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
    // 影
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(4, 8, r, r * 0.9, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    // 予告（予備動作の間）: 突撃の経路の赤い帯・吸引の範囲の赤い円
    if (this.phase === 'windup') this.drawTelegraph(ctx);
    // 吸い込みの輪（近くにいると見える）
    const d = Math.hypot(this.x - player.x, this.y - player.y);
    if (d < c.suctionRange) {
      ctx.save();
      ctx.translate(this.x, this.y);
      ctx.strokeStyle = 'rgba(150,200,255,0.25)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, c.suctionRange * 0.6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    // 第2フェーズ: 移行の時は赤く脈打つ。その後も薄く赤い光が残る
    const pulsing = this.rageT > 0;
    const beat = pulsing && Math.sin(this.clock * Math.PI * 2 * 3) > 0;   // 3Hz
    if (this.rage) this.drawGlow(ctx, pulsing);
    // 絵（真上から見た円盤）。被弾で白く光り、突撃中は赤く染まる。脈打ちの拍で赤く
    const filter = this.flash > 0 ? ART_FLASH : this.charging() ? ART_CHARGE : beat ? ART_RAGE : null;
    withHitSquash(ctx, this, () => {
      if (!drawArt(ctx, ART.boss, this.x, this.y, r * 2.3, ART_ANCHORS.boss, { filter })) {
        ctx.fillStyle = '#3c4658';
        ctx.beginPath();
        ctx.arc(this.x, this.y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    });
  }

  // 予告: 突撃の経路（赤い帯・突撃の長さ・ボスの幅）と、吸引の範囲（赤い円）。予備動作が進むほど濃くなる
  drawTelegraph(ctx) {
    const c = CONFIG.enemies.boss;
    const prog = Math.min(1, Math.max(0, 1 - this.phaseLeft / c.windupSec));
    const a = c.telegraphAlpha * (0.5 + 0.5 * prog);
    const L = c.chargeSpeed * c.chargeSec;
    const W = this.radius * 2;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, CONFIG.room.w, CONFIG.room.h);   // 部屋の中だけ描く
    ctx.clip();
    ctx.fillStyle = `rgba(255,50,50,${a * 0.5})`;
    ctx.beginPath();
    ctx.arc(this.x, this.y, c.suctionRange, 0, Math.PI * 2);
    ctx.fill();
    ctx.translate(this.x, this.y);
    ctx.rotate(Math.atan2(this.dirY, this.dirX));
    ctx.fillStyle = `rgba(255,50,50,${a})`;
    ctx.fillRect(0, -W / 2, L, W);
    ctx.strokeStyle = `rgba(255,140,140,${Math.min(1, a * 2)})`;
    ctx.lineWidth = 2;
    ctx.strokeRect(0, -W / 2, L, W);
    ctx.restore();
  }

  // 第2フェーズの赤い光（移行の時は強く脈打つ）
  drawGlow(ctx, pulsing) {
    const p2 = CONFIG.enemies.boss.phase2;
    const k = pulsing ? 0.5 + 0.5 * Math.sin(this.clock * Math.PI * 2 * 3) : 0;
    const a = pulsing ? p2.glowAlpha * (0.4 + 0.6 * k) : p2.glowAlpha * 0.3;
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.fillStyle = `rgba(255,40,40,${a})`;
    ctx.beginPath();
    ctx.arc(0, 0, this.radius * 1.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

}

// 敵の出現と管理
// 今のステージの出現の設定: CONFIG.spawn を土台に、ステージの spawn で置き換えた分だけ変える
function spawnCfg() {
  const st = typeof game !== 'undefined' && game && game.stageId ? CONFIG.stages.find((x) => x.id === game.stageId) : null;
  return st && st.spawn ? { ...CONFIG.spawn, ...st.spawn } : CONFIG.spawn;
}

// 今のステージの敵の体力の倍率（書いていなければ 1）
function stageHpMul() {
  const st = typeof game !== 'undefined' && game && game.stageId ? CONFIG.stages.find((x) => x.id === game.stageId) : null;
  return (st && st.hpMul) || 1;
}

class EnemyManager {
  constructor() {
    this.list = [];
    this.timer = 0.5;       // 次に出現するまでの秒数
    this.kills = 0;
    this.bonusScore = 0;    // 特別なスコアの敵（タヌキなど）で、ふつうの撃破点（score.kill）より多くもらえた分
    this.captainDone = [];  // 出した隊長の時刻（同じ時刻に2回出さないため）
    this.bossSpawned = false;
    this.crowTimer = null;  // カラスの次の出現まで（3分になってから動き出す）
    this.dying = [];        // 倒れた敵（膨らんで消える途中）{ x, y, kind, radius, flip, t }
    this.log = [];          // 出現の記録（テスト用）
  }

  // 時刻 t での出現間隔（だんだん短くなる）
  spawnInterval(t) {
    const s = spawnCfg();
    const k = Math.min(t / s.rampSec, 1);
    return s.startInterval + (s.minInterval - s.startInterval) * k;
  }

  // 時刻 t での出現の種類を、重みで1つ選ぶ
  pickKind(t) {
    const table = spawnCfg().table;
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
    for (let i = 0; i < 24; i++) {
      const a = Math.random() * Math.PI * 2;
      const d = minD + Math.random() * (maxD - minD);
      const p = { x: player.x + Math.cos(a) * d, y: player.y + Math.sin(a) * d, radius };
      stage.clampToPlayable(p);
      // 壁際では、部屋の中へ戻した時に猫のすぐそばへ来ることがあるので、距離も確かめ直す
      if (Math.hypot(p.x - player.x, p.y - player.y) < minD) continue;
      if (!stage.overlapsObstacle(p)) return p;
    }
    // くじ運が悪くて決まらない時は、部屋を格子で調べて、必ず場所を決める（ボス・隊長が出ないことを防ぐ）
    // minD 以上離れた中で一番近い所。無ければ、一番遠い所
    const b = stage.bounds;
    let best = null;
    let bestScore = Infinity;
    for (let y = b.y0 + radius; y <= b.y1 - radius; y += 40) {
      for (let x = b.x0 + radius; x <= b.x1 - radius; x += 40) {
        const p = { x, y, radius };
        if (stage.overlapsObstacle(p)) continue;
        const d = Math.hypot(x - player.x, y - player.y);
        const score = d >= minD ? d : 1e6 - d;
        if (score < bestScore) { bestScore = score; best = p; }
      }
    }
    return best;
  }

  spawn(kind, player, stage, t) {
    const s = spawnCfg();
    const p = kind === 'boss'
      ? this.placeNear(player, stage, 500, 600, CONFIG.enemies.boss.radius)
      : this.placeNear(player, stage, s.minDist, s.maxDist, kind === 'crow' ? CONFIG.crow.radius : CONFIG.enemies[kind].radius);
    if (!p) return;
    const e = kind === 'boss' ? new Boss(p.x, p.y) : kind === 'crow' ? new Crow(p.x, p.y) : new Rat(p.x, p.y, kind);
    // ステージの難しさ（体力の倍率）。ボスにも掛かる。今までのステージは 1 なので変わらない
    const sm = stageHpMul();
    if (sm !== 1) {
      e.hp *= sm;
      e.maxHp *= sm;
    }
    // エンドレスでは、雑魚の体力が少しずつ上がる（素の数値は変えない。ボスは対象外）
    if (kind !== 'boss' && game.endless) {
      const m = endlessHpMul();
      e.hp *= m;
      e.maxHp *= m;
    }
    this.list.push(e);
    this.log.push({ t: +t.toFixed(2), kind });
  }

  update(dt, player, stage, game) {
    const t = game.time;
    const s = spawnCfg();

    // 通常の出現（時間で種類と間隔が変わる）。ステージ・イベントの倍率で速く減る
    this.timer -= dt * (game.spawnRate || 1);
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
    // カラス: 3分から、一定の間隔で1羽ずつ（同時に出る数は少なめ）
    const C = CONFIG.crow;
    if (t >= C.startSec) {
      if (this.crowTimer === null) this.crowTimer = 1;
      this.crowTimer -= dt;
      if (this.crowTimer <= 0) {
        this.crowTimer = C.spawnEverySec;
        if (this.list.filter((e) => e.kind === 'crow').length < C.maxAlive) this.spawn('crow', player, stage, t);
      }
    }
    if (!this.bossSpawned && t >= s.bossAt) {
      this.bossSpawned = true;
      this.spawn('boss', player, stage, t);
    }

    for (const e of this.list) {
      if (e.dead) continue;
      // ヒットストップ中は、動きも攻撃も止める（時間だけ減る）
      if (e.stopT > 0) { e.stopT -= dt; continue; }
      // またたび弾でうっとり止まっている間は、動きも攻撃もしない
      if (e.dazeT > 0) { e.dazeT = Math.max(0, e.dazeT - dt); continue; }
      // カラス: 影→急降下→跳ねる→飛び去る（急降下の着地で当たれば、ダメージ）
      if (e.kind === 'crow') {
        if (e.update(dt, player, stage)) player.hp -= CONFIG.crow.contactDamage;
        continue;
      }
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

    // 倒れた敵: おやつを落とし、数を数えて取り除く。破裂（膨らんで消える）を出す
    const alive = [];
    for (const e of this.list) {
      if (!e.dead) { alive.push(e); continue; }
      if (e.escaped) continue;   // 飛び去った敵は、倒していない（数えない・おやつも落とさない）
      this.kills += 1;
      const ec = CONFIG.enemies[e.kind];
      if (ec && ec.score) this.bonusScore += ec.score - CONFIG.score.kill;
      game.dropSnack(e);
      this.dying.push({ x: e.x, y: e.y, kind: e.kind, radius: e.radius, flip: player.x > e.x, t: 0 });
      Feedback.pop(e.x, e.y, e.radius);
      if (e.kind === 'captain' || e.kind === 'boss') Feedback.slow();   // 大物撃破だけスロー
      if (e.kind === 'boss') Feedback.zoomPunch(CONFIG.feedback.large.zoomSec, CONFIG.feedback.large.zoomAmt);   // ボス撃破は寄りも組にする
      if (e.kind === 'boss') game.bossDown = true;
    }
    this.list = alive;

    // 破裂の時間を進める（膨らむ・消える）
    for (const d of this.dying) d.t += dt;
    this.dying = this.dying.filter((d) => d.t < CONFIG.feedback.medium.popSec);
  }

  // 射程内で最も近い敵（なければ null）
  nearest(x, y, range) {
    let best = null;
    let bestD = range;
    for (const e of this.list) {
      if (e.dead || e.hidden) continue;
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
    for (const d of this.dying) this.drawDying(ctx, d);
  }

  // 倒れた敵: 少し膨らみながら薄くなって消える（絵は、生きている時と同じ絵）
  drawDying(ctx, d) {
    const G = CONFIG.feedback.medium;
    const p = d.t / G.popSec;                          // 0〜1
    const grow = 1 + (G.popScale - 1) * easeOut(p);    // 膨らむ
    // ネズミ系は CONFIG.enemies[kind].art の絵。カラスなど art の無い敵は、今までどおり丸で描く
    const ec = CONFIG.enemies[d.kind];
    const artKey = ec && ec.art;
    const img = d.kind === 'boss' ? ART.boss : ART.mouse[artKey];
    const anchor = d.kind === 'boss' ? ART_ANCHORS.boss : ART_ANCHORS.mouse[artKey];
    const size = d.kind === 'boss' ? d.radius * 2.3 : d.radius * 3.2;
    ctx.save();
    ctx.globalAlpha = 1 - p;
    ctx.translate(d.x, d.y);
    ctx.scale(grow, grow);
    if (!drawArt(ctx, img, 0, 0, size, anchor, { flip: d.flip && d.kind !== 'boss', filter: (ec && ec.tint) || null })) {
      ctx.fillStyle = '#9a8f9e';
      ctx.beginPath();
      ctx.arc(0, 0, d.radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}
