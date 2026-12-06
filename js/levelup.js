// レベルアップの3択（強化）: 候補の抽選・適用・描画・タップ判定
// 強化の効果は weapons.js の upgradeEffects() が、取った回数 game.up.n から計算する
const RARE_ID = 'churu';

// 候補の一覧。available で今取れるかを判定し、weight で当たりやすさを決める
function upgradeCandidates(game) {
  const U = CONFIG.upgrades;
  const n = game.up.n;
  const cnt = (id) => n[id] || 0;
  const list = [
    { id: 'rate', name: U.rate.name, desc: `最大連射 +${U.rate.add}発/秒`,
      weight: 1, available: () => cnt('rate') < U.rate.max },
    { id: 'cool', name: U.cool.name, desc: `耐えられる時間 +${U.cool.addSec}秒・冷却 −${U.cool.subSec}秒`,
      weight: 1, available: () => cnt('cool') < U.cool.max },
    { id: 'size', name: U.size.name, desc: '毛玉が大きくなる（×1.2）',
      weight: 1, available: () => cnt('size') < U.size.max },
    { id: 'boots', name: U.boots.name, desc: `移動速度 +${Math.round(U.boots.add * 100)}%`,
      weight: 1, available: () => cnt('boots') < U.boots.max },
    { id: 'magnet', name: U.magnet.name, desc: `おやつを拾う範囲 +${U.magnet.add}`,
      weight: 1, available: () => cnt('magnet') < U.magnet.max },
    { id: RARE_ID, name: U.churu.name, desc: `体力を ${U.churu.heal} 回復（レア）`,
      weight: U.churu.weight, available: () => true, rare: true },
  ];

  // 毛玉の派生（1回だけ取れる）
  for (const id of ['static', 'giant', 'long']) {
    const d = U[id];
    list.push({ id, name: d.name, desc: derivDesc(id), weight: 1, available: () => cnt(id) === 0 });
  }

  // サブ武器（最大2つ。持っているものはレベルアップ）
  for (const type of ['matatabi', 'laser', 'nekojarashi']) {
    const cfg = CONFIG.sub[type];
    const have = game.subs.get(type);
    list.push({
      id: 'sub_' + type,
      name: cfg.name,
      desc: have ? `Lv ${have.lv} → ${have.lv + 1}` : '新しく持つ（サブ武器）',
      weight: 1,
      available: () => game.subs.canAdd(type),
    });
  }
  return list.filter((c) => c.available());
}

function derivDesc(id) {
  const U = CONFIG.upgrades;
  if (id === 'static') return '当たった敵の近くにも電気が飛ぶ（半分のダメージ）';
  if (id === 'giant') return `毛玉がさらに大きく・ダメージ ×${U.giant.dmgMul}`;
  return '敵を1体すり抜ける';
}

// 重みつきで3つ選ぶ（同じものは出ない）
function buildChoices(game) {
  const pool = upgradeCandidates(game);
  const picked = [];
  while (picked.length < 3 && pool.length > 0) {
    let sum = 0;
    for (const c of pool) sum += c.weight;
    let r = Math.random() * sum;
    let idx = pool.length - 1;
    for (let i = 0; i < pool.length; i++) {
      r -= pool[i].weight;
      if (r <= 0) { idx = i; break; }
    }
    picked.push(pool.splice(idx, 1)[0]);
  }
  return picked;
}

// 選んだ強化を適用する
function applyChoice(game, choice) {
  const U = CONFIG.upgrades;
  if (choice.id.startsWith('sub_')) {
    game.subs.add(choice.id.slice(4));
  } else if (choice.id === RARE_ID) {
    game.player.hp = Math.min(game.player.maxHp, game.player.hp + U.churu.heal);
  } else {
    game.up.n[choice.id] = (game.up.n[choice.id] || 0) + 1;
  }
}

// ---- 描画・タップ判定（画面座標・CSSピクセル） ----
function levelUpCards(w, h, count) {
  const cw = Math.min(260, (w - 60) / 3);
  const ch = 150;
  const gap = 16;
  const total = count * cw + (count - 1) * gap;
  const x0 = (w - total) / 2;
  const y0 = h / 2 - ch / 2;
  const rects = [];
  for (let i = 0; i < count; i++) rects.push({ x: x0 + i * (cw + gap), y: y0, w: cw, h: ch });
  return rects;
}

function drawLevelUp(ctx, game, w, h) {
  const choices = game.levelUp.choices;
  ctx.save();
  ctx.fillStyle = 'rgba(5,4,14,0.7)';
  ctx.fillRect(0, 0, w, h);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffd34e';
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText(`レベルアップ！ Lv ${game.level}`, w / 2, h / 2 - 130);

  const rects = levelUpCards(w, h, choices.length);
  game.levelUp.rects = rects;
  const d = CONFIG.ui.btnDepth;
  choices.forEach((c, i) => {
    const r0 = rects[i];
    // ボタンと同じ立体: 下に厚み（縁）。選んだ時は上の面が沈む（ボタンと同じ押し感）
    const sink = d * (game.levelUp.pressI === i ? pressAmount(game.levelUp.pressAt) : 0);
    const r = { x: r0.x, y: r0.y + sink, w: r0.w, h: r0.h };
    ctx.fillStyle = c.rare ? '#6b4a8c' : '#232943';   // 厚み（縁）
    roundRectPath(ctx, r0.x, r0.y + d, r0.w, r0.h, 14);
    ctx.fill();
    ctx.fillStyle = c.rare ? '#4a3560' : '#3c4466';   // 上の面
    ctx.strokeStyle = c.rare ? '#ffd34e' : '#8fa0d0';
    ctx.lineWidth = 3;
    roundRectPath(ctx, r.x, r.y, r.w, r.h, 14);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText(`${i + 1}`, r.x + 18, r.y + 18);
    ctx.font = 'bold 19px sans-serif';
    ctx.fillText(c.name, r.x + r.w / 2, r.y + 52);
    ctx.font = '14px sans-serif';
    wrapText(ctx, c.desc, r.x + r.w / 2, r.y + 90, r.w - 28, 19);
    if (c.rare) {
      ctx.fillStyle = '#ffd34e';
      ctx.font = 'bold 12px sans-serif';
      ctx.fillText('★ レア', r.x + r.w / 2, r.y + r.h - 18);
    }
  });
  ctx.restore();
}

// タップした位置がどの候補かを返す（なければ -1）
function levelUpHit(game, x, y) {
  const rects = game.levelUp.rects || [];
  for (let i = 0; i < rects.length; i++) {
    const r = rects[i];
    if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return i;
  }
  return -1;
}

function roundRectPath(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

// 文字を幅に合わせて折り返して描く
function wrapText(ctx, text, cx, y, maxW, lineH) {
  let line = '';
  let yy = y;
  for (const ch of text) {
    const test = line + ch;
    if (ctx.measureText(test).width > maxW && line) {
      ctx.fillText(line, cx, yy);
      line = ch;
      yy += lineH;
    } else {
      line = test;
    }
  }
  if (line) ctx.fillText(line, cx, yy);
}
