// ガトリング（連射の加速・オーバーヒート・自動ねらい）、毛玉（弾）、サブ武器3種
// 強化の効果は upgradeEffects() でまとめて計算する（取った回数 n から毎回求める）
function upgradeEffects(n) {
  const U = CONFIG.upgrades;
  const c = (id) => n[id] || 0;
  const P = permFx();   // 永続強化（買った分だけ上乗せ）
  return {
    rateAdd: c('rate') * U.rate.add,
    coolAfterAdd: c('cool') * U.cool.addSec,
    coolSubSec: c('cool') * U.cool.subSec,
    sizeMul: Math.pow(U.size.mul, c('size')) * (c('giant') ? U.giant.sizeMul : 1),
    dmgMul: (c('giant') ? U.giant.dmgMul : 1) * P.bullet * (1 + c('minorPow') * U.minorPow.add),
    bootsMul: (1 + c('boots') * U.boots.add) * P.boots * (1 + c('minorSpd') * U.minorSpd.add),
    magnet: CONFIG.player.magnetRange + c('magnet') * U.magnet.add + P.magnet,
    pierce: c('long') ? U.long.pierce : 0,
    chainMul: c('static') ? U.static.chainMul : 0,
    chainRange: U.static.chainRange,
  };
}

// 角度の差を −π〜π に収める
function wrapAngle(a) {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

// 手動ねらい（角度 manualAim）から、吸着先の敵の角度を返す。いなければ null
// 条件: 射程内・ねらいから ±coneDeg の中・その中で一番近い敵
function aimAssistAngle(origin, manualAim, enemies) {
  const A = CONFIG.gatling.aimAssist;
  const cone = (A.coneDeg * Math.PI) / 180;
  let best = null;
  let bestD = Infinity;
  for (const e of enemies) {
    if (e.dead || e.hidden) continue;
    const dx = e.x - origin.x;
    const dy = e.y - origin.y;
    const d = Math.hypot(dx, dy);
    if (d > CONFIG.gatling.range || d >= bestD) continue;
    const ang = Math.atan2(dy, dx);
    if (Math.abs(wrapAngle(ang - manualAim)) > cone) continue;
    best = ang;
    bestD = d;
  }
  return best;
}

class Gatling {
  // n: 強化の取った回数（player.up.n と同じオブジェクトを共有する）
  constructor(n = {}) {
    this.n = n;
    this.spin = 0;          // 回転の強さ 0〜1（連射の速さを決める）
    this.atMaxTime = 0;     // 最大回転のまま撃ち続けた秒数（オーバーヒート判定用）
    this.overheated = false;
    this.overheatLeft = 0;  // オーバーヒート残り秒数
    this.overheatTotal = 0; // そのオーバーヒートの全体の秒数（撃ち直しの割合に使う）
    this.overheatCount = 0; // オーバーヒートした回数
    this.shotAcc = 0;       // 次の1発までの溜まり（1で1発）
    this.aim = -Math.PI / 2;
    this.barrelAngle = 0;   // 銃身の回転の見た目用
    this.firing = false;
    this.hasTarget = false; // 射程内に敵がいるか（猫の向きを決める）
    this.manual = false;    // 手動ねらい中か
    this.assistTo = null;   // 手動ねらいの吸着先の角度（吸着先がいなければ null）。main.js が毎フレーム決める
    this.shots = 0;         // 撃った総数（テスト・HUD用）
    this.soundCd = 0;       // 発射音の間引き（音を出す側で使う）
  }

  // 今の連射レート（発/秒）
  rate() {
    const c = CONFIG.gatling;
    const fx = upgradeEffects(this.n);
    return c.startRate + (c.maxRate + fx.rateAdd - c.startRate) * this.spin;
  }

  // 今回の強化を反映した、オーバーヒートまでの秒数と冷却の秒数
  overheatAfter() {
    return CONFIG.gatling.overheatAfterSec + upgradeEffects(this.n).coolAfterAdd;
  }
  overheatLength() {
    const fx = upgradeEffects(this.n);
    return Math.max(CONFIG.upgrades.cool.minOverheatSec, CONFIG.gatling.overheatSec - fx.coolSubSec) * permFx().cool;
  }

  // target: 最寄りの敵（なければ null）。origin: 猫の位置。bullets: 毛玉の配列
  // trigger: 射撃ボタンを押しているか（長押しの間だけ撃つ。狙いは押していなくても合わせる）
  // manualAim: 手動ねらいの角度（ラジアン）。null なら自動ねらい（一番近い敵）
  // resumeLeft: オーバーヒート中でも、残り冷却の割合（0〜1）がこれ以下になったら撃ち直す（0 = 冷え切ってから。完全自動だけ使う）
  update(dt, target, origin, bullets, trigger = true, manualAim = null, resumeLeft = 0) {
    const c = CONFIG.gatling;
    this.manual = manualAim !== null;
    this.hasTarget = !!target || this.manual;
    if (this.manual) {
      this.aim = manualAim;                 // 手動ねらいを優先する
    } else if (target) {
      this.aim = Math.atan2(target.y - origin.y, target.x - origin.x);
    }
    this.barrelAngle += this.rate() * dt * 0.5;
    this.soundCd = Math.max(0, this.soundCd - dt);

    if (this.overheated) {
      // オーバーヒート中: 撃てない。回転は0へ戻っていく（舌を出す時間）
      this.firing = false;
      this.overheatLeft -= dt;
      this.spin = Math.max(0, this.spin - dt / c.spinDownSec);
      if (this.overheatLeft <= 0 || this.overheatLeft <= resumeLeft * this.overheatTotal) this.overheated = false;
      return;
    }

    this.firing = (!!target || this.manual) && trigger;   // 敵がいるか、手動でねらっていれば撃てる
    if (this.firing) {
      this.spin = Math.min(1, this.spin + dt / c.rampSec);
      if (this.spin >= 1 - 1e-9) this.atMaxTime += dt;
      if (this.atMaxTime >= this.overheatAfter()) {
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
    this.overheatLeft = this.overheatLength();
    this.overheatTotal = this.overheatLeft;
    this.overheatCount += 1;
    this.atMaxTime = 0;
    this.shotAcc = 0;
    this.firing = false;
  }

  fire(origin, bullets) {
    // 毛玉は絵の銃口から出る（猫の絵を持たない origin のときは中心から40pxに出す）
    const m = origin.muzzlePos
      ? origin.muzzlePos()
      : { x: origin.x + Math.cos(this.aim) * 40, y: origin.y + Math.sin(this.aim) * 40 };
    // 手動ねらいで吸着先がいれば、弾の向きをそっと寄せる（いなければ、ねらいの方向へまっすぐ）
    let angle = this.aim;
    if (this.manual && this.assistTo !== null) {
      angle = this.aim + wrapAngle(this.assistTo - this.aim) * CONFIG.gatling.aimAssist.strength;
    }
    bullets.push(new Bullet(m.x, m.y, angle, upgradeEffects(this.n)));
    this.shots += 1;
  }

  // 移動速度の倍率（状態ごと）。クーリング中は一定の倍率（熱が下がり切るまで）。
  // 発射中は撃っている間ずっと遅い。撃ち止めると、回転が戻るのと一緒に通常へ戻る
  speedFactor() {
    const c = CONFIG.gatling;
    if (this.overheated) return c.coolSpeedMul;
    const level = this.firing ? 1 : this.spin;
    return 1 - (1 - c.firingSpeedMul) * level;
  }
}

// 毛玉（弾）: 直進し、敵・家具・壁に当たると消える（派生の効果つき）
class Bullet {
  constructor(x, y, angle, fx = upgradeEffects({})) {
    this.x = x;
    this.y = y;
    this.vx = Math.cos(angle) * CONFIG.bullet.speed;
    this.vy = Math.sin(angle) * CONFIG.bullet.speed;
    this.life = CONFIG.bullet.life;
    this.radius = CONFIG.bullet.radius * fx.sizeMul;
    this.damage = CONFIG.bullet.damage * fx.dmgMul;
    this.pierceLeft = fx.pierce;   // あと何体すり抜けられるか
    this.chainMul = fx.chainMul;   // 近くの敵への連鎖ダメージ（0なら無し）
    this.chainRange = fx.chainRange;
    this.hit = new Set();
    this.spin = Math.random() * Math.PI * 2; // 見た目の向きをばらつかせる
    this.trail = [];         // 残像用の過去の位置（見た目だけ）
    this.stopT = 0;          // ヒットストップ（大物に当たった時の凍結）の残り時間
    this.dead = false;
  }

  // 家具の中にいるか
  insideObstacle(stage) {
    for (const r of stage.obstacles) {
      if (r.shape === 'circle') {
        if (Math.hypot(this.x - r.cx, this.y - r.cy) < r.r) return true;
      } else if (this.x > r.x && this.x < r.x + r.w && this.y > r.y && this.y < r.y + r.h) {
        return true;
      }
    }
    return false;
  }

  update(dt, stage, enemies) {
    if (this.stopT > 0) { this.stopT -= dt; return; }   // ヒットストップ中は止まる
    // 残像（軌跡）用に、動く前の位置を覚えておく（見た目だけに使う）
    this.trail.push({ x: this.x, y: this.y });
    if (this.trail.length > CONFIG.feedback.small.trailPoints) this.trail.shift();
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

    for (const e of enemies.list) {
      if (e.dead || e.hidden || this.hit.has(e)) continue;
      const d = Math.hypot(e.x - this.x, e.y - this.y);
      if (d < e.radius + this.radius) {
        this.hit.add(e);
        const sp = Math.hypot(this.vx, this.vy) || 1;
        e.takeDamage(this.damage, this.vx / sp, this.vy / sp);   // 向きは毛玉の飛ぶ向き（ノックバック用）
        // 隊長・ボスに当たった時だけ、当たった両者を一瞬凍結（ヒットストップ）
        if (e.kind === 'captain' || e.kind === 'boss') {
          const s = CONFIG.feedback.large.hitStopMs / 1000;
          this.stopT = s;
          e.stopT = Math.max(e.stopT || 0, s);
        }
        if (this.chainMul > 0) this.chain(e, enemies);
        if (this.pierceLeft > 0) {
          this.pierceLeft -= 1;   // すり抜けて、弾は残る
          continue;
        }
        this.dead = true;
        return;
      }
    }
  }

  // 静電気: 当たった敵の近くの別の敵にも、弱めのダメージ
  chain(from, enemies) {
    let best = null;
    let bestD = this.chainRange;
    for (const e of enemies.list) {
      if (e.dead || e.hidden || e === from || this.hit.has(e)) continue;
      const d = Math.hypot(e.x - from.x, e.y - from.y);
      if (d <= bestD) { bestD = d; best = e; }
    }
    if (best) {
      this.hit.add(best);
      best.takeDamage(this.damage * this.chainMul);
      best.zapFlash = 0.1;
    }
  }

  draw(ctx) {
    const col = this.chainMul > 0 ? '#7fd3ff' : '#d98a3d';
    // 残像: 後ろへいくほど薄い細い線（連射の速さが見えるように、控えめに）
    if (this.trail.length > 0) {
      const G = CONFIG.feedback.small;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = col;
      ctx.lineWidth = this.radius * 0.9;
      const pts = [...this.trail, { x: this.x, y: this.y }];
      for (let i = 1; i < pts.length; i++) {
        const a = G.trailAlpha * (i / (pts.length - 1));   // 新しいほど濃い
        ctx.globalAlpha = a;
        ctx.beginPath();
        ctx.moveTo(pts[i - 1].x, pts[i - 1].y);
        ctx.lineTo(pts[i].x, pts[i].y);
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.rotate(this.spin);
    // 絵（毛糸の玉）が読めていれば、絵で描く（玉の見える大きさが、今の丸と同じになるように 2.2倍）
    if (drawArt(ctx, ART.bullet, 0, 0, this.radius * 2.2, ART_ANCHORS.bullet)) {
      ctx.restore();
      return;
    }
    // 毛玉（毛糸のまり）: 茶色の丸に毛の筋
    ctx.fillStyle = col;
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

// サブ武器の管理（最大は CONFIG.upgrades.subMax 個）。またたび弾・レーザーポインター・猫じゃらし旋回
// subs: [{ type: 'matatabi'|'laser'|'nekojarashi', lv }]
// サブ武器の段階の上限（またたび弾は5段階。他は従来の上限）
function subMaxLv(type) {
  return type === 'tabi' ? CONFIG.sub.tabi.maxLv : CONFIG.upgrades.subLvMax;
}

// またたび弾（新）: 一番近い敵へふらふら寄っていく。当たると小ダメージ＋敵がうっとり止まる
class TabiBullet {
  constructor(x, y, target, lv) {
    const S = CONFIG.sub.tabi;
    this.x = x;
    this.y = y;
    this.target = target;
    this.ang = Math.atan2(target.y - y, target.x - x);   // 最初は敵の方へ向けて撃つ
    this.age = Math.random() * 10;                       // ふらふらの位相（見た目と動きに使う）
    this.radius = S.radius;
    this.damage = S.damage * (1 + S.dmgPerLv * (lv - 1));
    this.stunSec = S.stunSec * (1 + S.stunPerLv * (lv - 1));
    this.life = S.life;
    this.trail = [];
    this.dead = false;
  }

  update(dt, enemies) {
    const S = CONFIG.sub.tabi;
    this.age += dt;
    this.life -= dt;
    if (this.life <= 0) { this.dead = true; return; }
    // target が消えたら、今いる場所の近くで次の敵を探す
    if (!this.target || this.target.dead || this.target.hidden) {
      this.target = enemies.nearest(this.x, this.y, S.range * 1.5);
    }
    // 敵の方へ、少しずつ向きを変える。ふらふら（左右に揺れる）
    if (this.target) {
      const want = Math.atan2(this.target.y - this.y, this.target.x - this.x);
      const diff = wrapAngle(want - this.ang);
      const maxTurn = S.turn * dt;
      this.ang += Math.max(-maxTurn, Math.min(maxTurn, diff));
    }
    this.ang += Math.sin(this.age * 9) * S.wobble * dt;
    this.trail.push({ x: this.x, y: this.y });
    if (this.trail.length > 6) this.trail.shift();
    this.x += Math.cos(this.ang) * S.speed * dt;
    this.y += Math.sin(this.ang) * S.speed * dt;
    // 当たり判定: 通った敵に当たる（影の間・高い所のカラスは除く）
    for (const e of enemies.list) {
      if (e.dead || e.hidden) continue;
      if (Math.hypot(e.x - this.x, e.y - this.y) < e.radius + this.radius) {
        e.takeDamage(this.damage);
        // うっとり: 動きも攻撃も止まる（大ネズミ隊長・ボスは、ふらつかない＝対象外）
        if (e.kind !== 'boss' && e.kind !== 'captain') e.dazeT = Math.max(e.dazeT, this.stunSec);
        this.dead = true;
        return;
      }
    }
  }

  draw(ctx) {
    // 絵（差し替え用）が読めていれば、絵で描く
    if (ART.tabi && ART.tabi.complete && ART.tabi.naturalWidth) {
      ctx.save();
      ctx.translate(this.x, this.y);
      ctx.rotate(this.ang);
      drawArt(ctx, ART.tabi, 0, 0, this.radius * 3, ART_ANCHORS.tabi);
      ctx.restore();
      return;
    }
    // コード描画: 緑の玉（またたびの葉の色）と、ふらふらの残像
    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 1; i < this.trail.length; i++) {
      ctx.strokeStyle = `rgba(140,220,90,${0.08 + 0.12 * (i / this.trail.length)})`;
      ctx.lineWidth = this.radius;
      ctx.beginPath();
      ctx.moveTo(this.trail[i - 1].x, this.trail[i - 1].y);
      ctx.lineTo(this.trail[i].x, this.trail[i].y);
      ctx.stroke();
    }
    ctx.translate(this.x, this.y);
    ctx.fillStyle = '#7ed957';
    ctx.beginPath();
    ctx.arc(0, 0, this.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e9ffd1';
    ctx.beginPath();
    ctx.arc(-this.radius * 0.3, -this.radius * 0.3, this.radius * 0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

class SubWeapons {
  constructor() {
    this.tabis = [];         // 飛んでいるまたたび弾
    this.list = [];          // 持っているサブ武器
    this.timers = {};        // 種類ごとの次の発動までの秒数
    this.decoys = [];        // レーザーポインターのおとり { x, y, life }
    this.fx = [];            // 見た目用の効果（爆発の輪など）
    this.featherAngle = 0;   // 猫じゃらしの回転角
  }

  get(type) {
    return this.list.find((s) => s.type === type) || null;
  }

  // 強化で増やす。新しい武器なら枠（最大 subMax 個）を使う
  add(type) {
    const have = this.get(type);
    if (have) {
      have.lv = Math.min(have.lv + 1, subMaxLv(type));
    } else {
      this.list.push({ type, lv: 1 });
      this.timers[type] = 0.5; // 取った直後は少し待ってから発動
    }
  }

  canAdd(type) {
    const have = this.get(type);
    if (have) return have.lv < subMaxLv(type);
    return this.list.length < CONFIG.upgrades.subMax;
  }

  // 敵の目標: おとりの近くの敵は、猫ではなくおとりへ向かう
  goalFor(enemy, player) {
    for (const d of this.decoys) {
      if (Math.hypot(enemy.x - d.x, enemy.y - d.y) < CONFIG.sub.laser.lure) return d;
    }
    return player;
  }

  update(dt, player, enemies, stage) {
    const S = CONFIG.sub;
    this.featherAngle += dt * S.nekojarashi.speed;
    for (const d of this.decoys) d.life -= dt;
    this.decoys = this.decoys.filter((d) => d.life > 0);
    for (const f of this.fx) f.t += dt;
    this.fx = this.fx.filter((f) => f.t < f.max);

    for (const s of this.list) {
      if (s.type === 'matatabi') {
        this.timers.matatabi -= dt;
        if (this.timers.matatabi <= 0) {
          this.timers.matatabi = S.matatabi.cd * Math.pow(0.9, s.lv - 1);
          this.matatabi(s.lv, player, enemies);
        }
      } else if (s.type === 'laser') {
        this.timers.laser -= dt;
        if (this.timers.laser <= 0) {
          this.timers.laser = S.laser.cd;
          this.laser(s.lv, player, stage);
        }
      } else if (s.type === 'nekojarashi') {
        this.nekojarashi(s.lv, player, enemies);
      } else if (s.type === 'tabi') {
        // またたび弾: 一定間隔で、一番近い敵へ向けて発射（段階ごとに間隔が短くなる）
        this.timers.tabi -= dt;
        if (this.timers.tabi <= 0) {
          const S = CONFIG.sub.tabi;
          this.timers.tabi = S.cd * Math.pow(S.cdPerLv, s.lv - 1);
          const t = enemies.nearest(player.x, player.y, S.range);
          if (t) this.tabis.push(new TabiBullet(player.x, player.y, t, s.lv));
        }
      }
    }
    for (const b of this.tabis) b.update(dt, enemies);
    this.tabis = this.tabis.filter((b) => !b.dead);
  }

  // またたび弾: 最寄りの敵の足元で小爆発。範囲の敵を中心へ引き寄せる
  matatabi(lv, player, enemies) {
    const S = CONFIG.sub.matatabi;
    const t = enemies.nearest(player.x, player.y, S.range);
    if (!t) return;
    const dmg = S.damage * (1 + S.perLvDamage * (lv - 1));
    for (const e of enemies.list) {
      if (e.dead || e.hidden) continue;
      const d = Math.hypot(e.x - t.x, e.y - t.y);
      if (d < S.radius + e.radius) e.takeDamage(dmg);
      else if (d < S.pullRadius) {
        // 引き寄せ（少しずつ中心へ）
        e.x += (t.x - e.x) / d * S.pull * 0.3;
        e.y += (t.y - e.y) / d * S.pull * 0.3;
      }
    }
    this.fx.push({ type: 'boom', x: t.x, y: t.y, t: 0, max: 0.4, r: S.radius });
  }

  // レーザーポインター: 猫の近くにおとりを出す（敵がそちらへ向かう）
  laser(lv, player, stage) {
    const S = CONFIG.sub.laser;
    const a = Math.random() * Math.PI * 2;
    const x = Math.min(Math.max(player.x + Math.cos(a) * S.reach, stage.wall), stage.w - stage.wall);
    const y = Math.min(Math.max(player.y + Math.sin(a) * S.reach, stage.wall), stage.h - stage.wall);
    this.decoys.push({ x, y, life: S.life + S.lifePerLv * (lv - 1) });
  }

  // 猫じゃらし旋回: 猫の周りを回る羽根が触れた敵にダメージ（Lvで羽根が増える）
  nekojarashi(lv, player, enemies) {
    const S = CONFIG.sub.nekojarashi;
    for (const f of this.feathers(lv, player)) {
      for (const e of enemies.list) {
        if (e.dead || e.hidden) continue;
        if ((e.featherCd || 0) > 0) continue;
        if (Math.hypot(e.x - f.x, e.y - f.y) < S.size + e.radius) {
          e.takeDamage(S.damage);
          e.featherCd = S.hitCd;
        }
      }
    }
  }

  feathers(lv, player) {
    const S = CONFIG.sub.nekojarashi;
    const out = [];
    for (let i = 0; i < lv; i++) {
      const a = this.featherAngle + i * Math.PI * 2 / lv;
      out.push({ x: player.x + Math.cos(a) * S.radius, y: player.y + Math.sin(a) * S.radius, a });
    }
    return out;
  }

  draw(ctx, player) {
    for (const b of this.tabis) b.draw(ctx);
    // おとり（レーザーの点）
    for (const d of this.decoys) {
      const blink = 0.6 + 0.4 * Math.sin(d.life * 20);
      ctx.fillStyle = `rgba(255,40,40,${blink})`;
      ctx.beginPath();
      ctx.arc(d.x, d.y, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = `rgba(255,40,40,${0.3 * blink})`;
      ctx.beginPath();
      ctx.arc(d.x, d.y, 18, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 爆発の輪
    for (const f of this.fx) {
      if (f.type !== 'boom') continue;
      const k = f.t / f.max;
      ctx.strokeStyle = `rgba(255,190,80,${1 - k})`;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r * (0.4 + 0.6 * k), 0, Math.PI * 2);
      ctx.stroke();
    }

    // 猫じゃらしの羽根
    const nk = this.get('nekojarashi');
    if (nk) {
      for (const f of this.feathers(nk.lv, player)) {
        ctx.strokeStyle = '#f5e6c8';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(player.x, player.y);
        ctx.lineTo(f.x, f.y);
        ctx.stroke();
        ctx.fillStyle = '#e8775a';
        ctx.beginPath();
        ctx.arc(f.x, f.y, 9, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}
