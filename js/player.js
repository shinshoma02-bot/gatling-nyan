// プレイヤー（ガトリングを担いだマンチカン）
// 絵は横向き（左向きが正）。狙い（なければ移動）の左右で反転させ、回転はさせない。
// 絵の切り替え: 通常 → normal、射撃中 → firing、オーバーヒート中 → overheat
const PLAYER_IMAGES = {
  normal: loadImage('assets/player-normal.png'),
  firing: loadImage('assets/player-firing.png'),
  overheat: loadImage('assets/player-overheat.png'),
};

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
    this.walk = 0;              // 歩きのアニメ用の位相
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
    return 'normal';
  }

  // 銃口の位置（ワールド座標）。毛玉はここから出る
  muzzlePos() {
    const s = CONFIG.player.sprite;
    const k = s.size / s.imageSize;
    const m = s.muzzle[this.state()];
    let dx = (m.x - s.anchor.x) * k;
    const dy = (m.y - s.anchor.y) * k;
    if (this.faceRight) dx = -dx;
    return { x: this.x + dx, y: this.y + dy };
  }

  // move: { x, y } 入力方向（-1〜1、斜めは長さ1以下）
  update(dt, move, stage) {
    // 向き: 狙っているときは狙いの左右、狙いがなければ移動の左右
    if (this.gatling.hasTarget) this.faceRight = Math.cos(this.gatling.aim) >= 0;
    else if (move.x !== 0) this.faceRight = move.x > 0;

    this.moving = move.x !== 0 || move.y !== 0;
    if (this.moving) {
      const v = this.speed();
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
    const s = CONFIG.player.sprite;
    const k = s.size / s.imageSize;

    // 影（足元）
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(this.x + 4, this.y + 24, 40, 11, 0, 0, Math.PI * 2);
    ctx.fill();

    const img = PLAYER_IMAGES[this.state()];
    if (!img.complete || img.naturalWidth === 0) {
      // 画像が読めなかったときの代わり（当たり判定の円だけ見せる）
      ctx.fillStyle = '#e8a040';
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
      ctx.fill();
      return;
    }

    ctx.save();
    ctx.translate(this.x, this.y);
    if (this.faceRight) ctx.scale(-1, 1); // 右向きは左右反転。回転はしない
    ctx.drawImage(img, -s.anchor.x * k, -s.anchor.y * k, s.imageSize * k, s.imageSize * k);
    ctx.restore();
  }
}
