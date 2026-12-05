// リビング（夜の部屋）: 背景の描画と障害物（家具）の当たり判定
class Stage {
  constructor() {
    const { w, h, wall } = CONFIG.room;
    this.w = w;
    this.h = h;
    this.wall = wall;

    // 家具（障害物）。x,y は左上、w,h は大きさ（ワールド単位）
    this.obstacles = [
      { name: 'sofa',  x: 90,  y: 130, w: 320, h: 130, color: '#5b3a5e' },
      { name: 'table', x: 480, y: 440, w: 240, h: 150, color: '#8a5a3b' },
      { name: 'tv',    x: 800, y: 110, w: 280, h: 70,  color: '#2b2b33' },
      { name: 'shelf', x: 1000, y: 520, w: 90, h: 320, color: '#6b4f36' },
      { name: 'chair', x: 170, y: 760, w: 90, h: 90,  color: '#7a6a4f' },
    ];

    this.background = this.buildBackground();
  }

  // 歩ける範囲（壁の内側）。体の半径ぶん内側に寄せる
  clampToPlayable(body) {
    const m = this.wall + body.radius;
    body.x = Math.min(Math.max(body.x, m), this.w - m);
    body.y = Math.min(Math.max(body.y, m), this.h - m);
  }

  // 円（体）が家具に重なっているか（敵の出現位置の判定用）
  overlapsObstacle(body) {
    for (const r of this.obstacles) {
      const cx = Math.min(Math.max(body.x, r.x), r.x + r.w);
      const cy = Math.min(Math.max(body.y, r.y), r.y + r.h);
      if (Math.hypot(body.x - cx, body.y - cy) < body.radius) return true;
    }
    return false;
  }

  // 円（体）を家具の外へ押し出す。1回の移動量が小さい前提で、軸ごとに呼ぶ
  pushOutOfObstacles(body) {
    for (const r of this.obstacles) {
      const cx = Math.min(Math.max(body.x, r.x), r.x + r.w);
      const cy = Math.min(Math.max(body.y, r.y), r.y + r.h);
      const dx = body.x - cx;
      const dy = body.y - cy;
      const d = Math.hypot(dx, dy);
      if (d >= body.radius) continue;

      if (d > 0.0001) {
        const push = (body.radius - d) / d;
        body.x += dx * push;
        body.y += dy * push;
      } else {
        // 円の中心が家具の内側に入った場合は、一番近い辺へ出す（まれ）
        const left = body.x - r.x;
        const right = r.x + r.w - body.x;
        const top = body.y - r.y;
        const bottom = r.y + r.h - body.y;
        const min = Math.min(left, right, top, bottom);
        if (min === left) body.x = r.x - body.radius;
        else if (min === right) body.x = r.x + r.w + body.radius;
        else if (min === top) body.y = r.y - body.radius;
        else body.y = r.y + r.h + body.radius;
      }
    }
  }

  // 背景（床・ラグ・壁・夜の明かり）を一度だけオフスクリーンに描いておく
  buildBackground() {
    const c = document.createElement('canvas');
    c.width = this.w;
    c.height = this.h;
    const g = c.getContext('2d');
    const { wall } = this;

    // 床: 木目の板張り（板ごとに少しだけ色を変える）
    g.fillStyle = '#4a3a2c';
    g.fillRect(0, 0, this.w, this.h);
    const plank = 60;
    for (let x = 0, i = 0; x < this.w; x += plank, i++) {
      g.fillStyle = i % 2 ? '#4f3e2e' : '#463827';
      g.fillRect(x, 0, plank, this.h);
      g.fillStyle = 'rgba(0,0,0,0.25)';
      g.fillRect(x, 0, 2, this.h);
    }

    // ラグ（床の模様。通り抜けられる）
    g.fillStyle = '#7a2e3a';
    roundRect(g, 330, 560, 380, 260, 18);
    g.fill();
    g.strokeStyle = '#d9a35b';
    g.lineWidth = 6;
    roundRect(g, 348, 578, 344, 224, 12);
    g.stroke();

    // 壁（外周の枠）
    g.fillStyle = '#2a2433';
    g.fillRect(0, 0, this.w, wall);
    g.fillRect(0, this.h - wall, this.w, wall);
    g.fillRect(0, 0, wall, this.h);
    g.fillRect(this.w - wall, 0, wall, this.h);

    // 窓（上の壁に月明かり）
    g.fillStyle = '#1b2446';
    g.fillRect(560, 4, 80, wall - 8);
    g.fillStyle = 'rgba(190,210,255,0.85)';
    g.beginPath();
    g.arc(600, 22, 10, 0, Math.PI * 2);
    g.fill();

    // 夜の暗さ + 天井の明かりの円（部屋の中心）
    g.fillStyle = 'rgba(8,6,22,0.5)';
    g.fillRect(0, 0, this.w, this.h);
    const grad = g.createRadialGradient(600, 600, 60, 600, 600, 560);
    grad.addColorStop(0, 'rgba(255,214,150,0.35)');
    grad.addColorStop(1, 'rgba(255,214,150,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, this.w, this.h);

    return c;
  }

  draw(ctx) {
    ctx.drawImage(this.background, 0, 0);

    // 家具: 本体＋上面の明るい面で立体感を出す
    for (const r of this.obstacles) {
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fillRect(r.x + 6, r.y + 8, r.w, r.h);
      ctx.fillStyle = r.color;
      ctx.fillRect(r.x, r.y, r.w, r.h);
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fillRect(r.x + 4, r.y + 4, r.w - 8, r.h * 0.35);
      ctx.strokeStyle = 'rgba(0,0,0,0.5)';
      ctx.lineWidth = 2;
      ctx.strokeRect(r.x, r.y, r.w, r.h);
    }
  }
}

// 角丸の四角形のパスを作る（描画の補助）
function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}
