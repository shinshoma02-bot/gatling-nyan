// 設定の画面。トップは「項目のボタン」だけ。各項目（操作方法・音・BGM・ボタン）は、その項目専用の画面で設定する。
// タイトルからも、ポーズからも同じ画面を使う（game.settingsFrom で、もどる先を決める）。
// 押した設定は、すぐ保存する。音量は今流れている曲・効果音で、すぐ大きさが分かる。

const SET_TITLES = { top: '設定', control: '操作方法', sound: '音・BGM', buttons: 'ボタンの大きさ', credit: 'クレジット・お問い合わせ' };

// 文字を幅に合わせて折り返す（日本語は文字の切れ目で折る）
function wrapJa(ctx, s, maxW) {
  const lines = [];
  let cur = '';
  for (const ch of s) {
    if (cur && ctx.measureText(cur + ch).width > maxW) { lines.push(cur); cur = ch; } else cur += ch;
  }
  if (cur) lines.push(cur);
  return lines;
}

// 設定の画面の配置。横長は、左に項目の一覧・右に試し場。縦長は、上に一覧・下に試し場
function settingsColumns(w, h) {
  const rowH = 52;
  const gap = 12;
  if (w > h) {
    const lw = Math.min(320, w * 0.4);
    const x = Math.max(12, w * 0.06);
    const px = x + lw + 26;
    return {
      list: { x, y: 110, w: lw, rowH, gap },
      desc: { x, y: 110 + 3 * (rowH + gap) + 6, w: lw },
      preview: { x: px, y: 110, w: w - px - 20, h: h - 130 },
    };
  }
  const bw = Math.min(460, w * 0.9);
  const x = (w - bw) / 2;
  const descY = 110 + 3 * (rowH + gap) + 8;
  return {
    list: { x, y: 110, w: bw, rowH, gap },
    desc: { x, y: descY, w: bw },
    preview: { x, y: descY + 84, w: bw, h: Math.max(190, h - (descY + 84) - 20) },
  };
}

// 試し場の中で、左右のスティックと発射ボタンの中心の位置
function previewPositions(r, R) {
  const cy = r.y + r.h / 2 + 10;
  return { left: { x: r.x + r.w * 0.25, y: cy }, right: { x: r.x + r.w * 0.75, y: cy }, R };
}

// 試し場: 今の操作方法で、実際の大きさのスティック・発射ボタンを出す（ゲームと同じ描き方）。触ると動く
function drawSettingsPreview(ctx, game, r) {
  game.settingsPreview = r;
  const pos = previewPositions(r, input.layout().R);
  const T = game.trial;
  const mode = game.save.control;
  ctx.save();
  ctx.fillStyle = 'rgba(12,10,28,0.78)';
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.beginPath();
  ctx.roundRect(r.x, r.y, r.w, r.h, 12);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#cfd6f0';
  ctx.font = `${FONT_BODY} 13px ${FONT_STACK}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('試し場（触って動かせます）', r.x + 14, r.y + 12);
  input.drawStick(ctx, pos.left, pos.R, T.L, '移動', !!T.L);
  if (mode === 'twin') {
    input.drawStick(ctx, pos.right, pos.R, T.R, '撃つ・ねらう', !!T.R);
  } else if (mode === 'auto') {
    input.drawFireButton(ctx, pos.right, pos.R * CONFIG.control.fireRadiusRatio, !!T.F);
  } else {
    ctx.fillStyle = '#cfd6f0';
    ctx.font = `${FONT_BODY} 13px ${FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('撃つのは自動です（ボタンはありません）', pos.right.x, pos.right.y);
  }
  ctx.restore();
}

// 試し場に触れた時: スティックや発射ボタンの位置なら、その指で動かす
function settingsTrialDown(game, x, y, id) {
  const r = game.settingsPreview;
  if (!r || x < r.x || x > r.x + r.w || y < r.y || y > r.y + r.h) return false;
  const pos = previewPositions(r, input.layout().R);
  const near = (c) => Math.hypot(x - c.x, y - c.y) <= pos.R * 1.4;
  const mode = game.save.control;
  if (near(pos.left) && !game.trial.L) game.trial.L = { id, x, y };
  else if (mode === 'twin' && near(pos.right) && !game.trial.R) game.trial.R = { id, x, y };
  else if (mode === 'auto' && near(pos.right) && !game.trial.F) game.trial.F = { id };
  return true;
}

function settingsTrialMove(e) {
  if (!game.trial) return;
  const pt = canvasPoint(canvas, e);
  for (const k of ['L', 'R']) {
    const t = game.trial[k];
    if (t && t.id === e.pointerId) { t.x = pt.x; t.y = pt.y; }
  }
}

function settingsTrialUp(e) {
  if (!game.trial) return;
  for (const k of ['L', 'R', 'F']) {
    const t = game.trial[k];
    if (t && t.id === e.pointerId) game.trial[k] = null;
  }
}
window.addEventListener('pointermove', settingsTrialMove);
window.addEventListener('pointerup', settingsTrialUp);
window.addEventListener('pointercancel', settingsTrialUp);

// 設定の画面の描き方（項目ごとに分ける）
function drawSettings(ctx, game, w, h) {
  drawTitleBackground(ctx, w, h);
  const page = game.settingsPage || 'top';
  game.buttons = [];
  game.settingsPreview = null;
  // 題名は、もどるボタンと重ならない行に置く
  text(ctx, SET_TITLES[page], w / 2, 66, `${FONT_HEAD} 22px ${FONT_STACK}`, '#ffffff', 'center');
  if (page === 'top') drawSettingsTop(ctx, game, w, h);
  else if (page === 'control') drawSettingsControl(ctx, game, w, h);
  else if (page === 'sound') drawSettingsSound(ctx, game, w, h);
  else if (page === 'buttons') drawSettingsButtons(ctx, game, w, h);
  else if (page === 'credit') drawSettingsCredit(ctx, game, w, h);
  // もどるは左上の角。項目の画面では一覧へ、トップでは元の画面へ
  game.buttons.push({ x: 12, y: 12, w: 112, h: 36, label: 'もどる', action: 'settingsBack' });
  for (const b of game.buttons) drawButton(ctx, b);
}

// トップ: 項目のボタンだけ（それぞれ、今の状態を一行で見せる）
function drawSettingsTop(ctx, game, w, h) {
  const bw = Math.min(460, w * 0.9);
  const x = (w - bw) / 2;
  const S = CONFIG.settings;
  const s = game.save;
  const rows = [
    { label: `操作方法：${CONFIG.control.names[s.control]}`, action: 'settingsPage:control' },
    { label: `音・BGM：BGM ${s.vol.bgm}%・効果音 ${s.vol.sfx}%`, action: 'settingsPage:sound' },
    { label: `ボタンの大きさ：${S.sizeNames[s.btnSize]}`, action: 'settingsPage:buttons' },
    { label: 'クレジット・お問い合わせ', action: 'settingsPage:credit' },
  ];
  // アプリ版だけ: 広告を消す（買い切り）。課金はまだつないでいないので、準備中（押せない）
  if (Ads.plugin()) rows.push({ label: '広告を消す（買い切り）：準備中', action: 'adsRemove', disabled: true });
  // 行の間隔は、画面の高さに合わせて詰める（4〜5行でも、下の端からはみ出さない）。広い画面では今と同じ 64px
  const step = Math.min(64, (h - 110 - 44) / rows.length);
  const rowH = Math.min(50, step - 10);
  rows.forEach((r, i) => game.buttons.push({ x, y: 110 + i * step, w: bw, h: rowH, label: r.label, action: r.action, disabled: !!r.disabled }));
  const hintY = 110 + (rows.length - 1) * step + rowH + 12;
  if (hintY + 16 <= h) text(ctx, '項目を選ぶと、その画面で設定できます', w / 2, hintY, `${FONT_BODY} 13px ${FONT_STACK}`, '#cfd6f0', 'center');
}

// クレジット・お問い合わせ: 製作と音楽（読むだけの文字）、お問い合わせは押すとメールアプリが開く
function drawSettingsCredit(ctx, game, w, h) {
  const C = CONFIG.credit;
  const bw = Math.min(460, w * 0.9);
  const x = (w - bw) / 2;
  [`製作：${C.maker}`, `音楽：${C.music}`].forEach((s, i) => {
    text(ctx, s, w / 2, 116 + i * 34, `${FONT_HEAD} 18px ${FONT_STACK}`, '#ffffff', 'center');
  });
  game.buttons.push({ x, y: 200, w: bw, h: 50, label: `お問い合わせ：${C.contact}`, action: 'contactMail' });
  text(ctx, 'お問い合わせを押すと、メールアプリが開きます', w / 2, 264, `${FONT_BODY} 13px ${FONT_STACK}`, '#cfd6f0', 'center');
}

// 操作方法: 3つから選ぶ。下に今の方法の説明。右（横長）か下（縦長）に試し場
function drawSettingsControl(ctx, game, w, h) {
  const L = settingsColumns(w, h);
  const cur = game.save.control;
  CONFIG.control.modes.forEach((id, i) => {
    const on = cur === id;
    game.buttons.push({
      x: L.list.x, y: L.list.y + i * (L.list.rowH + L.list.gap), w: L.list.w, h: L.list.rowH,
      label: on ? `${CONFIG.control.names[id]}（使用中）` : CONFIG.control.names[id],
      action: `ctrl:${id}`, disabled: on,
    });
  });
  drawDesc(ctx, CONFIG.control.descs[cur], L.desc);
  drawSettingsPreview(ctx, game, L.preview);
}

// ボタンの大きさ: 小・中・大から選ぶ。試し場で、大きさがその場で分かる
function drawSettingsButtons(ctx, game, w, h) {
  const L = settingsColumns(w, h);
  const cur = game.save.btnSize;
  CONFIG.settings.sizeIds.forEach((id, i) => {
    const on = cur === id;
    game.buttons.push({
      x: L.list.x, y: L.list.y + i * (L.list.rowH + L.list.gap), w: L.list.w, h: L.list.rowH,
      label: on ? `${CONFIG.settings.sizeNames[id]}（使用中）` : CONFIG.settings.sizeNames[id],
      action: `size:${id}`, disabled: on,
    });
  });
  drawDesc(ctx, '指で押しやすいのは大きいほう。画面を広く使いたいなら小さく', L.desc);
  drawSettingsPreview(ctx, game, L.preview);
}

// 説明文（幅に合わせて折り返す。字は読みやすい大きさ）
function drawDesc(ctx, s, box) {
  ctx.save();
  ctx.font = `${FONT_BODY} 13px ${FONT_STACK}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#cfd6f0';
  wrapJa(ctx, s, box.w).forEach((ln, i) => ctx.fillText(ln, box.x, box.y + i * 19));
  ctx.restore();
}

// 音: BGMと効果音を、別々に 0〜100%（10%刻み）。0%は消音
function drawSettingsSound(ctx, game, w, h) {
  const bw = Math.min(460, w * 0.9);
  const x = (w - bw) / 2;
  const V = CONFIG.settings;
  [['BGM（音楽）', 'bgm'], ['効果音', 'sfx']].forEach(([name, k], i) => {
    const y = 120 + i * 96;
    const v = game.save.vol[k];
    ctx.save();
    ctx.fillStyle = 'rgba(12,10,28,0.78)';
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.beginPath();
    ctx.roundRect(x, y, bw, 76, 12);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    // 名前と％は左に縦に並べる（右のボタンとは重ならない）
    text(ctx, name, x + 18, y + 20, `${FONT_HEAD} 16px ${FONT_STACK}`, '#ffffff', 'left');
    text(ctx, `${v}%`, x + 18, y + 42, `${FONT_NUM} 22px ${FONT_STACK}`, '#ffffff', 'left');
    game.buttons.push({ x: x + bw - 150, y: y + 16, w: 60, h: 44, label: '－', action: `vol:${k}:-1`, disabled: v <= 0 });
    game.buttons.push({ x: x + bw - 76, y: y + 16, w: 60, h: 44, label: '＋', action: `vol:${k}:1`, disabled: v >= 100 });
  });
  drawDesc(ctx, `0%で消音です。${V.volStep}%ずつ変えられます`, { x, y: 120 + 2 * 96 + 4, w: bw });
  drawDesc(ctx, '変えると、今流れている曲や効果音で、すぐ大きさが分かります', { x, y: 120 + 2 * 96 + 26, w: bw });
}
