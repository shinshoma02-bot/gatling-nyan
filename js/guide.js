// ガイド（図鑑）: ゲームに出てくるもの（敵・アイテム・強化・永続強化）を、絵と説明文で見る。
// 絵は、ゲームと同じ描き方で描く（絵の素材があるものは絵、無いものは今のコード描画）。
// 説明文の数字は、すべて CONFIG から作る（数字を変えると、ガイドも変わる）。

const GUIDE_CATS = [
  { id: 'enemy', name: '敵' },
  { id: 'snack', name: 'アイテム' },
  { id: 'upgrade', name: '強化' },
  { id: 'perm', name: '永続強化' },
];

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
  ctx.save();
  ctx.translate(cx, cy);
  c.x = 0;
  c.y = 0;
  c.draw(ctx);
  ctx.restore();
}

// 強化・サブ武器・永続強化の絵: 色の丸に一文字（素材が無いものは、この丸で表す）
function guideBadge(ctx, cx, cy, color, glyph) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, 22, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = `${FONT_HEAD} 18px ${FONT_STACK}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(glyph, cx, cy + 1);
  ctx.restore();
}

// 毛玉・またたび弾の絵: 素材があれば絵で、無ければ丸で
function guideArtIcon(ctx, cx, cy, img, fallbackColor, glyph) {
  if (img && img.complete && img.naturalWidth) {
    drawArt(ctx, img, cx, cy, 52, ART_ANCHORS.tabi);
  } else {
    guideBadge(ctx, cx, cy, fallbackColor, glyph);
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
      { name: U.rate.name, icon: (c, x, y) => guideBadge(c, x, y, '#e8843a', '連'), lines: [
        `最大連射 +${U.rate.add}発/秒。${U.rate.max}回まで取れる`,
      ] },
      { name: U.cool.name, icon: (c, x, y) => guideBadge(c, x, y, '#4aa8e0', '冷'), lines: [
        `耐えられる時間 +${U.cool.addSec}秒・冷却時間 −${U.cool.subSec}秒。${U.cool.max}回まで`,
      ] },
      { name: U.size.name, icon: (c, x, y) => guideBadge(c, x, y, '#c7a04a', '毛'), lines: [
        `毛玉の大きさ ×${U.size.mul}。${U.size.max}回まで`,
      ] },
      { name: U.boots.name, icon: (c, x, y) => guideBadge(c, x, y, '#7fd36f', '靴'), lines: [
        `移動の速さ +${Math.round(U.boots.add * 100)}%。${U.boots.max}回まで`,
      ] },
      { name: U.magnet.name, icon: (c, x, y) => guideBadge(c, x, y, '#d96fd9', '磁'), lines: [
        `おやつを拾う範囲 +${U.magnet.add}。${U.magnet.max}回まで`,
      ] },
      { name: U.churu.name, icon: (c, x, y) => guideChuruIcon(c, x, y), lines: [
        `その場で、体力を ${U.churu.heal} 回復（レア）`,
      ] },
      { name: U.static.name, icon: (c, x, y) => guideBadge(c, x, y, '#7fd3ff', '静'), lines: [
        `当たった敵の近く（${U.static.chainRange}の中）の敵にも、半分のダメージ。1回だけ取れる`,
      ] },
      { name: U.giant.name, icon: (c, x, y) => guideBadge(c, x, y, '#ff9a5a', '巨'), lines: [
        `毛玉がさらに大きく（×${U.giant.sizeMul}）、ダメージ ×${U.giant.dmgMul}。1回だけ取れる`,
      ] },
      { name: U.long.name, icon: (c, x, y) => guideBadge(c, x, y, '#b59cff', '長'), lines: [
        '敵を1体、すり抜ける。1回だけ取れる',
      ] },
      { name: sub.matatabi.name, icon: (c, x, y) => guideBadge(c, x, y, '#9b6bd6', 'ま'), lines: [
        `${sub.matatabi.cd}秒ごとに、遠くの敵の足元で爆発（射程 ${sub.matatabi.range}・爆発の半径 ${sub.matatabi.radius}）`,
        `ダメージ ${sub.matatabi.damage}。Lvが上がるごとに、ダメージ +${Math.round(sub.matatabi.perLvDamage * 100)}%`,
        'サブ武器（最大2つ）。Lvは最大3',
      ] },
      { name: sub.tabi.name, icon: (c, x, y) => guideArtIcon(c, x, y, ART.tabi, '#c58bff', 'ふ'), lines: [
        `${sub.tabi.cd}秒ごとに発射。一番近い敵へ、ふらふら寄っていく`,
        `当たると、ダメージ ${sub.tabi.damage}と、${sub.tabi.stunSec}秒うっとりして止まる`,
        `Lvが上がると、発射の間隔が短く・止まる時間とダメージが増える（Lvは最大${sub.tabi.maxLv}）`,
      ] },
      { name: sub.laser.name, icon: (c, x, y) => guideBadge(c, x, y, '#ff5a5a', '光'), lines: [
        `${sub.laser.cd}秒ごとに、光の点で敵を引き寄せる（${sub.laser.life}秒・Lvで延びる）`,
        'サブ武器。Lvは最大3',
      ] },
      { name: sub.nekojarashi.name, icon: (c, x, y) => guideBadge(c, x, y, '#e0b04a', '猫'), lines: [
        `猫の周りを、おもちゃが回る（半径 ${sub.nekojarashi.radius}）。当たると、ダメージ ${sub.nekojarashi.damage}`,
        'サブ武器。Lvは最大3',
      ] },
    ];
  }
  // 永続強化（タイトルの強化で、おやつポイントで買う）
  const glyphs = { boots: '靴', cool: '冷', bullet: '毛', magnet: '磁', hp: '体' };
  const colors = { boots: '#7fd36f', cool: '#4aa8e0', bullet: '#c7a04a', magnet: '#d96fd9', hp: '#ff7a9a' };
  return PERM_IDS.map((id) => {
    const C = P[id];
    const total = Array.from({ length: P.maxLevel }, (_, l) => permPrice(id, l)).reduce((a, b) => a + b, 0);
    return {
      name: C.name,
      icon: (c, x, y) => guideBadge(c, x, y, colors[id], glyphs[id]),
      lines: [
        `${C.desc}（1段階ごと。最大${P.maxLevel}段階）`,
        `1段階め ${permPrice(id, 0)} pt。全部買うと ${total} pt`,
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
