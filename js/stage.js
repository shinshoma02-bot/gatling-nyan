// ステージごとの絵と当たり判定（絵の座標＝部屋の座標 1920×1080）
// 家具・花壇・木は、絵で見える形に合わせる。丸いものは円（cx, cy, r）、四角いものは長方形（x, y, w, h）
// 判定は絵の画素を見て測った（庭・夜の公園は確定版の絵に合わせて測り直した）
const STAGE_LAYOUTS = {
  // リビング（夜の部屋）: 家具がある。部屋の端＝壁
  living: {
    obstacles: [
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
    ],
  },
  // 庭（昼）: 四辺はフェンス・花壇。芝生の中央は広く開けている。右上はウッドデッキ（歩ける）
  garden: {
    bounds: { x0: 75, y0: 75, x1: 1845, y1: 1005 },   // フェンスの内側
    obstacles: [
      // 花壇（上・左・下・右・デッキの下）
      { name: 'bed-top', x: 75, y: 75, w: 1290, h: 125 },
      { name: 'bed-left-up', x: 75, y: 200, w: 130, h: 270 },
      { name: 'bed-left-down', x: 75, y: 650, w: 130, h: 355 },
      { name: 'bed-bottom-left', x: 205, y: 880, w: 580, h: 125 },
      { name: 'bed-bottom-right', x: 1290, y: 880, w: 470, h: 125 },
      { name: 'bed-right', x: 1720, y: 540, w: 125, h: 465 },
      { name: 'bed-deck', x: 1430, y: 455, w: 300, h: 125 },
      // ガーデンチェア・テーブル（デッキの上）
      { name: 'chair', shape: 'circle', cx: 1538, cy: 165, r: 48 },
      { name: 'table-deck', x: 1600, y: 195, w: 140, h: 185 },
      // 植木鉢（丸い）
      { name: 'pot-1', shape: 'circle', cx: 1735, cy: 85, r: 38 },
      { name: 'pot-2', shape: 'circle', cx: 1812, cy: 155, r: 36 },
      { name: 'pot-3', shape: 'circle', cx: 1820, cy: 380, r: 40 },
      { name: 'pot-4', shape: 'circle', cx: 1765, cy: 435, r: 30 },
      { name: 'pot-5', shape: 'circle', cx: 1330, cy: 490, r: 26 },
      { name: 'pot-6', shape: 'circle', cx: 1418, cy: 488, r: 26 },
      { name: 'pot-7', shape: 'circle', cx: 1225, cy: 945, r: 35 },
      { name: 'pot-8', shape: 'circle', cx: 790, cy: 935, r: 35 },
      { name: 'pot-9', shape: 'circle', cx: 910, cy: 985, r: 30 },
    ],
  },
  // 夜の公園: 園路（歩ける）・ベンチ・街灯・遊具・木々。園路の内側の芝も歩ける
  park: {
    obstacles: [
      // 左上の遊具の囲い（植え込み）と、そのわき
      { name: 'play-hedge', x: 0, y: 0, w: 500, h: 250 },
      { name: 'play-bush', shape: 'circle', cx: 210, cy: 330, r: 55 },
      // 木（丸い樹冠）
      { name: 'tree-top-1', shape: 'circle', cx: 620, cy: 40, r: 95 },
      { name: 'tree-top-2', shape: 'circle', cx: 830, cy: 35, r: 90 },
      { name: 'tree-top-3', shape: 'circle', cx: 1165, cy: 40, r: 100 },
      { name: 'tree-top-4', shape: 'circle', cx: 1420, cy: 25, r: 85 },
      { name: 'tree-top-5', shape: 'circle', cx: 1640, cy: 110, r: 95 },
      { name: 'tree-right-1', shape: 'circle', cx: 1760, cy: 290, r: 105 },
      { name: 'tree-right-2', shape: 'circle', cx: 1850, cy: 540, r: 85 },
      { name: 'tree-right-3', shape: 'circle', cx: 1800, cy: 800, r: 100 },
      { name: 'tree-bottom', x: 0, y: 1010, w: 1920, h: 70 },
      { name: 'tree-left', x: 0, y: 420, w: 110, h: 600 },
      // 街灯（丸い台）
      { name: 'lamp-1', shape: 'circle', cx: 1400, cy: 168, r: 22 },
      { name: 'lamp-2', shape: 'circle', cx: 1765, cy: 570, r: 22 },
      { name: 'lamp-3', shape: 'circle', cx: 330, cy: 850, r: 22 },
      { name: 'lamp-4', shape: 'circle', cx: 1325, cy: 890, r: 22 },
      // ベンチ（4つ）
      { name: 'bench-1', x: 455, y: 858, w: 98, h: 62 },
      { name: 'bench-2', x: 1035, y: 890, w: 100, h: 50 },
      { name: 'bench-3', shape: 'circle', cx: 1532, cy: 398, r: 42 },
      { name: 'bench-4', shape: 'circle', cx: 1535, cy: 788, r: 42 },
    ],
  },
};

// 雨の公園（v1.1）: 絵（stage-park-rain.png）は夜の公園と同じ配置。重ねて測ったズレは各障害物で0〜3px（1920×1080の座標）なので、判定は夜の公園と共有する
STAGE_LAYOUTS.rainpark = { obstacles: STAGE_LAYOUTS.park.obstacles };

class Stage {
  constructor() {
    const { w, h, wall } = CONFIG.room;
    this.w = w;
    this.h = h;
    this.wall = wall;
    this.id = null;
    this.bgImage = {};
    this.setStage(CONFIG.stages[0].id);
  }

  // ステージを切り替える（判定の枠・歩ける範囲・背景）
  setStage(id) {
    const L = STAGE_LAYOUTS[id];
    const cfg = CONFIG.stages.find((s) => s.id === id);
    this.id = id;
    this.obstacles = L.obstacles;
    this.bounds = L.bounds || { x0: this.wall, y0: this.wall, x1: this.w - this.wall, y1: this.h - this.wall };
    this.bg = cfg.bg;
    if (cfg.bg.image && !this.bgImage[cfg.bg.image]) {
      const img = new Image();
      img.src = cfg.bg.image;
      this.bgImage[cfg.bg.image] = img;
    }
  }

  // 歩ける範囲（壁の内側）。体の半径ぶん内側に寄せる
  clampToPlayable(body) {
    const b = this.bounds;
    body.x = Math.min(Math.max(body.x, b.x0 + body.radius), b.x1 - body.radius);
    body.y = Math.min(Math.max(body.y, b.y0 + body.radius), b.y1 - body.radius);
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

  // 背景: 今のステージの絵を、部屋の大きさのまま描く（家具・花壇も絵の中にある）
  // 絵が読めないときは、設定の色（仮の単色）で塗る
  draw(ctx) {
    const bg = this.bg;
    if (bg === 'art') {
      if (ART.stage.complete && ART.stage.naturalWidth) {
        ctx.drawImage(ART.stage, 0, 0, this.w, this.h);
        return;
      }
    } else {
      const img = bg.image && this.bgImage[bg.image];
      if (img && img.complete && img.naturalWidth) {
        ctx.drawImage(img, 0, 0, this.w, this.h);
        return;
      }
    }
    ctx.fillStyle = (bg !== 'art' && bg.color) || '#1b2446';
    ctx.fillRect(0, 0, this.w, this.h);
  }
}
