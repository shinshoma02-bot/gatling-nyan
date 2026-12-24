// 絵素材の読み込みと描き方（敵・ボス・おやつ・ステージ）
// 古い iOS（15系）には角丸の四角 roundRect が無いので、同じ形を arcTo で描いて補う（最初に読まれるこのファイルに置く）
if (!CanvasRenderingContext2D.prototype.roundRect) {
  CanvasRenderingContext2D.prototype.roundRect = function roundRect(x, y, w, h, radius = 0) {
    const r = Math.max(0, Math.min(radius, w / 2, h / 2));
    this.moveTo(x + r, y);
    this.arcTo(x + w, y, x + w, y + h, r);
    this.arcTo(x + w, y + h, x, y + h, r);
    this.arcTo(x, y + h, x, y, r);
    this.arcTo(x, y, x + w, y, r);
    this.closePath();
  };
}
// 絵は「絵の中の anchor の点」を、ゲーム上の位置 (x, y) に合わせて描く
function artImage(src) {
  const img = new Image();
  if (src) img.src = src;   // 空（null）なら読まない（その絵はコード描画のまま。404 のエラーも出ない）
  return img;
}

const ART = {
  mouse: {
    normal: artImage('assets/mouse-normal.png'),   // 480×480・左向き
    fast: artImage('assets/mouse-fast.png'),
    big: artImage('assets/mouse-big.png'),
    captain: artImage('assets/mouse-captain.png'),
    tanuki: artImage('assets/tanuki.png'),         // v1.1: タヌキ（480×480・左向き）。歩行コマは下の mouseWalk
  },
  // ネズミの歩行コマ（480×480・左向き・接地点は静止画と同じ）
  mouseWalk: {
    normal: [1, 2, 3, 4].map((i) => artImage(`assets/mouse-normal-walk-${i}.png`)),
    fast: [1, 2, 3, 4].map((i) => artImage(`assets/mouse-fast-walk-${i}.png`)),
    big: [1, 2, 3, 4].map((i) => artImage(`assets/mouse-big-walk-${i}.png`)),
    captain: [1, 2, 3, 4].map((i) => artImage(`assets/mouse-captain-walk-${i}.png`)),   // 480×480・静止画と同じ大きさ・接地点
    tanuki: [1, 2, 3, 4, 5, 6, 7, 8].map((i) => artImage(`assets/tanuki-walk-${i}.png`)),   // 静止画から作った8コマ（.claude/skills/sprite-walk-cycle/examples/tanuki）
  },
  boss: artImage('assets/boss-vacuum.png'),         // 640×640・真上から見た円盤
  crow: (CONFIG.art.crow || []).map((src) => artImage(src)),  // カラスの羽ばたき2コマ（CONFIG.art で指定。影はコード描画のまま）
  tabi: artImage(CONFIG.art.tabi),      // またたび弾（CONFIG.art で指定）
  bullet: artImage(CONFIG.art.bullet),  // 毛玉の弾（CONFIG.art で指定）
  snack: artImage('assets/item-snack.png'),         // 480×480・光る小魚
  stage: artImage('assets/stage-living-night.png'), // 1920×1080・真上から見た部屋
};

// 絵の中の、体の中心（当たり判定の中心に合わせる点）。絵の画素の座標
const ART_ANCHORS = {
  mouse: {
    normal: { x: 240, y: 340 },
    fast: { x: 240, y: 372 },
    big: { x: 240, y: 340 },
    captain: { x: 240, y: 262 },
    tanuki: { x: 240, y: 335 },   // 不透明な画素の重心（227, 334）に合わせた。x は他のネズミと同じく絵の中央
  },
  boss: { x: 320, y: 320 },
  snack: { x: 240, y: 240 },
  crow: { x: 240, y: 240 },
  tabi: { x: 120, y: 120 },
  bullet: { x: 120, y: 120 },
};

// 絵を描く。size は絵の一辺（ワールド単位）。opt.flip で左右反転、opt.filter で色を変える（flash・tint）
// 絵が読めていなければ false を返す（呼ぶ側が代わりを描く）
function drawArt(ctx, img, x, y, size, anchor, opt = {}) {
  if (!img || !img.complete || !img.naturalWidth) return false;
  const k = size / img.naturalWidth;
  const w = img.naturalWidth * k;
  const h = img.naturalHeight * k;
  ctx.save();
  ctx.translate(x, y);
  if (opt.flip) ctx.scale(-1, 1);
  let src = img;
  if (opt.filter) {
    if (CANVAS_FILTER_OK) ctx.filter = opt.filter;
    else src = tintedArt(img, opt.filter);
  }
  ctx.drawImage(src, -anchor.x * k, -anchor.y * k, w, h);
  ctx.restore();
  return true;
}

// 白く光る（被弾）／赤く染める（突撃）の見た目
const ART_FLASH = 'brightness(2.2)';
const ART_CHARGE = 'sepia(1) saturate(5) hue-rotate(-50deg) brightness(0.95)';
const ART_RAGE = 'sepia(1) saturate(8) hue-rotate(-45deg) brightness(0.85)';   // 第2フェーズの脈打ちの赤

// ctx.filter は iPhone（Safari）では使えない。その時は、絵の形のまま色を重ねた絵を作って代わりに描く
const CANVAS_FILTER_OK = 'filter' in CanvasRenderingContext2D.prototype;
const ART_TINTS = {
  [ART_FLASH]: 'rgba(255,255,255,0.6)',
  [ART_CHARGE]: 'rgba(255,70,40,0.5)',
  [ART_RAGE]: 'rgba(255,20,20,0.6)',
};
const TINT_MAX_PX = 320;          // 作る絵の一辺の上限（光るのは一瞬なので、小さめにしてメモリを節約）
const tintCache = new Map();      // 絵 → { フィルタ名: 作った絵 }（一度作ったら使い回す）

function tintedArt(img, filter) {
  const color = ART_TINTS[filter];
  if (!color) return img;         // 知らない指定は、色を変えずに描く
  let made = tintCache.get(img);
  if (!made) { made = {}; tintCache.set(img, made); }
  if (!made[filter]) {
    const k = Math.min(1, TINT_MAX_PX / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * k);
    c.height = Math.round(img.naturalHeight * k);
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0, c.width, c.height);
    g.globalCompositeOperation = 'source-atop';   // 絵のある所だけに色を重ねる
    g.fillStyle = color;
    g.fillRect(0, 0, c.width, c.height);
    made[filter] = c;
  }
  return made[filter];
}
