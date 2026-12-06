// プレイヤー（ガトリングを首から下げたマンチカン）
// 絵は横向き（左向きが正）。狙い（なければ移動）の左右で反転させ、回転はさせない。
// 絵の切り替え:
//   止まっている → base（立ち絵）
//   移動中（撃っていない）→ walk-1〜8 をループ（毎秒 walkFps コマ）
//   射撃中 → firing（砲が胸の前に見える絵。歩行コマは使わない）
//   オーバーヒート中 → overheat
const PLAYER_IMAGES = {
  base: loadImage('assets/player-base.png'),
  firing: loadImage('assets/player-firing.png'),
  overheat: loadImage('assets/player-overheat.png'),
};
const WALK_IMAGES = [];
for (let i = 1; i <= CONFIG.player.sprite.walkFrames; i++) {
  WALK_IMAGES.push(loadImage(`assets/walk-${i}.png`));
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
    this.maxHp = CONFIG.player.hp;
    this.faceRight = false;     // 絵の向き。false は左向き（絵の元の向き）
    this.walkT = 0;             // 歩行コマ送りの時間（秒）
    this.moving = false;
    this.gatling = new Gatling(); // main.js で強化の数を共有させる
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
  state() {
    if (this.gatling.overheated) return 'overheat';
    if (this.gatling.firing) return 'firing';
    if (this.moving) return 'walk';
    return 'base';
  }

  // 状態に合う絵の情報（画像・足元の位置・大きさの比）
  spriteInfo() {
    const s = CONFIG.player.sprite;
    const st = this.state();
    if (st === 'walk') {
      const idx = Math.floor(this.walkT * s.walkFps) % s.walkFrames;
      return { img: WALK_IMAGES[idx], feet: s.walkFeet, scale: s.walkScale, muzzle: null };
    }
    const key = st === 'overheat' ? 'overheat' : st === 'firing' ? 'firing' : 'base';
    return { img: PLAYER_IMAGES[key], feet: s.feet, scale: 1, muzzle: s.muzzle[key === 'base' ? 'normal' : key] };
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

  // 銃口の位置（ワールド座標）。毛玉はここから出る
  muzzlePos() {
    const info = this.spriteInfo();
    const m = info.muzzle || CONFIG.player.sprite.muzzle.firing;
    return this.imageToWorld(m.x, m.y, { ...info, feet: info.feet, scale: info.scale });
  }

  // move: { x, y } 入力方向（-1〜1、斜めは長さ1以下）
  update(dt, move, stage) {
    // 向き: 狙っているときは狙いの左右、狙いがなければ移動の左右
    if (this.gatling.hasTarget) this.faceRight = Math.cos(this.gatling.aim) >= 0;
    else if (move.x !== 0) this.faceRight = move.x > 0;

    this.moving = move.x !== 0 || move.y !== 0;
    if (this.moving) {
      const v = this.speed();
      // 歩行コマ送り（移動している間だけ進む。速さによらず一定のコマ送り）
      this.walkT += dt;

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

    // 足元の点が、世界の (x, y + footOffset) に来るように描く
    ctx.save();
    ctx.translate(this.x, this.y);
    if (this.faceRight) ctx.scale(-1, 1); // 右向きは左右反転。回転はしない
    const top = s.footOffset * (s.size / s.imageSize) - info.feet.y * k;
    const left = -info.feet.x * k;
    ctx.drawImage(info.img, left, top, s.imageSize * k, s.imageSize * k);
    ctx.restore();
  }
}
