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

  // 何度でも取れる小アップ（終盤の候補枯れ対策。常時候補。有限候補が尽きても、3択がちゅーるだけにならない）
  for (const id of ['minorPow', 'minorSpd', 'minorHp']) {
    list.push({ id, name: U[id].name, desc: minorDesc(id), weight: 1, available: () => true });
  }

  // サブ武器（最大 subMax 個。持っているものはレベルアップ）
  for (const type of ['matatabi', 'tabi', 'laser', 'nekojarashi']) {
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

// 小アップの説明（数字は CONFIG から）
function minorDesc(id) {
  const U = CONFIG.upgrades;
  if (id === 'minorPow') return `毛玉の威力 +${Math.round(U.minorPow.add * 100)}%`;
  if (id === 'minorSpd') return `移動速度 +${Math.round(U.minorSpd.add * 100)}%`;
  return `最大体力 +${U.minorHp.add}（今の体力も）`;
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
    // 体力の小アップは、最大と今の体力を両方 +add（取った回数は up.n に残り、次のランでは 0 から）
    if (choice.id === 'minorHp') {
      game.player.maxHp += U.minorHp.add;
      game.player.hp += U.minorHp.add;
    }
  }
}

// ---- 描画・タップ判定（画面座標・CSSピクセル） ----
// 強化ごとの見た目: 色（種類の色）・アイコン（このゲームのモチーフ）・今のレベルの文字
// 色分け: 銃の側（黄・鋼）／猫の側（ピンク・クリーム）／風（水色）／サブ武器（緑・赤・橙）
const UPGRADE_LOOK = {
  rate: { accent: '#ffd34e' },        // 連射＝銃弾（黄）
  cool: { accent: '#9fe3ff' },        // 冷却＝風の渦（水色）
  size: { accent: '#ffb3d1' },        // 毛玉の大きさ＝毛玉（ピンク）
  boots: { accent: '#ff9fc0' },       // 移動＝肉球（ピンク）
  magnet: { accent: '#ff7b7b' },      // おやつ磁石＝U字の磁石（赤）
  churu: { accent: '#ff7aa8' },       // 体力＝ハート（レア）
  static: { accent: '#ffe27a' },      // 静電気＝稲妻（黄）
  giant: { accent: '#ffb07a' },       // 巨大毛玉＝大きい毛玉（橙）
  long: { accent: '#fff1d6' },        // 長毛＝毛の長い毛玉（クリーム）
  minorPow: { accent: '#e6dcff' },    // 小アップ（何度でも）＝薄い紫（毛玉・肉球・ハートの絵を流用）
  minorSpd: { accent: '#e6dcff' },
  minorHp: { accent: '#e6dcff' },
  sub_matatabi: { accent: '#7ed957' },   // またたびボム＝葉（緑）
  sub_tabi: { accent: '#b8f08a' },       // またたび弾＝緑の玉（明るい緑）
  sub_laser: { accent: '#ff5d5d' },      // レーザー＝赤い点（赤）
  sub_nekojarashi: { accent: '#ffcf6b' }, // 猫じゃらし＝羽（橙）
};

// 今のレベル（取った回数）と、最大・文字
function upgradeLevel(game, c) {
  const U = CONFIG.upgrades;
  if (c.id.startsWith('sub_')) {
    const have = game.subs.get(c.id.slice(4));
    const lv = have ? have.lv : 0;
    return { lv, max: subMaxLv(c.id.slice(4)), text: lv === 0 ? 'はじめて持つ' : `Lv ${lv} → ${lv + 1}` };
  }
  if (c.id === RARE_ID) return { lv: 0, max: 1, text: 'その場で回復（レア）' };
  if (['static', 'giant', 'long'].includes(c.id)) return { lv: 0, max: 1, text: 'はじめて取る（1回だけ）' };
  if (['minorPow', 'minorSpd', 'minorHp'].includes(c.id)) {
    // 何度でも取れる: 今までに取った回数だけ表示（上限なし）
    return { lv: game.up.n[c.id] || 0, max: Infinity, text: '何度でも取れる' };
  }
  const lv = game.up.n[c.id] || 0;
  const max = U[c.id].max;
  return { lv, max, text: `Lv ${lv} → ${lv + 1}（最大 ${max}）` };
}

// 強化のアイコン（コードで描く。cx, cy が中心、s が大きさの目安）
function drawUpgradeIcon(ctx, id, cx, cy, s) {
  // 小アップは、もとの強化の絵を使う（毛玉・肉球・ハート）
  const alias = { minorPow: 'size', minorSpd: 'boots', minorHp: 'churu' };
  id = alias[id] || id;
  ctx.save();
  ctx.lineCap = 'round';
  if (id === 'rate') {
    // 銃弾が3発（真鍮の薬莢と、銀の弾先）
    for (const k of [-1, 0, 1]) {
      const x = cx + k * s * 0.5;
      ctx.fillStyle = '#e0b050';
      ctx.fillRect(x - s * 0.18, cy - s * 0.1, s * 0.36, s * 0.7);
      ctx.fillStyle = '#d9e0ee';
      ctx.beginPath();
      ctx.moveTo(x - s * 0.18, cy - s * 0.1);
      ctx.lineTo(x + s * 0.18, cy - s * 0.1);
      ctx.lineTo(x, cy - s * 0.7);
      ctx.closePath();
      ctx.fill();
    }
  } else if (id === 'cool') {
    // 風の渦（3本の弧）
    ctx.strokeStyle = '#9fe3ff';
    ctx.lineWidth = s * 0.16;
    for (const r of [0.35, 0.65]) {
      ctx.beginPath();
      ctx.arc(cx, cy, s * r, Math.PI * 0.9, Math.PI * 1.9);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(cx - s * 0.2, cy + s * 0.2, s * 0.2, 0, Math.PI * 2);
    ctx.stroke();
  } else if (id === 'size' || id === 'giant' || id === 'long') {
    // 毛玉（大きさの違い・毛の長さの違い）
    const big = id === 'giant';
    const r = big ? s * 0.8 : s * 0.6;
    ctx.fillStyle = id === 'giant' ? '#ffb07a' : id === 'long' ? '#fff1d6' : '#ffb3d1';
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = s * 0.12;
    const n = id === 'long' ? 6 : 8;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + 0.2;
      const len = id === 'long' ? s * 0.6 : s * 0.22;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
      ctx.lineTo(cx + Math.cos(a) * (r + len), cy + Math.sin(a) * (r + len));
      ctx.stroke();
    }
  } else if (id === 'boots') {
    // 肉球（大きな手のひら＋4つの指）
    ctx.fillStyle = '#ff9fc0';
    ctx.beginPath();
    ctx.ellipse(cx, cy + s * 0.22, s * 0.5, s * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();
    for (const k of [-0.55, -0.18, 0.18, 0.55]) {
      ctx.beginPath();
      ctx.arc(cx + k * s, cy - s * (Math.abs(k) > 0.4 ? 0.22 : 0.42), s * 0.2, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (id === 'magnet') {
    // おやつ磁石（U字）
    const r = s * 0.5;
    ctx.strokeStyle = '#ff7b7b';
    ctx.lineWidth = s * 0.3;
    ctx.beginPath();
    ctx.moveTo(cx - r, cy - s * 0.6);
    ctx.lineTo(cx - r, cy - s * 0.05);
    ctx.arc(cx, cy - s * 0.05, r, Math.PI, 0, true);
    ctx.lineTo(cx + r, cy - s * 0.6);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(cx - r - s * 0.15, cy - s * 0.66, s * 0.3, s * 0.2);
    ctx.fillRect(cx + r - s * 0.15, cy - s * 0.66, s * 0.3, s * 0.2);
  } else if (id === 'churu') {
    // ハート（体力）
    ctx.fillStyle = '#ff7aa8';
    ctx.beginPath();
    ctx.moveTo(cx, cy + s * 0.7);
    ctx.bezierCurveTo(cx - s * 1.1, cy + s * 0.05, cx - s * 0.6, cy - s * 0.85, cx, cy - s * 0.3);
    ctx.bezierCurveTo(cx + s * 0.6, cy - s * 0.85, cx + s * 1.1, cy + s * 0.05, cx, cy + s * 0.7);
    ctx.fill();
  } else if (id === 'static') {
    // 稲妻（静電気）
    ctx.fillStyle = '#ffe27a';
    ctx.beginPath();
    ctx.moveTo(cx + s * 0.15, cy - s * 0.8);
    ctx.lineTo(cx - s * 0.45, cy + s * 0.1);
    ctx.lineTo(cx - s * 0.02, cy + s * 0.1);
    ctx.lineTo(cx - s * 0.15, cy + s * 0.8);
    ctx.lineTo(cx + s * 0.45, cy - s * 0.1);
    ctx.lineTo(cx + s * 0.02, cy - s * 0.1);
    ctx.closePath();
    ctx.fill();
  } else if (id === 'sub_tabi') {
    // またたび弾: 緑の玉と、白い光
    ctx.fillStyle = '#8fdc5a';
    ctx.beginPath();
    ctx.arc(cx, cy, s * 0.42, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f1ffe0';
    ctx.beginPath();
    ctx.arc(cx - s * 0.14, cy - s * 0.14, s * 0.14, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#8fdc5a';
    ctx.lineWidth = s * 0.12;
    ctx.beginPath();
    ctx.arc(cx, cy, s * 0.78, Math.PI * 1.1, Math.PI * 1.7);
    ctx.stroke();
  } else if (id === 'sub_matatabi') {
    // またたび（葉）
    ctx.fillStyle = '#7ed957';
    ctx.beginPath();
    ctx.ellipse(cx, cy, s * 0.28, s * 0.7, Math.PI / 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#2f6b1f';
    ctx.lineWidth = s * 0.08;
    ctx.beginPath();
    ctx.moveTo(cx - s * 0.35, cy + s * 0.35);
    ctx.lineTo(cx + s * 0.35, cy - s * 0.35);
    ctx.stroke();
  } else if (id === 'sub_laser') {
    // レーザーポインター（赤い点と輪）
    ctx.fillStyle = 'rgba(255,93,93,0.3)';
    ctx.beginPath();
    ctx.arc(cx, cy, s * 0.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ff5d5d';
    ctx.beginPath();
    ctx.arc(cx, cy, s * 0.28, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffd0d0';
    ctx.lineWidth = s * 0.1;
    ctx.beginPath();
    ctx.arc(cx, cy, s * 0.5, 0, Math.PI * 2);
    ctx.stroke();
  } else if (id === 'sub_nekojarashi') {
    // 猫じゃらし（棒と羽）
    ctx.strokeStyle = '#8a5a2b';
    ctx.lineWidth = s * 0.1;
    ctx.beginPath();
    ctx.moveTo(cx - s * 0.45, cy + s * 0.75);
    ctx.lineTo(cx + s * 0.15, cy - s * 0.1);
    ctx.stroke();
    ctx.fillStyle = '#ffcf6b';
    ctx.beginPath();
    ctx.arc(cx + s * 0.3, cy - s * 0.35, s * 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fff3d0';
    ctx.lineWidth = s * 0.07;
    for (const a of [-0.8, -0.3, 0.2]) {
      ctx.beginPath();
      ctx.moveTo(cx + s * 0.3, cy - s * 0.35);
      ctx.lineTo(cx + s * 0.3 + Math.cos(a + 2) * s * 0.7, cy - s * 0.35 + Math.sin(a + 2) * s * 0.7);
      ctx.stroke();
    }
  }
  ctx.restore();
}

// カードの置き場所。横に3枚（広い画面）、または縦に並べる（スマホ幅）
function levelUpCards(w, h, count) {
  const gap = 16;
  const rects = [];
  if (w >= 520) {
    const cw = Math.min(260, (w - 60) / 3);
    const ch = 196;
    const total = count * cw + (count - 1) * gap;
    const x0 = (w - total) / 2;
    const y0 = h / 2 - ch / 2;
    for (let i = 0; i < count; i++) rects.push({ x: x0 + i * (cw + gap), y: y0, w: cw, h: ch, compact: false });
  } else {
    const cw = Math.min(320, w - 40);
    const ch = 92;
    const total = count * ch + (count - 1) * 12;
    const y0 = h / 2 - total / 2 + 20;
    for (let i = 0; i < count; i++) rects.push({ x: (w - cw) / 2, y: y0 + i * (ch + 12), w: cw, h: ch, compact: true });
  }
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
  ctx.font = `${FONT_HEAD} 26px ${FONT_STACK}`;
  const rects = levelUpCards(w, h, choices.length);
  const headY = rects.length && rects[0].compact ? rects[0].y - 34 : h / 2 - 130;
  ctx.fillText(`レベルアップ！ Lv ${game.level}`, w / 2, headY);

  game.levelUp.rects = rects;
  const d = CONFIG.ui.btnDepth;
  const now = performance.now();
  const at = game.levelUp.appearAt || 0;
  choices.forEach((c, i) => {
    // 出現: 少しずつずらして、下から浮かぶように出す（イーズアウト）
    const ei = easeOut((now - at - i * 60) / CONFIG.ui.appearMs);
    ctx.save();
    ctx.globalAlpha = ei;
    ctx.translate(0, (1 - ei) * 24);
    const r0 = rects[i];
    // ボタンと同じ立体: 下に厚み（縁）。選んだ時は上の面が沈む（ボタンと同じ押し感）
    const sink = d * (game.levelUp.pressI === i ? pressAmount(game.levelUp.pressAt) : 0);
    const r = { x: r0.x, y: r0.y + sink, w: r0.w, h: r0.h, compact: r0.compact };
    const look = UPGRADE_LOOK[c.id] || { accent: '#8fa0d0' };
    const accent = c.rare ? '#ffd34e' : look.accent;
    const lvl = upgradeLevel(game, c);
    ctx.fillStyle = '#232943';                         // 厚み（縁）
    roundRectPath(ctx, r0.x, r0.y + d, r0.w, r0.h, 14);
    ctx.fill();
    ctx.fillStyle = c.rare ? '#4a3560' : '#2b3150';    // 上の面
    ctx.strokeStyle = accent;
    ctx.lineWidth = 3;
    roundRectPath(ctx, r.x, r.y, r.w, r.h, 14);
    ctx.fill();
    ctx.stroke();

    // 番号（並びの順。1〜3）
    ctx.fillStyle = '#fff';
    ctx.font = `${FONT_NUM} 14px ${FONT_STACK}`;
    ctx.textAlign = 'left';
    ctx.fillText(`${i + 1}`, r.x + 12, r.y + 14);
    ctx.textAlign = 'center';

    if (!r.compact) {
      // 広い画面: アイコン → 強化名（大きく）→ 効果 → 今のレベル
      drawUpgradeIcon(ctx, c.id, r.x + r.w / 2, r.y + 52, 26);
      ctx.fillStyle = '#fff';
      ctx.font = `${FONT_BODY} 19px ${FONT_STACK}`;
      ctx.fillText(c.name, r.x + r.w / 2, r.y + 100);
      ctx.font = `${FONT_BODY} 14px ${FONT_STACK}`;
      wrapText(ctx, c.desc, r.x + r.w / 2, r.y + 124, r.w - 28, 18);
      ctx.fillStyle = accent;
      ctx.font = `${FONT_BODY} 13px ${FONT_STACK}`;
      ctx.fillText(lvl.text, r.x + r.w / 2, r.y + r.h - 20);
    } else {
      // 狭い画面: アイコン（左）→ 強化名 → 効果 → 今のレベル
      drawUpgradeIcon(ctx, c.id, r.x + 52, r.y + r.h / 2, 24);
      ctx.textAlign = 'left';
      ctx.fillStyle = '#fff';
      ctx.font = `${FONT_BODY} 18px ${FONT_STACK}`;
      ctx.fillText(c.name, r.x + 88, r.y + 24);
      ctx.font = `${FONT_BODY} 13px ${FONT_STACK}`;
      wrapText(ctx, c.desc, r.x + 88, r.y + 46, r.w - 100, 16);
      ctx.fillStyle = accent;
      ctx.font = `${FONT_BODY} 12px ${FONT_STACK}`;
      ctx.fillText(lvl.text, r.x + 88, r.y + r.h - 18);
      ctx.textAlign = 'center';
    }
    ctx.restore();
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
