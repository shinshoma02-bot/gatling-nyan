// ガイド（図鑑）: ゲームに出てくるもの（敵・アイテム・強化・永続強化）を、絵と説明文で見る。
// 絵は、ゲームと同じ描き方で描く（絵の素材があるものは絵、無いものは今のコード描画）。
// 説明文の数字は、すべて CONFIG から作る（数字を変えると、ガイドも変わる）。

const GUIDE_CATS = [
  { id: 'enemy', name: '敵' },
  { id: 'snack', name: 'アイテム' },
  { id: 'upgrade', name: '強化' },
  { id: 'perm', name: '永続強化' },
  { id: 'rule', name: 'ルール' },
];

// ガイドの絵の時計（秒）。絵は毎フレーム描き直すので、動きはこの時計で決める（震えないように、ゆっくり）
let guideNow = 0;
const GUIDE_ANIM_RATE = 0.25;   // 本編の速さに対する割合（歩き・羽ばたき・ふわふわ）

// 絵の縮尺を決める: 中心に置いて、だいたい size（px）に収まるように
function guideScale(radius, size) {
  return Math.min(1.6, Math.max(0.3, size / (2 * radius)));
}

// 敵の絵: 今のゲームの敵を、その場で描く（歩きの絵・影・色は本物と同じ）
function guideEnemyIcon(ctx, cx, cy, kind) {
  let e;
  if (kind === 'crow') e = new Crow(0, 0);
  else if (kind === 'boss') e = new Boss(0, 0);
  else e = new Rat(0, 0, kind);
  const k = guideScale(e.radius, 52);
  // 動きは、ガイドの時計で決める（生成のたびにランダムな初期値になると、震えて見えるため）
  e.walkT = guideNow * GUIDE_ANIM_RATE;
  if ('wingT' in e) e.wingT = guideNow * 18 * GUIDE_ANIM_RATE;
  if ('clock' in e) e.clock = guideNow;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(k, k);
  e.x = 0;
  e.y = 0;
  if ('height' in e) e.height = 0;
  e.draw(ctx, { x: 100, y: 0 });
  ctx.restore();
}

// おやつの絵: 今のゲームの、おやつ（段階ごとの大きさ・光）とちゅーる
function guideSnackIcon(ctx, cx, cy, tier) {
  const s = new Snack(0, 0, 0, { tier });
  s.bob = guideNow * 6 * GUIDE_ANIM_RATE;   // ふわふわ（ゆっくり）
  const k = Math.min(1.2, 40 / CONFIG.snackTier[tier].size);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(k, k);
  s.x = 0;
  s.y = 0;
  s.draw(ctx);
  ctx.restore();
}

function guideChuruIcon(ctx, cx, cy) {
  const c = new Churu(0, 0);
  c.bob = guideNow * 6 * GUIDE_ANIM_RATE;
  ctx.save();
  ctx.translate(cx, cy);
  c.x = 0;
  c.y = 0;
  c.draw(ctx);
  ctx.restore();
}

// ---- 絵のアイコン（強化・サブ武器・永続強化）----
// 中身が絵で伝わるように描く。円の土台はパステルの放射グラデーション、輪郭は濃い紫茶色（本編の絵と同じ線の雰囲気）
// 図は中心（0,0）を基準に、だいたい ±16 の中に描く
const GUIDE_LINE = '#3a2f4a';

// 円の土台（白い縁つき）
function guideTile(ctx, cx, cy, c1, c2) {
  ctx.save();
  const g = ctx.createRadialGradient(cx - 6, cy - 8, 2, cx, cy, 26);
  g.addColorStop(0, c1);
  g.addColorStop(1, c2);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, 25, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

// 図形を、中心（cx,cy）に置いて描く（図の中は 0,0 基準で書ける）
function guideDraw(ctx, cx, cy, fn) {
  ctx.save();
  ctx.translate(cx, cy);
  fn(ctx);
  ctx.restore();
}

// キラキラ（四つ角の星）
function guideSparkle(g, x, y, r) {
  g.fillStyle = '#ffffff';
  g.strokeStyle = 'rgba(120,90,160,0.6)';
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(x, y - r);
  g.quadraticCurveTo(x, y, x + r, y);
  g.quadraticCurveTo(x, y, x, y + r);
  g.quadraticCurveTo(x, y, x - r, y);
  g.quadraticCurveTo(x, y, x, y - r);
  g.closePath();
  g.fill();
  g.stroke();
}

// 連射: 回る砲身の束（ガトリング）と、速さの線
function guideIconRate(ctx, cx, cy) {
  guideTile(ctx, cx, cy, '#fff3e4', '#ffb982');
  guideDraw(ctx, cx, cy, (g) => {
    g.strokeStyle = '#b5673a';
    g.lineWidth = 1.6;
    g.lineCap = 'round';
    for (const y of [-7, 0, 7]) {
      g.beginPath();
      g.moveTo(-22, y);
      g.lineTo(-16, y);
      g.stroke();
    }
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const x = Math.cos(a) * 8.5;
      const y = Math.sin(a) * 8.5;
      g.fillStyle = '#6d6a86';
      g.strokeStyle = GUIDE_LINE;
      g.lineWidth = 1.2;
      g.beginPath();
      g.arc(x, y, 3.8, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      g.fillStyle = '#eeeaf8';
      g.beginPath();
      g.arc(x - 1.2, y - 1.2, 1.2, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = '#cfc9e3';
    g.strokeStyle = GUIDE_LINE;
    g.beginPath();
    g.arc(0, 0, 4.5, 0, Math.PI * 2);
    g.fill();
    g.stroke();
  });
}

// 冷却: 氷のブロック（光の反射つき）と、雪の星
function guideIconCool(ctx, cx, cy) {
  guideTile(ctx, cx, cy, '#eaf8ff', '#9ad7f4');
  guideDraw(ctx, cx, cy, (g) => {
    const grd = g.createLinearGradient(-9, -9, 9, 9);
    grd.addColorStop(0, '#ffffff');
    grd.addColorStop(1, '#8fd0f2');
    g.fillStyle = grd;
    g.strokeStyle = '#2f6f98';
    g.lineWidth = 1.5;
    roundRectPath(g, -9, -8, 18, 18, 4);
    g.fill();
    g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.95)';
    g.lineWidth = 2;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(-5, -4);
    g.lineTo(-5, 1);
    g.stroke();
    guideSparkle(g, 13, -11, 4);
    guideSparkle(g, -15, 12, 2.6);
  });
}

// 肉球ブーツ: ブーツ（靴）に肉球の跡。移動の速さの線つき
function guideIconBoots(ctx, cx, cy) {
  guideTile(ctx, cx, cy, '#f0fbe8', '#a3e096');
  guideDraw(ctx, cx, cy, (g) => {
    g.beginPath();
    g.moveTo(-8, -15);
    g.lineTo(3, -15);
    g.quadraticCurveTo(4, -15, 4, -13);
    g.lineTo(4, 1);
    g.lineTo(13, 5);
    g.quadraticCurveTo(16, 6, 16, 10);
    g.quadraticCurveTo(16, 13, 13, 13);
    g.lineTo(-9, 13);
    g.quadraticCurveTo(-12, 13, -12, 10);
    g.lineTo(-12, -11);
    g.quadraticCurveTo(-12, -15, -8, -15);
    g.closePath();
    const grd = g.createLinearGradient(-12, -15, 8, 13);
    grd.addColorStop(0, '#dbf8d0');
    grd.addColorStop(1, '#6cc45b');
    g.fillStyle = grd;
    g.strokeStyle = GUIDE_LINE;
    g.lineWidth = 1.5;
    g.fill();
    g.stroke();
    // 肉球（シャフトの所）
    g.fillStyle = '#ff9fb6';
    g.beginPath();
    g.ellipse(-4, -3, 3.4, 2.8, 0, 0, Math.PI * 2);
    g.fill();
    for (const [x, y] of [[-8, -8], [-5, -10], [-1, -10], [2, -7]]) {
      g.beginPath();
      g.arc(x, y, 1.6, 0, Math.PI * 2);
      g.fill();
    }
    // 速さの線
    g.strokeStyle = '#4f9a3f';
    g.lineWidth = 1.6;
    g.lineCap = 'round';
    for (const y of [-2, 3, 8]) {
      g.beginPath();
      g.moveTo(-20, y);
      g.lineTo(-16, y);
      g.stroke();
    }
  });
}

// 毛玉（大きさ）: 毛玉の絵（素材）
function guideIconYarn(ctx, cx, cy) {
  guideTile(ctx, cx, cy, '#fff0f5', '#ffb8cc');
  if (!drawArt(ctx, ART.bullet, cx, cy, 44, { x: 120, y: 120 })) {
    ctx.fillStyle = '#e88aa6';
    ctx.beginPath();
    ctx.arc(cx, cy, 13, 0, Math.PI * 2);
    ctx.fill();
  }
}

// 巨大な毛玉: 毛玉の絵を大きく、キラキラつき
function guideIconGiant(ctx, cx, cy) {
  guideTile(ctx, cx, cy, '#ffe7d9', '#ff9e75');
  if (!drawArt(ctx, ART.bullet, cx - 2, cy + 2, 56, { x: 120, y: 120 })) {
    ctx.fillStyle = '#ff9e75';
    ctx.beginPath();
    ctx.arc(cx, cy, 16, 0, Math.PI * 2);
    ctx.fill();
  }
  guideDraw(ctx, cx, cy, (g) => {
    guideSparkle(g, 15, -14, 4.5);
    guideSparkle(g, -17, -9, 2.8);
  });
}

// おやつポイント・拾う範囲（磁石）: U字の磁石（赤と青の先）と、拾われるおやつの粒
function guideIconMagnet(ctx, cx, cy) {
  guideTile(ctx, cx, cy, '#f8eeff', '#c9a0ee');
  guideDraw(ctx, cx, cy, (g) => {
    g.lineCap = 'butt';
    g.lineWidth = 7;
    g.strokeStyle = '#8f96a8';
    g.beginPath();
    g.arc(0, -2, 9, 0, Math.PI);
    g.stroke();
    g.strokeStyle = '#e5484d';
    g.beginPath();
    g.arc(0, -2, 9, Math.PI * 0.72, Math.PI);
    g.stroke();
    g.strokeStyle = '#4a7fe0';
    g.beginPath();
    g.arc(0, -2, 9, 0, Math.PI * 0.28);
    g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.7)';
    g.lineWidth = 1.8;
    g.beginPath();
    g.arc(0, -2, 9, Math.PI * 1.1, Math.PI * 1.5);
    g.stroke();
    g.fillStyle = '#ffd27a';
    g.strokeStyle = '#8a5a1a';
    g.lineWidth = 1;
    for (const [x, y] of [[-16, 9], [16, 9], [0, 15]]) {
      g.beginPath();
      g.arc(x, y, 2.4, 0, Math.PI * 2);
      g.fill();
      g.stroke();
    }
  });
}

// 体力（ハート）
function guideIconHp(ctx, cx, cy) {
  guideTile(ctx, cx, cy, '#fff0f5', '#ffa3bd');
  guideDraw(ctx, cx, cy, (g) => {
    g.beginPath();
    g.moveTo(0, 10);
    g.bezierCurveTo(-17, -1, -9, -14, 0, -6);
    g.bezierCurveTo(9, -14, 17, -1, 0, 10);
    g.closePath();
    const grd = g.createLinearGradient(-12, -12, 12, 10);
    grd.addColorStop(0, '#ffd3de');
    grd.addColorStop(1, '#ff5f88');
    g.fillStyle = grd;
    g.strokeStyle = '#8f2446';
    g.lineWidth = 1.5;
    g.fill();
    g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.85)';
    g.beginPath();
    g.ellipse(-6, -4, 2.4, 1.6, -0.5, 0, Math.PI * 2);
    g.fill();
  });
}

// 静電気: 稲妻と火花
function guideIconStatic(ctx, cx, cy) {
  guideTile(ctx, cx, cy, '#eef6ff', '#b3d2ff');
  guideDraw(ctx, cx, cy, (g) => {
    g.beginPath();
    g.moveTo(3, -15);
    g.lineTo(-7, 2);
    g.lineTo(-1, 2);
    g.lineTo(-4, 15);
    g.lineTo(8, -3);
    g.lineTo(1, -3);
    g.lineTo(6, -15);
    g.closePath();
    const grd = g.createLinearGradient(0, -15, 0, 15);
    grd.addColorStop(0, '#ffffff');
    grd.addColorStop(1, '#ffd34e');
    g.fillStyle = grd;
    g.strokeStyle = '#6b5510';
    g.lineWidth = 1.4;
    g.fill();
    g.stroke();
    g.strokeStyle = '#5a7fd0';
    g.lineWidth = 1.6;
    g.lineCap = 'round';
    for (const [x, y] of [[-15, -8], [15, 6], [-13, 8]]) {
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + 2, y - 3);
      g.stroke();
    }
  });
}

// レーザー（光の点に引き寄せる）: 光る玉と、中へ集まる点線
function guideIconLaser(ctx, cx, cy) {
  guideTile(ctx, cx, cy, '#fff0f0', '#ffaaaa');
  guideDraw(ctx, cx, cy, (g) => {
    g.strokeStyle = 'rgba(224,72,72,0.85)';
    g.lineWidth = 1.6;
    g.setLineDash([3, 3]);
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + (i * Math.PI) / 2;
      g.beginPath();
      g.moveTo(Math.cos(a) * 20, Math.sin(a) * 20);
      g.lineTo(Math.cos(a) * 10, Math.sin(a) * 10);
      g.stroke();
    }
    g.setLineDash([]);
    const grd = g.createRadialGradient(0, 0, 0, 0, 0, 11);
    grd.addColorStop(0, '#ffffff');
    grd.addColorStop(0.45, '#ff6b6b');
    grd.addColorStop(1, 'rgba(255,107,107,0)');
    g.fillStyle = grd;
    g.beginPath();
    g.arc(0, 0, 11, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#e04848';
    g.beginPath();
    g.arc(0, 0, 4, 0, Math.PI * 2);
    g.fill();
  });
}

// 猫じゃらし（猫の周りを回るおもちゃ）: 茎とふさふさの穂
function guideIconToy(ctx, cx, cy) {
  guideTile(ctx, cx, cy, '#fff8e2', '#ffd27a');
  guideDraw(ctx, cx, cy, (g) => {
    g.strokeStyle = '#7d8a4a';
    g.lineWidth = 2.2;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(-13, 13);
    g.quadraticCurveTo(-2, 4, 6, -6);
    g.stroke();
    g.save();
    g.translate(9, -9);
    g.rotate(-Math.PI / 4);
    g.fillStyle = '#f3b766';
    g.strokeStyle = '#a86a22';
    g.lineWidth = 1.2;
    g.beginPath();
    g.ellipse(0, 0, 4, 10, 0, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.strokeStyle = 'rgba(168,106,34,0.6)';
    g.lineWidth = 0.8;
    for (let i = -3; i <= 3; i++) {
      g.beginPath();
      g.moveTo(i * 1.1, -9);
      g.lineTo(i * 1.1, 9);
      g.stroke();
    }
    g.restore();
  });
}

// すり抜け: 猫（ネズミ）が半透明で、矢印がすっと通りぬける
function guideIconLong(ctx, cx, cy) {
  guideTile(ctx, cx, cy, '#f3eeff', '#c3b0f3');
  ctx.save();
  ctx.globalAlpha = 0.7;
  if (!drawArt(ctx, ART.mouse.normal, cx, cy + 2, 40, { x: 240, y: 240 })) {
    ctx.fillStyle = '#9a8f9e';
    ctx.beginPath();
    ctx.arc(cx, cy, 9, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  guideDraw(ctx, cx, cy, (g) => {
    g.strokeStyle = '#6a4fc4';
    g.fillStyle = '#6a4fc4';
    g.lineWidth = 2;
    g.setLineDash([4, 3]);
    g.beginPath();
    g.moveTo(-21, -10);
    g.lineTo(9, -10);
    g.stroke();
    g.setLineDash([]);
    g.beginPath();
    g.moveTo(21, -10);
    g.lineTo(12, -15);
    g.lineTo(12, -5);
    g.closePath();
    g.fill();
  });
}

// またたびボム: またたびの実と、爆発の輪
function guideIconMatatabiBomb(ctx, cx, cy) {
  guideTile(ctx, cx, cy, '#f2e6ff', '#c59cf2');
  if (!drawArt(ctx, ART.tabi, cx, cy, 36, { x: 120, y: 120 })) {
    ctx.fillStyle = '#9b6bd6';
    ctx.beginPath();
    ctx.arc(cx, cy, 10, 0, Math.PI * 2);
    ctx.fill();
  }
  guideDraw(ctx, cx, cy, (g) => {
    g.strokeStyle = '#8a4fd0';
    g.lineWidth = 2;
    g.setLineDash([3, 4]);
    g.beginPath();
    g.arc(0, 0, 21, 0, Math.PI * 2);
    g.stroke();
    g.setLineDash([]);
  });
}

// またたび弾: またたびの実（素材）
function guideIconTabi(ctx, cx, cy) {
  guideTile(ctx, cx, cy, '#f2e6ff', '#c59cf2');
  if (!drawArt(ctx, ART.tabi, cx, cy, 46, { x: 120, y: 120 })) {
    ctx.fillStyle = '#9b6bd6';
    ctx.beginPath();
    ctx.arc(cx, cy, 10, 0, Math.PI * 2);
    ctx.fill();
  }
}

// 項目の一覧（カテゴリごと）。数字は CONFIG から
function guideEntries(cat) {
  const E = CONFIG.enemies;
  const S = CONFIG.snackTier;
  const U = CONFIG.upgrades;
  const P = CONFIG.perm;
  const ratio = (v) => Math.round((v / E.rat.speed) * 10) / 10;
  if (cat === 'enemy') {
    return [
      { name: E.rat.name, icon: (c, x, y) => guideEnemyIcon(c, x, y, 'rat'), lines: [
        `体力 ${E.rat.hp}。速さは普通`,
        `当たると、体力を ${E.rat.contactDamage} 減らす（${E.rat.contactCooldown}秒ごと）`,
        '倒すと、小魚（経験値 1）を落とす',
      ] },
      { name: E.fast.name, icon: (c, x, y) => guideEnemyIcon(c, x, y, 'fast'), lines: [
        `体力 ${E.fast.hp}。速さはネズミの${ratio(E.fast.speed)}倍`,
        `当たると、体力を ${E.fast.contactDamage} 減らす（${E.fast.contactCooldown}秒ごと）`,
        '倒すと、小魚（経験値 1）を落とす',
      ] },
      { name: E.large.name, icon: (c, x, y) => guideEnemyIcon(c, x, y, 'large'), lines: [
        `体力 ${E.large.hp}。速さはネズミの${ratio(E.large.speed)}倍（ゆっくり）`,
        `当たると、体力を ${E.large.contactDamage} 減らす（${E.large.contactCooldown}秒ごと）`,
        `倒すと、大きめのおやつ（経験値 ${S.big.xp}）を落とす`,
      ] },
      { name: E.tanuki.name, icon: (c, x, y) => guideEnemyIcon(c, x, y, 'tanuki'), lines: [
        `体力 ${E.tanuki.hp}。速さはネズミの${ratio(E.tanuki.speed)}倍（猫より速い）`,
        `当たると、体力を ${E.tanuki.contactDamage} 減らす（${E.tanuki.contactCooldown}秒ごと）`,
        `倒すとスコア ${E.tanuki.score}。大きめのおやつ（経験値 ${S.big.xp}）を落とす`,
        `${CONFIG.stages.filter((st) => (st.spawn?.table || []).some((r) => r.weights.tanuki)).map((st) => st.name).join('・') || '特別なステージ'}に出てくる`,
      ] },
      { name: E.captain.name, icon: (c, x, y) => guideEnemyIcon(c, x, y, 'captain'), lines: [
        `体力 ${E.captain.hp}。速さはネズミの${ratio(E.captain.speed)}倍`,
        `当たると、体力を ${E.captain.contactDamage} 減らす（${E.captain.contactCooldown}秒ごと）`,
        `倒すと、豪華なおやつ（経験値 ${S.feast.xp}）と、ちゅーる（時々）を落とす`,
        `3分と6分に出てくる`,
      ] },
      { name: CONFIG.crow.name, icon: (c, x, y) => guideEnemyIcon(c, x, y, 'crow'), lines: [
        `体力 ${CONFIG.crow.hp}。上空から、影を伸ばして近づいてくる`,
        `影が近づくと急降下し、当たると体力を ${CONFIG.crow.contactDamage} 減らす`,
        `毛玉が当たるのは、地面に近い時だけ。倒すと、大きめのおやつ（経験値 ${S.big.xp}）`,
        `3分から出てくる。倒さずに飛び去ることもある`,
      ] },
      { name: E.boss.name, icon: (c, x, y) => guideEnemyIcon(c, x, y, 'boss'), lines: [
        `体力 ${E.boss.hp}。9分に出てくるボス。猫へ近づいて吸い込む`,
        `突撃が当たると、体力を ${E.boss.chargeDamage} 減らす`,
        `体力が半分になると、突撃が2連続になる（第2フェーズ）`,
        `倒すとクリア。落とし物は、経験値 ${S.boss.xp} のおやつ`,
      ] },
    ];
  }
  if (cat === 'snack') {
    return [
      { name: 'おやつ（小魚）', icon: (c, x, y) => guideSnackIcon(c, x, y, 'fish'), lines: [
        `経験値 ${S.fish.xp}。ネズミ・早ネズミが落とす`,
        'レベルアップの材料。拾うと、おやつポイントも貯まる（結果の画面で）',
      ] },
      { name: '大きめのおやつ', icon: (c, x, y) => guideSnackIcon(c, x, y, 'big'), lines: [
        `経験値 ${S.big.xp}。大ネズミ・カラスが落とす`,
      ] },
      { name: '豪華なおやつ', icon: (c, x, y) => guideSnackIcon(c, x, y, 'feast'), lines: [
        `経験値 ${S.feast.xp}。大ネズミ隊長が落とす`,
      ] },
      { name: 'ボスの落とし物', icon: (c, x, y) => guideSnackIcon(c, x, y, 'boss'), lines: [
        `経験値 ${S.boss.xp}。ボス（ロボット掃除機）が落とす`,
      ] },
      { name: 'ちゅーる', icon: (c, x, y) => guideChuruIcon(c, x, y), lines: [
        `拾うと、体力を ${CONFIG.churu.heal} 回復する`,
        '大ネズミ隊長を倒した時に、時々落ちる',
      ] },
    ];
  }
  if (cat === 'upgrade') {
    const sub = CONFIG.sub;
    return [
      { name: U.rate.name, icon: guideIconRate, lines: [
        `最大連射 +${U.rate.add}発/秒。${U.rate.max}回まで取れる`,
      ] },
      { name: U.cool.name, icon: guideIconCool, lines: [
        `耐えられる時間 +${U.cool.addSec}秒・冷却時間 −${U.cool.subSec}秒。${U.cool.max}回まで`,
      ] },
      { name: U.size.name, icon: guideIconYarn, lines: [
        `毛玉の大きさ ×${U.size.mul}。${U.size.max}回まで`,
      ] },
      { name: U.boots.name, icon: guideIconBoots, lines: [
        `移動の速さ +${Math.round(U.boots.add * 100)}%。${U.boots.max}回まで`,
      ] },
      { name: U.magnet.name, icon: guideIconMagnet, lines: [
        `おやつを拾う範囲 +${U.magnet.add}。${U.magnet.max}回まで`,
      ] },
      { name: U.churu.name, icon: (c, x, y) => guideChuruIcon(c, x, y), lines: [
        `その場で、体力を ${U.churu.heal} 回復（レア）`,
      ] },
      { name: U.minorPow.name, icon: guideIconYarn, lines: [
        `毛玉の威力 +${Math.round(U.minorPow.add * 100)}%。何度でも取れる（取るたびに重なる）`,
      ] },
      { name: U.minorSpd.name, icon: guideIconBoots, lines: [
        `移動の速さ +${Math.round(U.minorSpd.add * 100)}%。何度でも取れる（取るたびに重なる）`,
      ] },
      { name: U.minorHp.name, icon: guideIconHp, lines: [
        `最大体力 +${U.minorHp.add}（今の体力も +${U.minorHp.add}）。何度でも取れる`,
      ] },
      { name: U.static.name, icon: guideIconStatic, lines: [
        `当たった敵の近く（${U.static.chainRange}の中）の敵にも、半分のダメージ。1回だけ取れる`,
      ] },
      { name: U.giant.name, icon: guideIconGiant, lines: [
        `毛玉がさらに大きく（×${U.giant.sizeMul}）、ダメージ ×${U.giant.dmgMul}。1回だけ取れる`,
      ] },
      { name: U.long.name, icon: guideIconLong, lines: [
        '敵を1体、すり抜ける。1回だけ取れる',
      ] },
      { name: sub.matatabi.name, icon: guideIconMatatabiBomb, lines: [
        `${sub.matatabi.cd}秒ごとに、遠くの敵の足元で爆発（射程 ${sub.matatabi.range}・爆発の半径 ${sub.matatabi.radius}）`,
        `ダメージ ${sub.matatabi.damage}。Lvが上がるごとに、ダメージ +${Math.round(sub.matatabi.perLvDamage * 100)}%`,
        `サブ武器（最大${U.subMax}つ）。Lvは最大3`,
      ] },
      { name: sub.tabi.name, icon: guideIconTabi, lines: [
        `${sub.tabi.cd}秒ごとに発射。一番近い敵へ、ふらふら寄っていく`,
        `当たると、ダメージ ${sub.tabi.damage}と、${sub.tabi.stunSec}秒うっとりして止まる`,
        `Lvが上がると、発射の間隔が短く・止まる時間とダメージが増える（Lvは最大${sub.tabi.maxLv}）`,
      ] },
      { name: sub.laser.name, icon: guideIconLaser, lines: [
        `${sub.laser.cd}秒ごとに、光の点で敵を引き寄せる（${sub.laser.life}秒・Lvで延びる）`,
        'サブ武器。Lvは最大3',
      ] },
      { name: sub.nekojarashi.name, icon: guideIconToy, lines: [
        `猫の周りを、おもちゃが回る（半径 ${sub.nekojarashi.radius}）。当たると、ダメージ ${sub.nekojarashi.damage}`,
        'サブ武器。Lvは最大3',
      ] },
    ];
  }
  // ルール（レベルアップ・サブ武器の上限・永続強化の上限。数字は CONFIG から）
  if (cat === 'rule') {
    const T2 = P.tier2;
    return [
      { name: 'レベルアップの仕組み', icon: guideIconYarn, lines: [
        `おやつ（経験値）を集めるとレベルアップ。Lv1→2 は ${CONFIG.xp.first}、以降は1つ上がるごとに +${CONFIG.xp.step} ずつ必要になる`,
        'レベルアップのたびに、強化の3択から1つ選ぶ',
      ] },
      { name: 'サブ武器の保持上限', icon: (c, x, y) => guideIconToy(c, x, y), lines: [
        `サブ武器は、同時に最大 ${U.subMax} つまで持てる（4種すべてを持てる）`,
        '持っているサブ武器を選ぶと、そのLvが上がる（Lvの上限は武器ごと）',
      ] },
      { name: '永続強化の上限', icon: guideIconCool, lines: [
        `タイトルの強化は、各 ${P.maxLevel} 段階まで`,
        `Lv${T2.from + 1}（${T2.from + 1}段階め）からは、1段階の効果が ${Math.round(T2.perMul * 100)}%（半分）。値段の上がり方もゆるやか`,
      ] },
      { name: '何度でも取れる小アップ', icon: guideIconRate, lines: [
        `威力 +${Math.round(U.minorPow.add * 100)}%・移動 +${Math.round(U.minorSpd.add * 100)}%・最大体力 +${U.minorHp.add} は、上限なしで何度でも候補に出る`,
        '有限の強化が尽きても、3択がちゅーるだけにはならない',
      ] },
    ];
  }
  // 永続強化（タイトルの強化で、おやつポイントで買う）
  const permIcons ={ boots: guideIconBoots, cool: guideIconCool, bullet: guideIconYarn, magnet: guideIconMagnet, hp: guideIconHp };
  return PERM_IDS.map((id) => {
    const C = P[id];
    const total = Array.from({ length: P.maxLevel }, (_, l) => permPrice(id, l)).reduce((a, b) => a + b, 0);
    return {
      name: C.name,
      icon: permIcons[id],
      lines: [
        `${C.desc}（${permStepText(id)}。最大${P.maxLevel}段階）`,
        `1段階め ${permPrice(id, 0)} pt。全部買うと ${total} pt`,
        `Lv${P.tier2.from + 1}からは、1段階の効果が${Math.round(P.tier2.perMul * 100)}%になる（値段の上がり方はゆるやか）`,
      ],
    };
  });
}

// 一覧の配置（タブの下から、下の端まで。スクロールできる）
const GUIDE_TOP = 108;
const GUIDE_CARD_GAP = 10;

// 一つの項目の高さ（文字を折り返した行数で決まる）
function guideCardHeight(ctx, e, w) {
  ctx.font = `${FONT_BODY} 14px ${FONT_STACK}`;
  const textW = w - 96 - 14;
  let lines = 0;
  for (const ln of e.lines) lines += wrapJa(ctx, ln, textW).length;
  return Math.max(84, 40 + lines * 20 + 10);
}

// 項目の一つを描く（左に絵、右に名前と説明）
function drawGuideCard(ctx, e, x, y, w, h) {
  ctx.save();
  ctx.fillStyle = 'rgba(12,10,28,0.8)';
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 12);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  e.icon(ctx, x + 50, y + 42, 1);
  text(ctx, e.name, x + 96, y + 12, `${FONT_HEAD} 17px ${FONT_STACK}`, '#ffffff', 'left');
  ctx.save();
  ctx.font = `${FONT_BODY} 14px ${FONT_STACK}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#cfd6f0';
  let yy = y + 40;
  const textW = w - 96 - 14;
  for (const ln of e.lines) {
    for (const part of wrapJa(ctx, ln, textW)) {
      ctx.fillText(part, x + 96, yy);
      yy += 20;
    }
  }
  ctx.restore();
}

// ガイドの画面: 上にタブ（4つ）、下に項目の一覧（ドラッグ・ホイールで、上下にスクロール）
function drawGuide(ctx, game, w, h) {
  guideNow = performance.now() / 1000;
  drawTitleBackground(ctx, w, h);
  const G = game.guide;
  game.buttons = [];
  text(ctx, 'ガイド', w / 2, 30, `${FONT_HEAD} 22px ${FONT_STACK}`, '#ffffff', 'center');
  // タブ（今のカテゴリは、強調して押せない表示）
  const tabW = (w - 24 - 3 * 6) / GUIDE_CATS.length;
  GUIDE_CATS.forEach((c, i) => {
    game.buttons.push({
      x: 12 + i * (tabW + 6), y: 60, w: tabW, h: 36, label: c.name,
      action: `guideCat:${c.id}`, primary: G.cat === c.id,
    });
  });
  game.buttons.push({ x: 12, y: 12, w: 112, h: 36, label: 'もどる', action: 'guideBack' });
  for (const b of game.buttons) drawButton(ctx, b);

  // 一覧（クリップして、スクロールの分だけずらす）
  const entries = guideEntries(G.cat);
  const listH = h - GUIDE_TOP - 10;
  let total = 0;
  const heights = entries.map((e) => {
    const hh = guideCardHeight(ctx, e, Math.min(w - 24, 560));
    total += hh + GUIDE_CARD_GAP;
    return hh;
  });
  G.max = Math.max(0, total - GUIDE_CARD_GAP - listH);
  G.scroll = Math.min(G.max, Math.max(0, G.scroll));
  const cardW = Math.min(w - 24, 560);
  const cardX = (w - cardW) / 2;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, GUIDE_TOP, w, listH);
  ctx.clip();
  let y = GUIDE_TOP - G.scroll;
  entries.forEach((e, i) => {
    drawGuideCard(ctx, e, cardX, y, cardW, heights[i]);
    y += heights[i] + GUIDE_CARD_GAP;
  });
  ctx.restore();
  // 目安のすじ（まだ下に続くとき）
  if (G.max > 0) {
    const barH = Math.max(28, listH * (listH / (listH + G.max)));
    const barY = GUIDE_TOP + (listH - barH) * (G.scroll / G.max);
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath();
    ctx.roundRect(w - 8, barY, 4, barH, 2);
    ctx.fill();
    ctx.restore();
  }
}

// 一覧の上でドラッグ（指・マウス）: 上下にスクロールする
function guideDown(game, x, y, id) {
  const G = game.guide;
  if (y < GUIDE_TOP || y > screenH - 10) return false;
  G.drag = { id, y, s: G.scroll };
  return true;
}

function guideMove(game, e) {
  const G = game.guide;
  if (!G || !G.drag || e.pointerId !== G.drag.id) return;
  const pt = canvasPoint(canvas, e);
  G.scroll = Math.min(G.max, Math.max(0, G.drag.s + (G.drag.y - pt.y)));
}

function guideUp(game, e) {
  const G = game.guide;
  if (G && G.drag && e.pointerId === G.drag.id) G.drag = null;
}

window.addEventListener('pointermove', (e) => guideMove(game, e));
window.addEventListener('pointerup', (e) => guideUp(game, e));
window.addEventListener('pointercancel', (e) => guideUp(game, e));
document.getElementById('game').addEventListener('wheel', (e) => {
  if (game.screen !== 'guide') return;
  e.preventDefault();
  game.guide.scroll = Math.min(game.guide.max, Math.max(0, game.guide.scroll + e.deltaY));
}, { passive: false });
