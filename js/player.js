// プレイヤー（ガトリングを首から下げたマンチカン）
// 絵は横向き（左向きが正）。狙い（なければ移動）の左右で反転させ、回転はさせない。
// 絵の切り替え:
//   止まっている → base（立ち絵）
//   移動中 → walk-1〜8 をループ（対角の足を交互に出す小走り。50ms/コマが基準。移動の速さに連動）
//   撃っている間 → walkf-1〜8（口を開けて威嚇する歩行コマ。歩行と同じ番号・同じタイミング。足元・銃口は前のまま）
//                  止まって撃っているときは、4本の足が着いたコマで止める
//   被ダメ直後（hurtSec の間）→ walkh-1〜8（やられ顔）。歩行と同じ番号。オーバーヒート中は出さない
//   オーバーヒート中・止まっている → overheat（座り絵）
//   オーバーヒート中・移動中 → tired（walktired-1〜8。ヘトヘト歩行。通常歩行より遅めに）
// 威嚇版は通常版と同じ大きさ・接地点・銃口の位置。player-firing.png は使わない（ファイルは残してある）
const PLAYER_IMAGES = {
  base: loadImage('assets/player-base.png'),
  overheat: loadImage('assets/player-overheat.png'),
};
const WALK_IMAGES = [];
const WALKF_IMAGES = [];   // 撃っている間の威嚇版（walkf-1〜8）
const WALKH_IMAGES = [];   // 被ダメ直後のやられ顔（walkh-1〜8）
const WALKT_IMAGES = [];   // オーバーヒート中の移動のヘトヘト歩行（walktired-1〜8）
for (let i = 1; i <= CONFIG.player.sprite.walkFrames; i++) {
  WALK_IMAGES.push(loadImage(`assets/walk-${i}.png`));
  WALKF_IMAGES.push(loadImage(`assets/walkf-${i}.png`));
  WALKH_IMAGES.push(loadImage(`assets/walkh-${i}.png`));
  WALKT_IMAGES.push(loadImage(`assets/walktired-${i}.png`));
}

const DOWN_IMAGES = [];    // やられ（倒れる）6コマ（down-1〜6）
for (let i = 1; i <= CONFIG.player.sprite.down.frames; i++) {
  DOWN_IMAGES.push(loadImage(`assets/down-${i}.png`));
}

// やられの今のコマ番号（経過 t 秒）。全部終わったら最後の静止コマ
function downFrameAt(t) {
  const D = CONFIG.player.sprite.down;
  let acc = 0;
  for (let i = 0; i < D.sec.length; i++) {
    acc += D.sec[i] / 1000;
    if (t < acc) return i;
  }
  return D.sec.length - 1;
}

// やられアニメの全長（秒）
function downTotalSec() {
  return CONFIG.player.sprite.down.sec.reduce((a, b) => a + b, 0) / 1000;
}

function loadImage(src) {
  const img = new Image();
  img.src = src;
  return img;
}

class Player {
  constructor(x, y) {
    this.x = x;
    this.y = y;
    this.radius = CONFIG.player.radius;
    this.hp = CONFIG.player.hp;
    this.downT = null;      // やられアニメの経過時間（null = 倒れていない）
    this.maxHp = CONFIG.player.hp;
    this.faceRight = false;     // 絵の向き。false は左向き（絵の元の向き）
    this.walkT = 0;             // 歩行コマ送りの時間（秒）
    this.moving = false;
    this.wasMoving = false;     // 前の時間に動いていたか（止まった瞬間を見つけて沈ませる）
    this.sinkT = 0;             // 止まった時の沈みの残り時間
    this.turnT = 0;             // 方向転換（縮んでから反転）の残り時間
    this.turnTo = false;        // 転換の先の向き
    this.turnFlipped = false;   // 転換の途中で、もう反転したか
    this.idleT = 0;             // 呼吸の時計（止まっている時だけ見た目に使う）
    this.hurtLeft = 0;          // やられ顔の残り時間（秒）
    this.gatling = new Gatling(); // main.js で強化の数を共有させる
    this.fx = new MuzzleFx();     // 銃口フラッシュ・硝煙
  }

  // 移動速度の倍率: 回転が上がっていると遅くなる。肉球ブーツで速くなる
  speedFactor() {
    return this.gatling.speedFactor() * upgradeEffects(this.gatling.n).bootsMul;
  }

  // 実効の移動速度（px/s）
  speed() {
    return CONFIG.player.standardSpeed * CONFIG.player.legMultiplier * this.speedFactor();
  }

  // 今の絵の状態
  // 被ダメを受けた: やられ顔の時間を入れ直す（連続で当たると、そのたびに延びる）
  hurt() {
    this.hurtLeft = CONFIG.player.sprite.hurtSec;
  }

  state() {
    if (this.downT !== null) return 'down';
    if (this.gatling.overheated) return this.moving ? 'tired' : 'overheat';   // 動いている間はヘトヘト歩行、止まったら座り絵
    if (this.hurtLeft > 0) return 'hurt';
    if (this.gatling.firing) return 'threat';
    if (this.moving) return 'walk';
    return 'base';
  }

  // 歩行サイクルの今のコマ番号（0〜walkFrames-1）。止まっている間は、足が全部着いたコマのまま変わらない
  frameIndex() {
    const s = CONFIG.player.sprite;
    const i = Math.floor(this.walkT * s.walkFps) % s.walkFrames;
    if (this.moving) return i;
    return s.stillFrames[i < s.walkFrames / 2 ? 0 : 1];
  }

  // 状態に合う絵の情報（画像・足元の位置・大きさの比・銃口の位置）
  spriteInfo() {
    const s = CONFIG.player.sprite;
    const st = this.state();
    if (st === 'hurt') {
      const idx = this.frameIndex();
      return { img: WALKH_IMAGES[idx], feet: s.fireFeet, scale: s.walkScale, muzzle: s.muzzle.hurt[idx] };
    }
    if (st === 'threat') {
      const idx = this.frameIndex();
      return { img: WALKF_IMAGES[idx], feet: s.fireFeet, scale: s.walkScale, muzzle: s.muzzle.fire[idx] };
    }
    if (st === 'tired') {
      // ヘトヘト歩行: 歩行と同じ足元・大きさ。コマ送りは通常歩行より遅め（tiredFpsMul）
      const idx = Math.floor(this.walkT * CONFIG.player.sprite.walkFps * s.tiredFpsMul) % s.walkFrames;
      return { img: WALKT_IMAGES[idx], feet: s.walkFeet, scale: s.walkScale, muzzle: s.muzzle.walk[idx] };
    }
    if (st === 'walk') {
      const idx = this.frameIndex();
      return { img: WALK_IMAGES[idx], feet: s.walkFeet, scale: s.walkScale, muzzle: s.muzzle.walk[idx] };
    }
    if (st === 'down') {
      const D = s.down;
      const idx = downFrameAt(this.downT);
      return { img: DOWN_IMAGES[idx], feet: { x: D.feetX, y: D.feetY[idx] }, scale: 1, muzzle: s.muzzle.normal };
    }
    if (st === 'overheat') {
      return { img: PLAYER_IMAGES.overheat, feet: s.feet, scale: 1, muzzle: s.muzzle.overheat };
    }
    return { img: PLAYER_IMAGES.base, feet: s.feet, scale: 1, muzzle: s.muzzle.normal };
  }

  // 絵の座標 → 世界の座標（足元を基準に、体の中心から footOffset だけ下）
  imageToWorld(ix, iy, info) {
    const s = CONFIG.player.sprite;
    const k = s.size / s.imageSize * info.scale;
    let dx = (ix - info.feet.x) * k;
    const dy = (iy - info.feet.y) * k + s.footOffset * (s.size / s.imageSize);
    if (this.faceRight) dx = -dx;
    return { x: this.x + dx, y: this.y + dy };
  }

  // 銃口の位置（ワールド座標）。毛玉・フラッシュ・硝煙はここから出る（歩行コマごとに違う）
  muzzlePos() {
    const info = this.spriteInfo();
    return this.imageToWorld(info.muzzle.x, info.muzzle.y, info);
  }

  // move: { x, y } 入力方向（-1〜1、斜めは長さ1以下）
  update(dt, move, stage) {
    const A = CONFIG.player.sprite.anim;
    this.hurtLeft = Math.max(0, this.hurtLeft - dt);
    this.idleT += dt;
    // 向き（希望）: 狙っているときは狙いの左右、狙いがなければ移動の左右
    let want = this.faceRight;
    if (this.gatling.hasTarget) want = Math.cos(this.gatling.aim) >= 0;
    else if (move.x !== 0) want = move.x > 0;
    // 方向転換: 一瞬縮んでから反転する（縮みきったところで向きを変える）
    if (this.turnT > 0) {
      this.turnT = Math.max(0, this.turnT - dt);
      if (!this.turnFlipped && this.turnT <= A.turnSec * 0.5) {
        this.faceRight = this.turnTo;
        this.turnFlipped = true;
      }
    } else if (want !== this.faceRight) {
      this.turnTo = want;
      this.turnT = A.turnSec;
      this.turnFlipped = false;
    }

    this.moving = move.x !== 0 || move.y !== 0;
    if (this.wasMoving && !this.moving) this.sinkT = A.sinkSec;   // 止まった瞬間に沈む
    this.wasMoving = this.moving;
    this.sinkT = Math.max(0, this.sinkT - dt);
    if (this.moving) {
      const v = this.speed();
      // 歩行コマ送り: 移動の速さに合わせて進む（速いほどコマも速い。足が滑って見えない）
      const ref = CONFIG.player.standardSpeed * CONFIG.player.legMultiplier;
      const rate = Math.min(A.rateMax, Math.max(A.rateMin, v / ref));
      this.walkT += dt * rate;

      // 軸ごとに動かして壁・家具に当たったら押し出す（すり抜け防止）
      this.x += move.x * v * dt;
      stage.clampToPlayable(this);
      stage.pushOutOfObstacles(this);
      this.y += move.y * v * dt;
      stage.clampToPlayable(this);
      stage.pushOutOfObstacles(this);
    }
  }

  // 絵の伸び縮み（足元を支点にする。拡大・縮小だけ）。走り・止まる・方向転換・呼吸を足し合わせる
  bodyScale() {
    const A = CONFIG.player.sprite.anim;
    const st = this.state();
    let sx = 1;
    let sy = 1;
    // 走り: 1歩ごとに、接地でつぶれて、宙でのびる
    if (this.moving && (st === 'walk' || st === 'threat')) {
      const S = CONFIG.player.sprite;
      // 1周（8コマ）で2歩。絵の体の上下（1・5コマ目が低い）とそろえる
      const s2 = -Math.cos(this.walkT * S.walkFps / S.walkFrames * Math.PI * 4);   // -1（接地）〜1（宙）
      sy *= 1 + A.bounceAmp * s2;
      sx *= 1 - A.bounceAmp * 0.6 * s2;
    }
    // 止まる: 少し沈んで戻る
    if (this.sinkT > 0) {
      const p = this.sinkT / A.sinkSec;
      const sink = A.sinkAmp * Math.sin(Math.PI * (1 - p));
      sy *= 1 - sink;
      sx *= 1 + sink * 0.5;
    }
    // 方向転換: 縮んでから反転（反転は途中で行う）
    if (this.turnT > 0) {
      const p = 1 - this.turnT / A.turnSec;
      const k = A.turnAmp * Math.sin(Math.PI * p);
      sx *= 1 - k;
      sy *= 1 + k * 0.2;
    }
    // 止まっている時の呼吸（ごく小さく）
    if (!this.moving && st === 'base') {
      const br = Math.sin(this.idleT * Math.PI * 2 / A.breathSec);
      sy *= 1 + A.breathAmp * br;
      sx *= 1 - A.breathAmp * 0.5 * br;
    }
    return { sx, sy };
  }

  draw(ctx) {
    const s = CONFIG.player.sprite;
    const info = this.spriteInfo();
    const k = s.size / s.imageSize * info.scale;

    // 影（足元）
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(this.x + 4, this.y + 24, 40, 11, 0, 0, Math.PI * 2);
    ctx.fill();

    if (!info.img.complete || info.img.naturalWidth === 0) {
      // 画像が読めなかったときの代わり（当たり判定の円だけ見せる）
      ctx.fillStyle = '#e8a040';
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
      ctx.fill();
      return;
    }

    // 足元の点（世界の (x, y + footOffset)）を支点に、伸び縮みさせて描く。右向きは左右反転（回転はしない）
    const { sx, sy } = this.bodyScale();
    const footY = this.y + s.footOffset * (s.size / s.imageSize);
    ctx.save();
    ctx.translate(this.x, footY);
    ctx.scale((this.faceRight ? -1 : 1) * sx, sy);
    const top = -info.feet.y * k;
    const left = -info.feet.x * k;
    ctx.drawImage(info.img, left, top, s.imageSize * k, s.imageSize * k);
    ctx.restore();
  }
}

// 銃口フラッシュ（撃った瞬間に光る）と硝煙（銃口から出て流れ、消える）
// 連射が速いほど硝煙の数と速さが増える。オーバーヒート中は出さない（白い湯気だけ出す）
class MuzzleFx {
  constructor() {
    this.flashT = 0;    // フラッシュの残り時間
    this.flashAim = 0;  // フラッシュの向き（撃った方向）
    this.puffs = [];    // 硝煙の粒
    this.emitAcc = 0;   // 硝煙を出す溜まり（1で1個）
  }

  clear() {
    this.flashT = 0;
    this.puffs = [];
    this.emitAcc = 0;
  }

  // newShots: この時間の中で撃った発数（0なら撃っていない）
  update(dt, player, newShots) {
    const g = player.gatling;
    const f = CONFIG.fx;
    if (g.overheated) { this.clear(); return; }

    this.flashT = Math.max(0, this.flashT - dt);
    if (newShots > 0) {
      this.flashT = f.flashSec;
      this.flashAim = g.aim;
    }

    if (g.firing) {
      this.emitAcc += dt * (f.smokeBase + f.smokePerRate * g.rate());
      const m = player.muzzlePos();
      while (this.emitAcc >= 1) {
        this.emitAcc -= 1;
        // 硝煙は撃った向きの後ろ側へ、少しばらつかせて流す
        const ang = g.aim + Math.PI + (Math.random() - 0.5) * 1.2;
        const sp = f.smokeSpeed + f.smokeSpeedPerRate * g.rate();
        this.puffs.push({
          x: m.x, y: m.y,
          vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp,
          t: 0,
          life: f.smokeLife * (0.8 + Math.random() * 0.4),
          size: f.smokeSize * (0.8 + Math.random() * 0.4),
        });
      }
    } else {
      this.emitAcc = 0;
    }

    // 硝煙の粒: 流れながら少しずつ止まり、大きくなって消える
    for (const p of this.puffs) {
      p.t += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const drag = Math.max(0, 1 - 2.5 * dt);
      p.vx *= drag;
      p.vy *= drag;
    }
    this.puffs = this.puffs.filter((p) => p.t < p.life);
  }

  // 猫の絵の後に描く（ワールド座標）。回転はさせず、点の位置を計算して線で描く
  draw(ctx, player) {
    const f = CONFIG.fx;
    for (const p of this.puffs) {
      const a = 1 - p.t / p.life;
      const r = p.size * (1 + 1.2 * (p.t / p.life));
      ctx.fillStyle = `rgba(235,235,240,${(0.75 * a).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    if (this.flashT > 0) {
      const m = player.muzzlePos();
      const a = this.flashT / f.flashSec;   // 1 → 0 で消える
      const len = f.flashSize * (0.6 + 0.4 * a);
      const c = Math.cos(this.flashAim);
      const s = Math.sin(this.flashAim);
      const side = len * 0.28;
      // 先の尖った光（外側の光・中の白い芯）
      const shape = (L, W, color) => {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(m.x + c * L, m.y + s * L);
        ctx.lineTo(m.x - s * W, m.y + c * W);
        ctx.lineTo(m.x - c * L * 0.4, m.y - s * L * 0.4);
        ctx.lineTo(m.x + s * W, m.y - c * W);
        ctx.closePath();
        ctx.fill();
      };
      shape(len, side, `rgba(255,200,80,${a.toFixed(3)})`);
      shape(len * 0.6, side * 0.5, `rgba(255,255,255,${a.toFixed(3)})`);
    }
  }
}
