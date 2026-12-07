// リビング（夜の部屋）: 背景の絵と、家具の当たり判定
// 家具は、絵で見える形に合わせる。丸い家具は円（cx, cy, r）、四角いものは長方形（x, y, w, h）
// 判定は絵の座標（部屋の座標）で決める。絵と判定がずれないように、絵の画素で測った
class Stage {
  constructor() {
    const { w, h, wall } = CONFIG.room;
    this.w = w;
    this.h = h;
    this.wall = wall;

    this.obstacles = [
      // 猫タワー（丸い台座と、丸い寝床の列）
      { name: 'cat-tower', shape: 'circle', cx: 240, cy: 210, r: 130 },
      { name: 'cat-tower-bowl', shape: 'circle', cx: 120, cy: 115, r: 70 },
      // ローテーブル（中央の丸いテーブル。ラグは通り抜けられる）
      { name: 'table', shape: 'circle', cx: 957, cy: 480, r: 108 },
      // ランプ（左下の丸い台）
      { name: 'lamp', shape: 'circle', cx: 292, cy: 827, r: 86 },
      // L字のソファ（横の座面と、右の背もたれ）
      { name: 'sofa-base', x: 1090, y: 745, w: 730, h: 295 },
      { name: 'sofa-back', x: 1565, y: 495, w: 255, h: 485 },
    ];
  }

  // 歩ける範囲（壁の内側）。体の半径ぶん内側に寄せる
  clampToPlayable(body) {
    const m = this.wall + body.radius;
    body.x = Math.min(Math.max(body.x, m), this.w - m);
    body.y = Math.min(Math.max(body.y, m), this.h - m);
  }

  // 体（円）と家具の、一番近い点までの距離（重なっていれば 0 以下）と、その点
  // 円の家具は中心からの距離、四角は辺の上の一番近い点で測る
  nearestOnObstacle(r, x, y) {
    if (r.shape === 'circle') {
      const dx = x - r.cx;
      const dy = y - r.cy;
      const d = Math.hypot(dx, dy);
      return { d: d - r.r, dx, dy, dist: d, circle: true };
    }
    const cx = Math.min(Math.max(x, r.x), r.x + r.w);
    const cy = Math.min(Math.max(y, r.y), r.y + r.h);
    const dx = x - cx;
    const dy = y - cy;
    return { d: Math.hypot(dx, dy), dx, dy, dist: Math.hypot(dx, dy), circle: false, cx, cy };
  }

  // 円（体）が家具に重なっているか（敵の出現位置の判定用）
  overlapsObstacle(body) {
    for (const r of this.obstacles) {
      if (this.nearestOnObstacle(r, body.x, body.y).d < body.radius) return true;
    }
    return false;
  }

  // 円（体）を家具の外へ押し出す。1回の移動量が小さい前提で、軸ごとに呼ぶ
  pushOutOfObstacles(body) {
    for (const r of this.obstacles) {
      const n = this.nearestOnObstacle(r, body.x, body.y);
      if (n.d >= body.radius) continue;
      if (n.circle) {
        // 丸い家具: 中心から外向きに、体の半径ぶん離れた所へ
        const need = r.r + body.radius;
        if (n.dist > 0.0001) {
          const k = need / n.dist;
          body.x = r.cx + n.dx * k;
          body.y = r.cy + n.dy * k;
        } else {
          body.x = r.cx + need;
        }
        continue;
      }
      // 四角い家具
      if (n.dist > 0.0001) {
        const push = (body.radius - n.dist) / n.dist;
        body.x += n.dx * push;
        body.y += n.dy * push;
      } else {
        // 体の中心が家具の内側に入った場合は、一番近い辺へ出す（まれ）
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

  // 背景: 夜のリビングの絵を、部屋の大きさのまま描く（家具も絵の中にある）
  draw(ctx) {
    if (ART.stage.complete && ART.stage.naturalWidth) {
      ctx.drawImage(ART.stage, 0, 0, this.w, this.h);
    } else {
      ctx.fillStyle = '#1b2446';
      ctx.fillRect(0, 0, this.w, this.h);
    }
  }
}
