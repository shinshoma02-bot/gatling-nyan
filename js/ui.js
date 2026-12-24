// 入力（タッチのツインスティック）、HUD（画面の数字・バー）、画面（タイトル・終わり）、音
// 操作はタッチだけ（キーボード・マウスの射撃やねらいは無い）
//  - 移動: 左下の移動スティック
//  - 射撃: 右下のねらいスティックを倒している間だけ撃つ
//  - ねらい: 右スティックを倒した方向。離すと自動ねらいに戻る
// Web版のPCブラウザでは、マウスのドラッグでスティックを動かす（タッチの代わり）
// スティックの外に触れても何も起きない（誤射を防ぐため、判定はスティックの土台の周りだけ）
// 画面の点（クライアント座標）→ キャンバス内の点（CSS px）。キャンバスは安全領域の中に置くので、その分を引く
// 描いている大きさ（CSS の幅・高さ）に合わせて換算する。見かけの拡縮が違っても、描いた位置と指の位置を一致させる
function canvasPoint(canvas, e) {
  const r = canvas.getBoundingClientRect();
  const sx = r.width ? canvas.clientWidth / r.width : 1;
  const sy = r.height ? canvas.clientHeight / r.height : 1;
  return { x: (e.clientX - r.left) * sx, y: (e.clientY - r.top) * sy };
}

class Input {
  constructor(canvas) {
    this.mode = 'twin';             // 操作方法: 'twin'（右スティックでねらう）・'auto'（発射ボタン）・'full'（移動だけ）
    this.stickL = null;             // 左スティック（移動）を押している指・マウス { id, x, y }（画面座標）
    this.stickR = null;             // 右スティック（射撃・ねらい・ツインのみ）を押している指・マウス { id, x, y }
    this.fireBtn = null;            // 発射ボタン（操作方法 auto）を押している指・マウス { id }
    this.scale = 1;                 // ボタンの大きさ（設定の小・中・大。土台の半径に掛ける）
    this.canvas = canvas;           // 判定は、描いているキャンバスの大きさに合わせる（安全領域で縮んでいても、ずれないように）

    // ウィンドウから離れたら、押しっぱなし扱いを解除
    window.addEventListener('blur', () => {
      this.stickL = null;
      this.stickR = null;
      this.fireBtn = null;
    });

    // 指（タッチ）と、PCのマウス（左ボタンのドラッグ）で、同じスティックを動かす
    canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const pos = this.layout();
      const pt = canvasPoint(canvas, e);
      // 判定は、スティックの土台の少し外まで。それ以外に触れても何もしない
      if (Math.hypot(pt.x - pos.left.x, pt.y - pos.left.y) <= pos.hitR) {
        this.stickL = { id: e.pointerId, x: pt.x, y: pt.y };
      } else if (Math.hypot(pt.x - pos.right.x, pt.y - pos.right.y) <= pos.hitR) {
        if (this.mode === 'twin') this.stickR = { id: e.pointerId, x: pt.x, y: pt.y };
        else if (this.mode === 'auto') this.fireBtn = { id: e.pointerId };
      }
    });
    // 動かすのは、押した指（マウス）だけ。キャンバスの外へ出ても追えるように window で受ける
    window.addEventListener('pointermove', (e) => {
      const pt = canvasPoint(canvas, e);
      if (this.stickL && e.pointerId === this.stickL.id) { this.stickL.x = pt.x; this.stickL.y = pt.y; }
      if (this.stickR && e.pointerId === this.stickR.id) { this.stickR.x = pt.x; this.stickR.y = pt.y; }
    });
    // 指を離す・マウスを離す（キャンバスの外で離しても止まるように window で受ける）
    const release = (e) => {
      if (this.stickL && e.pointerId === this.stickL.id) this.stickL = null;
      if (this.stickR && e.pointerId === this.stickR.id) this.stickR = null;   // 離すと射撃も止まる
      if (this.fireBtn && e.pointerId === this.fireBtn.id) this.fireBtn = null;
    };
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
  }

  // ボタンの大きさを変える（小・中・大。設定で選ぶ）
  setSize(id) {
    this.scale = CONFIG.settings.sizeScale[id] || 1;
  }

  // 操作方法を変える（押している指は、いったん離す）
  setMode(mode) {
    this.mode = mode;
    this.stickR = null;
    this.fireBtn = null;
  }

  // スティックの位置（画面の左下・右下に固定）。土台の半径 R、判定の半径 hitR（CSSピクセル）
  layout(w = this.canvas.clientWidth, h = this.canvas.clientHeight) {
    const R = Input.STICK_RADIUS * this.scale;
    const m = Input.STICK_MARGIN;
    return {
      R,
      hitR: R * 1.4,
      left: { x: m + R, y: h - m - R },
      right: { x: w - m - R, y: h - m - R },
    };
  }

  // 射撃: ツインは右スティックを倒している間、発射ボタンは押している間。完全自動は main.js が決める
  fire() {
    if (this.mode === 'twin') return this.stickR !== null;
    if (this.mode === 'auto') return this.fireBtn !== null;
    return false;
  }

  // ねらいの向き（ラジアン）: ツインで右スティックを倒した方向。倒していない・15%以内なら null（自動ねらい）
  aimAngle() {
    if (this.mode !== 'twin' || !this.stickR) return null;
    const R = this.layout().R;
    const base = this.layout().right;
    const dx = (this.stickR.x - base.x) / R;
    const dy = (this.stickR.y - base.y) / R;
    if (Math.hypot(dx, dy) <= Input.STICK_DEAD) return null;
    return Math.atan2(dy, dx);
  }

  // 移動方向を返す。x,y は -1〜1、斜めでも長さは1以下。スティックは中心から15%以内では動かない
  move() {
    let x = 0;
    let y = 0;

    if (this.stickL) {
      const R = this.layout().R;
      const base = this.layout().left;
      const dx = (this.stickL.x - base.x) / R;
      const dy = (this.stickL.y - base.y) / R;
      const d = Math.hypot(dx, dy);
      if (d > Input.STICK_DEAD) {
        // デッドゾーンの外を 0〜1 に割り直す（境目で急に動かないように）
        const m = Math.min(1, (d - Input.STICK_DEAD) / (1 - Input.STICK_DEAD));
        x += dx / d * m;
        y += dy / d * m;
      }
    }

    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    return { x, y };
  }

  // スティックと発射ボタンの描画。左は全部の操作方法で出す。右は、ツインならスティック、発射ボタンならボタン、完全自動なら無し
  drawControls(ctx, w, h) {
    const pos = this.layout(w, h);
    ctx.save();
    this.drawStick(ctx, pos.left, pos.R, this.stickL, '移動', false);
    if (this.mode === 'twin') {
      this.drawStick(ctx, pos.right, pos.R, this.stickR, '撃つ・ねらう', this.stickR !== null);
    } else if (this.mode === 'auto') {
      this.drawFireButton(ctx, pos.right, pos.R * CONFIG.control.fireRadiusRatio, this.fireBtn !== null);
    }
    ctx.restore();
  }

  // 発射ボタン（押している間は色が変わる）
  drawFireButton(ctx, c, r, pressed) {
    ctx.globalAlpha = pressed ? 0.55 : 0.28;
    ctx.fillStyle = pressed ? '#ff8a3c' : '#ffffff';
    ctx.beginPath();
    ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.6;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.globalAlpha = 0.95;
    ctx.fillStyle = '#ffffff';
    ctx.font = `${FONT_HEAD} 16px ${FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('発射', c.x, c.y);
  }

  drawStick(ctx, base, R, stick, label, active) {
    // 土台
    ctx.globalAlpha = active ? 0.4 : 0.22;
    ctx.fillStyle = active ? '#ff8a3c' : '#ffffff';
    ctx.beginPath();
    ctx.arc(base.x, base.y, R, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.5;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.stroke();
    // つまみ（指がある時は、指の方向へ R の中で動く）
    let kx = base.x;
    let ky = base.y;
    if (stick) {
      let dx = stick.x - base.x;
      let dy = stick.y - base.y;
      const d = Math.hypot(dx, dy);
      if (d > R) { dx = dx / d * R; dy = dy / d * R; }
      kx += dx;
      ky += dy;
    }
    ctx.globalAlpha = stick ? 0.85 : 0.4;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(kx, ky, R * 0.42, 0, Math.PI * 2);
    ctx.fill();
    // 名前（土台の上）
    ctx.globalAlpha = 0.8;
    ctx.fillStyle = '#ffffff';
    ctx.font = `${FONT_BODY} 13px ${FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText(label, base.x, base.y - R - 6);
  }
}

Input.STICK_RADIUS = 60;   // スティックの土台の半径（CSSピクセル）
Input.STICK_MARGIN = 24;   // 画面の端からの余白（CSSピクセル）
Input.STICK_DEAD = 0.15;   // 中心付近の遊び（半径に対する割合）。これより小さい傾きは無視する

// 文字の描画（影つき）
function text(ctx, s, x, y, font, color = '#fff', align = 'left') {
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'top';
  ctx.fillText(s, x, y);
}

// HUD: 時間・体力・ガトリングのゲージ（左上）、スコア・レベル（右上）、サブ武器・ボスの体力（画面の下と上）
// 縁取りつきの文字（黒い縁の上に白い文字。明るい背景でも読みやすい）
function outlinedText(ctx, s, x, y, font, color, align) {
  ctx.save();
  ctx.font = font;
  ctx.textAlign = align || 'left';
  ctx.textBaseline = 'top';
  ctx.shadowBlur = 0;
  ctx.lineJoin = 'round';
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#0b0a1a';
  ctx.strokeText(s, x, y);
  ctx.fillStyle = color || '#fff';
  ctx.fillText(s, x, y);
  ctx.restore();
}

// 肉球のアイコン（体力の印）。cx, cy が中心、s は大きさの目安
function drawPawIcon(ctx, cx, cy, s, color) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(cx, cy + s * 0.18, s * 0.42, s * 0.36, 0, 0, Math.PI * 2);
  ctx.fill();
  for (const [dx, dy] of [[-0.42, -0.2], [-0.14, -0.42], [0.14, -0.42], [0.42, -0.2]]) {
    ctx.beginPath();
    ctx.ellipse(cx + dx * s, cy + dy * s, s * 0.14, s * 0.18, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// 弾帯（バレットベルト）風の熱ゲージ。1つ1つの弾が、回転（熱）に合わせて黄色→赤に変わる
function drawHeatBelt(ctx, x, y, w, h, ratio, overheated) {
  const N = 16;
  const gap = 2;
  const segW = (w - gap * (N - 1)) / N;
  // 下地（鋼色の帯）
  ctx.fillStyle = 'rgba(20,22,36,0.7)';
  ctx.fillRect(x - 2, y - 2, w + 4, h + 4);
  const lit = ratio * N;
  for (let i = 0; i < N; i++) {
    const sx = x + i * (segW + gap);
    const fill = Math.min(1, Math.max(0, lit - i));   // 0〜1: この弾がどれくらい点いているか
    // 空の弾（鋼色の薬莢の形）
    ctx.fillStyle = '#4a5270';
    ctx.fillRect(sx, y, segW, h);
    if (fill > 0) {
      // 熱の色: 0 = 黄 → 1 = 赤
      const t = overheated ? 1 : Math.min(1, ratio);
      const c = mixColor('#f2c14e', '#e05050', t);
      ctx.fillStyle = c;
      ctx.fillRect(sx, y + h * (1 - fill), segW, h * fill);
      // 弾先の光（上の細い線）
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.fillRect(sx, y, segW, 2);
    }
  }
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(x, y, w, h);
}

// 2つの色を t（0〜1）で混ぜる
function mixColor(a, b, t) {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  const m = pa.map((v, i) => Math.round(v + (pb[i] - v) * t));
  return `rgb(${m[0]},${m[1]},${m[2]})`;
}

// HUDの下敷き（明るい床・ラグの上でも文字が読めるように、薄い暗い角丸の帯）
function hudPanel(ctx, x, y, w, h) {
  ctx.save();
  ctx.shadowBlur = 0;
  ctx.fillStyle = 'rgba(8,6,20,0.32)';
  roundRectPath(ctx, x, y, w, h, 10);
  ctx.fill();
  ctx.restore();
}

// 経験値バー（右上）の位置。おやつの数字はここへ飛ぶ（drawHud と同じ値を使う）
const HUD_XP = { w: 160, y: 62 };
function hudXpTarget(w) {
  return { x: w - 16 - HUD_XP.w / 2, y: HUD_XP.y + 4 };
}

function drawHud(ctx, game, w, h) {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.7)';
  ctx.shadowBlur = 4;
  // 左上（時間・HP・熱ゲージ）と右上（スコア・撃破・経験値）の下敷き。配置は変えない
  hudPanel(ctx, 6, 6, Math.min(260, w * 0.4) + 20, 112);
  hudPanel(ctx, w - 240, 6, 234, 74);

  // 残り時間（ステージの制限時間から減る。ふつうは10:00）
  const left = game.endless ? Math.floor(game.endlessT) : Math.max(0, Math.ceil(stageTimeLimit() - game.time));
  const mm = String(Math.floor(left / 60)).padStart(2, '0');
  const ss = String(left % 60).padStart(2, '0');
  outlinedText(ctx, `${mm}:${ss}`, 16, 12, `${FONT_NUM} 22px ${FONT_STACK}`);
  // 目標スコア（雨の公園など）: 時間の右に出す。届いたら黄色
  const target = stageTargetScore();
  if (target !== null && !game.endless) {
    const reached = game.score() >= target;
    outlinedText(ctx, `目標 ${target}${reached ? ' ✓' : ''}`, 100, 18, `${FONT_NUM} 13px ${FONT_STACK}`, reached ? '#ffd34e' : '#fff');
  }

  // 体力バー
  const p = game.player;
  const bw = Math.min(260, w * 0.4);
  const bh = 14;
  const bx = 16;
  const by = 46;
  ctx.shadowBlur = 0;
  // 肉球アイコン（体力が少ないと赤くなる）
  const low = p.hp <= p.maxHp * 0.3;
  const pawC = bx + 11;
  const barX = bx + 26;
  const barW = bw - 26;
  drawPawIcon(ctx, pawC, by + bh / 2, 22, low ? '#e05050' : '#ffb3d1');
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.fillRect(barX, by, barW, bh);
  ctx.fillStyle = Feedback.hpBlinkOn() ? '#ffffff' : low ? '#e05050' : '#6fd36f';
  ctx.fillRect(barX, by, barW * Math.min(1, Math.max(0, p.hp) / p.maxHp), bh);
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(barX, by, barW, bh);
  outlinedText(ctx, `HP ${Math.ceil(Math.max(0, p.hp))} / ${p.maxHp}`, barX, by + bh + 3, `${FONT_NUM} 12px ${FONT_STACK}`);

  // ガトリングの熱ゲージ（弾帯）
  const g = p.gatling;
  const gy = by + bh + 26;
  if (g.overheated) {
    drawHeatBelt(ctx, bx, gy, bw, bh, g.overheatLeft / g.overheatLength(), true);
    outlinedText(ctx, `オーバーヒート 残り ${g.overheatLeft.toFixed(1)} 秒`, bx, gy + bh + 3, `${FONT_NUM} 12px ${FONT_STACK}`);
  } else {
    drawHeatBelt(ctx, bx, gy, bw, bh, g.spin, false);
    const r = g.firing || g.spin > 0 ? g.rate().toFixed(1) : '0.0';
    outlinedText(ctx, `連射 ${r} 発/秒`, bx, gy + bh + 3, `${FONT_NUM} 12px ${FONT_STACK}`);
  }
  // オーバーヒートの始まりは熱ゲージを白く点滅させる（撃てない状態に入った合図）
  if (Feedback.heatBlinkOn()) {
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.fillRect(bx, gy, bw, bh);
  }

  // 右上: スコア・撃破数・レベル
  const rx = w - 16;
  outlinedText(ctx, `スコア ${game.score()}`, rx, 12, `${FONT_NUM} 20px ${FONT_STACK}`, '#fff', 'right');
  outlinedText(ctx, `撃破 ${game.enemies.kills}　Lv ${game.level}`, rx, 40, `${FONT_NUM} 13px ${FONT_STACK}`, '#fff', 'right');
  const xw = HUD_XP.w;
  const xy = HUD_XP.y;
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.fillRect(rx - xw, xy, xw, 8);
  ctx.fillStyle = '#ffb3d1';
  ctx.fillRect(rx - xw, xy, xw * game.xpRatio(), 8);
  ctx.strokeStyle = '#fff';
  ctx.strokeRect(rx - xw, xy, xw, 8);

  // 下: サブ武器（持っているもの）
  let sx = 16;
  const sy = h - 44;
  for (const s of game.subs.list) {
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(sx, sy, 170, 30);
    ctx.strokeStyle = '#fff';
    ctx.strokeRect(sx, sy, 170, 30);
    text(ctx, `${CONFIG.sub[s.type].name} Lv${s.lv}`, sx + 8, sy + 8, `${FONT_BODY} 13px ${FONT_STACK}`);
    sx += 180;
  }

  // 上の中央: ボスの体力
  const boss = game.enemies.list.find((e) => e.kind === 'boss');
  if (boss) {
    const bbw = Math.min(420, w * 0.6);
    const bx2 = (w - bbw) / 2;
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(bx2, 12, bbw, 14);
    ctx.fillStyle = '#c84a6a';
    ctx.fillRect(bx2, 12, bbw * Math.max(0, boss.hp) / boss.maxHp, 14);
    ctx.strokeStyle = '#fff';
    ctx.strokeRect(bx2, 12, bbw, 14);
    text(ctx, CONFIG.enemies.boss.name, w / 2, 30, `${FONT_BODY} 13px ${FONT_STACK}`, '#fff', 'center');
  }
  ctx.restore();
}

// ボタン: 画面座標の矩形。押せる範囲を返すために rect を保存する
// 押せそうな見た目の色（トンマナ: 主ボタンは、キーカラーの黄色。他は鋼色）
const BTN_COLORS = {
  primary: { top: '#ffd34e', lip: '#b9770e', text: '#2a1600', stroke: '#fff6d0' },
  normal: { top: '#3c4466', lip: '#232943', text: '#ffffff', stroke: '#07080f' },
  // 押せない（無効）: 立体感を落として灰色・文字もくすませる
  disabled: { top: '#4a4d57', lip: null, text: '#9a9ea8', stroke: null },
};

// LINEスタンプのボタン（タイトル・結果で共通）。無効のときは押せない・灰色
function lineButton() {
  const L = CONFIG.line;
  return { label: L.enabled ? L.enabledLabel : L.disabledLabel, action: 'line', disabled: !L.enabled };
}
const BTN_FONT = `${FONT_BODY} 18px ${FONT_STACK}`;

// 押した直後の沈み具合: 1（いちばん沈む）→ 0（元の高さ）。押してから pressMs で0になる
function pressAmount(pressedAt) {
  if (!pressedAt) return 0;
  const k = 1 - (performance.now() - pressedAt) / CONFIG.ui.pressMs;
  return Math.max(0, Math.min(1, k));
}

// 立体のボタン: 下に厚み（縁）があり、押すと上の面が縁の上まで沈む。文字は縁取りして読みやすく
// ボタンの文字の大きさ: 枠に収まる時は BTN_FONT のまま。長すぎる時だけ、枠（両側8pxずつ空けて）に入るまで小さくする（下限 11px）
function btnFont(ctx, label, boxW) {
  ctx.font = BTN_FONT;
  const tw = ctx.measureText(label).width;
  const maxW = boxW - 16;
  if (tw <= maxW) return;
  const px = Math.max(11, Math.floor(18 * maxW / tw));
  ctx.font = `${FONT_BODY} ${px}px ${FONT_STACK}`;
}

function drawButton(ctx, b) {
  // 押せないボタン: 厚み・白い縁・沈みをなくし、灰色の平らな面にする
  if (b.disabled) {
    const c = BTN_COLORS.disabled;
    ctx.save();
    ctx.fillStyle = c.top;
    ctx.beginPath();
    ctx.roundRect(b.x, b.y, b.w, b.h, 12);
    ctx.fill();
    btnFont(ctx, b.label, b.w);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = c.text;
    ctx.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2);
    ctx.restore();
    return;
  }
  const c = b.primary ? BTN_COLORS.primary : BTN_COLORS.normal;
  const d = CONFIG.ui.btnDepth;
  const sink = d * pressAmount(b.pressedAt);
  ctx.save();
  // 厚み（縁）: 上の面の下に、いつも見えている
  ctx.fillStyle = c.lip;
  ctx.beginPath();
  ctx.roundRect(b.x, b.y + d, b.w, b.h, 12);
  ctx.fill();
  // 上の面: 押すと沈む
  const y = b.y + sink;
  ctx.fillStyle = c.top;
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(b.x, y, b.w, b.h, 12);
  ctx.fill();
  ctx.stroke();
  // 文字（縁取り）
  btnFont(ctx, b.label, b.w);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 4;
  ctx.strokeStyle = c.stroke;
  ctx.strokeText(b.label, b.x + b.w / 2, y + b.h / 2);
  ctx.fillStyle = c.text;
  ctx.fillText(b.label, b.x + b.w / 2, y + b.h / 2);
  ctx.restore();
}

// ボタンを縦に並べた配置（中央寄せ）
// 秒を mm:ss にする（結果・タイトルで使う）
function mmssOf(sec) {
  return `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
}

// 強化画面: おやつポイントで、永続強化を買う（段階は maxLevel まで。買った分は次のプレイから効く）
function drawShop(ctx, game, w, h) {
  drawTitleBackground(ctx, w, h);
  const C = CONFIG.perm;
  const bw = Math.min(560, w * 0.92);
  const x0 = (w - bw) / 2;
  // 縦長は行を広く、横長（スマホを横に持った高さ）は行を細くして、6行（強化5つ＋ちゅーる持ち越し）とも画面に収める
  const tall = h >= 640;
  const rowH = tall ? 66 : 46;
  const gap = tall ? 10 : 4;
  // 横長: 上の見出しの下に、6行を詰めて入れる（最後の行まで画面の中に収まる）
  const y0 = tall ? h * 0.2 : 60;
  const headY = tall ? h * 0.12 : 8;
  text(ctx, `おやつポイント ${game.save.points}`, w / 2, headY, `${FONT_BODY} 20px ${FONT_STACK}`, '#ffe9a8', 'center');
  text(ctx, '強化した能力は次のゲームで有効になります', w / 2, headY + 26, `${FONT_BODY} 12px ${FONT_STACK}`, '#cfd6f0', 'center');
  game.buttons = [];
  PERM_IDS.forEach((id, i) => {
    const y = y0 + i * (rowH + gap);
    const lv = game.save.perm[id] || 0;
    const max = lv >= C.maxLevel;
    const price = max ? 0 : permPrice(id, lv);
    // 行の板
    ctx.save();
    ctx.fillStyle = 'rgba(12,10,28,0.78)';
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.beginPath();
    ctx.roundRect(x0, y, bw, rowH, 12);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    // 横長: 上の段に名前と段階（右側）、下の段に説明。買うボタンより左に収める
    const ny = tall ? 24 : 7;
    text(ctx, C[id].name, x0 + 18, y + ny, `${FONT_HEAD} ${tall ? 17 : 15}px ${FONT_STACK}`, '#ffffff', 'left');
    // 効果量の数字（1段階ごと）。Lv6 からは半分になる（ガイドのルールに書いてある）
    text(ctx, permStepText(id), x0 + 18, y + (tall ? ny + 20 : 28), `${FONT_BODY} 12px ${FONT_STACK}`, '#ffe9a8', 'left');
    // 段階（maxLevel 個の四角。買った分が塗られる）。Lv6 からの2段目は、色を変えて少し離す
    const T2 = C.tier2.from;
    const pipStep = 13;
    const pipsW = C.maxLevel * pipStep - 4 + 6;
    const pipsX = tall ? x0 + 18 : x0 + bw - 150 - 14 - pipsW;
    const pipsY = tall ? y + rowH - 14 : y + 13;
    for (let n = 0; n < C.maxLevel; n++) {
      const tier2 = n >= T2;
      ctx.fillStyle = n < lv ? (tier2 ? '#ff9a4e' : '#ffd34e') : 'rgba(255,255,255,0.2)';
      ctx.fillRect(pipsX + n * pipStep + (tier2 ? 6 : 0), pipsY, 9, 7);
    }
    // 買うボタン（右）。段階が最大か、ポイントが足りないときは押せない
    game.buttons.push({
      x: x0 + bw - 150, y: y + (rowH - 40) / 2, w: 132, h: 40,
      label: max ? 'MAX' : `${price}pt`,
      action: `buy:${id}`,
      disabled: max || game.save.points < price,
    });
  });
  // 一番下の行: ちゅーる持ち越し（おやつポイントで買う。次のプレイで使う）
  {
    const S = CONFIG.carryShop.churu;
    const y = y0 + PERM_IDS.length * (rowH + gap);
    const have = game.save.carry.churu;
    const full = have >= S.max;
    ctx.save();
    ctx.fillStyle = 'rgba(40,22,30,0.82)';
    ctx.strokeStyle = 'rgba(255,170,190,0.35)';
    ctx.beginPath();
    ctx.roundRect(x0, y, bw, rowH, 12);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    const ny = tall ? 24 : 7;
    text(ctx, S.name, x0 + 18, y + ny, `${FONT_HEAD} ${tall ? 17 : 15}px ${FONT_STACK}`, '#ffffff', 'left');
    text(ctx, S.desc, x0 + 18, y + (tall ? ny + 20 : 28), `${FONT_BODY} 12px ${FONT_STACK}`, '#cfd6f0', 'left');
    // 持っている本数（強化の段階と同じ場所に、max 個の四角。持っている分がピンクで塗られる）
    const pipsX = tall ? x0 + 18 : x0 + bw - 150 - 14 - (S.max * 13 - 4);
    const pipsY = tall ? y + rowH - 14 : y + 13;
    for (let n = 0; n < S.max; n++) {
      ctx.fillStyle = n < have ? '#ff9fb6' : 'rgba(255,255,255,0.2)';
      ctx.fillRect(pipsX + n * 13, pipsY, 9, 7);
    }
    game.buttons.push({
      x: x0 + bw - 150, y: y + (rowH - 40) / 2, w: 132, h: 40,
      label: full ? 'MAX' : `${S.price}pt`,
      action: 'carry:churu',
      disabled: full || game.save.points < S.price,
    });
  }
  // もどる（左上の角）と、初期化（右上の角）。初期化は、買った強化が1つも無いときは押せない
  const spent = permSpent();
  if (game.permConfirm) {
    // 確認: 「本当に初期化しますか？」。この間は、確認の2つのボタンだけ押せる（後ろの強化は押せない）
    drawPermConfirm(ctx, w, h, spent);
    const box = permConfirmBox(w, h);
    const by = box.y + box.h - 66;   // 板の中の下のほう
    game.buttons = confirmButtons(box, by, '初期化する', 'permResetYes', 'やめる', 'permResetNo');
  } else {
    game.buttons.push({ x: 12, y: 12, w: 112, h: 36, label: 'もどる', action: 'shopBack' });
    game.buttons.push({ x: w - 124, y: 12, w: 112, h: 36, label: '初期化', action: 'permReset', disabled: spent === 0 });
  }
  for (const b of game.buttons) drawButton(ctx, b);
}

// 初期化の確認の板の位置と大きさ（画面の真ん中）。描く場所とボタンの場所は、ここから決める
function permConfirmBox(w, h) {
  const bw = Math.min(480, w * 0.9);
  const bh = 190;
  return { x: (w - bw) / 2, y: h / 2 - bh / 2 - 10, w: bw, h: bh };
}

// 確認の板（後ろを暗くして、題・説明・2つのボタン）。説明は板の幅で折り返す
function drawConfirmPanel(ctx, w, h, title, body) {
  const box = permConfirmBox(w, h);
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(12,10,28,0.96)';
  ctx.strokeStyle = 'rgba(255,255,255,0.3)';
  ctx.beginPath();
  ctx.roundRect(box.x, box.y, box.w, box.h, 14);
  ctx.fill();
  ctx.stroke();
  ctx.font = `${FONT_BODY} 13px ${FONT_STACK}`;
  const lines = wrapJa(ctx, body, box.w - 40).slice(0, 2);
  ctx.restore();
  text(ctx, title, w / 2, box.y + 40, `${FONT_HEAD} 20px ${FONT_STACK}`, '#ffffff', 'center');
  lines.forEach((ln, i) => text(ctx, ln, w / 2, box.y + 74 + i * 22, `${FONT_BODY} 13px ${FONT_STACK}`, '#cfd6f0', 'center'));
}

// 確認の板の中の2つのボタン（板の幅に合わせる。狭い画面でも外へ出ない）
function confirmButtons(box, by, yesLabel, yesAction, noLabel, noAction) {
  const bw = (box.w - 50) / 2;
  return [
    { x: box.x + 20, y: by, w: bw, h: 48, label: yesLabel, action: yesAction },
    { x: box.x + 30 + bw, y: by, w: bw, h: 48, label: noLabel, action: noAction },
  ];
}

// 初期化の確認
function drawPermConfirm(ctx, w, h, spent) {
  drawConfirmPanel(ctx, w, h, '本当に初期化しますか？', `買った強化が全部なくなります（使ったおやつポイント ${spent} pt が戻ります）`);
}

// ランダムイベントの帯（始まりの2秒）と、残り時間の札（イベント中）
function drawEventHud(ctx, game, w, h) {
  const E = CONFIG.events;
  const b = game.eventBanner;
  if (b) {
    const ev = E[b.kind];
    const a = Math.max(0, Math.min(1, b.t / 0.2, (E.bannerSec - b.t) / 0.4));
    const bandH = 84;
    const y = h * 0.3;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.fillStyle = 'rgba(10,8,24,0.78)';
    ctx.fillRect(0, y, w, bandH);
    ctx.fillStyle = ev.color;
    ctx.fillRect(0, y, w, 4);
    ctx.fillRect(0, y + bandH - 4, w, 4);
    text(ctx, ev.name, w / 2, y + bandH / 2, `${FONT_BODY} 30px ${FONT_STACK}`, ev.color, 'center');
    ctx.restore();
  }
  if (game.event && game.screen === 'play') {
    const ev = E[game.event.kind];
    const label = `${ev.name}  あと${Math.ceil(game.event.left)}秒`;
    ctx.save();
    ctx.font = `${FONT_BODY} 14px ${FONT_STACK}`;
    const tw = ctx.measureText(label).width;
    const cw = tw + 24;
    ctx.fillStyle = 'rgba(10,8,24,0.7)';
    ctx.beginPath();
    ctx.roundRect(w / 2 - cw / 2, 10, cw, 26, 13);
    ctx.fill();
    text(ctx, label, w / 2, 23, `${FONT_BODY} 14px ${FONT_STACK}`, ev.color, 'center');
    ctx.restore();
  }
}

// 夜の公園: 画面を暗くして、猫のまわりだけ明るく残す（絵の上にかぶせる）
// 雨の公園: そのうえに雨を降らせる（部屋の中に斜めの線。時間はプレイの時計で進むので、ポーズ中は止まる）
function drawStageLight(ctx, game) {
  const cfg = stageCfg(game.stageId);
  if (game.screen !== 'play' || !game.player) return;
  if (cfg.rain) drawRain(ctx, cfg.rain, game.time);
  if (!cfg.dark) return;
  const p = game.player;
  const { inner, outer } = cfg.light;
  const g = ctx.createRadialGradient(p.x, p.y, inner, p.x, p.y, outer);
  g.addColorStop(0, 'rgba(5,6,20,0)');
  g.addColorStop(1, `rgba(5,6,20,${cfg.dark})`);
  ctx.save();
  ctx.fillStyle = g;
  ctx.fillRect(-4000, -4000, CONFIG.room.w + 8000, CONFIG.room.h + 8000);
  ctx.restore();
}

// 雨粒（部屋の座標で描く）。位置は番号から決めるので、毎フレーム同じ並びで流れる
function drawRain(ctx, R, t) {
  const W = CONFIG.room.w;
  const H = CONFIG.room.h;
  ctx.save();
  ctx.strokeStyle = R.color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 0; i < R.drops; i++) {
    const sp = R.speed * (0.8 + ((i * 37) % 10) / 25);     // 粒ごとに少し速さを変える
    const x = ((i * 137.5 + t * sp * 0.25) % (W + 200)) - 100;
    const y = ((i * 91.7) % (H + 120) + t * sp) % (H + 120) - 60;
    ctx.moveTo(x, y);
    ctx.lineTo(x - 7, y - 26);
  }
  ctx.stroke();
  ctx.restore();
}

function buttonLayout(w, h, labels, y0) {
  const bw = Math.min(280, w * 0.8);
  const bh = 48;
  const gap = 14;
  return labels.map((l, i) => ({ x: (w - bw) / 2, y: y0 + i * (bh + gap), w: bw, h: bh, ...l }));
}

// ステージ名の吹き出し（解放の案内）。ステージ名ボタンの近くに出す。横長は左向きの矢印でボタンを指す
function drawStageBubble(ctx, L, label, alpha) {
  const b = L.stageBubble;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = 'rgba(14,16,34,0.92)';
  ctx.strokeStyle = '#ffd34e';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(b.x, b.y, b.w, b.h, 10);
  ctx.fill();
  ctx.stroke();
  if (L.land) {   // 矢印（ボタン側）
    const ax = b.x, ay = b.y + b.h / 2;
    ctx.beginPath();
    ctx.moveTo(ax, ay - 7); ctx.lineTo(ax - 9, ay); ctx.lineTo(ax, ay + 7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  // 文字（吹き出しと同じ透明度）
  text(ctx, label, b.x + b.w / 2, b.y + (b.h - 14) / 2, `${FONT_BODY} 12px ${FONT_STACK}`, '#eef0fb', 'center');
  ctx.restore();
}

// タイトル画面
// 画像: キービジュアル（撃っている猫）・確定テロップ（飛翔中も同じ絵をぼかして使う）・アニメ用（フラッシュ・硝煙・薬莢）
// 登場: 右奥の遠くから駆けてくる → 滑って急停止 → 狙う → 銃口からロゴを1文字ずつ連射 → 最後に「にゃん」で完成
const TITLE_IMAGES = {
  cat: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((i) => loadImage(`assets/catfire-${i}.png`)),  // 960×960・左向き（猫の撃ち出し。1〜8=狙い、9〜12=撃ち出し）
  telop: loadImage('assets/logo-full.png'),       // 1674×619（収まった後のロゴ全体）
  pieces: [1, 2, 3, 4, 5, 6].map((i) => loadImage(`assets/logo-${i}.png`)),  // ロゴの部品（ガ・ト・リ・ン・グ・にゃん）
  flash: [1, 2, 3, 4, 5, 6].map((i) => loadImage(`assets/flash-${i}.png`)),  // 640×640・中心 (320,320)
  smoke: [1, 2, 3, 4].map((i) => loadImage(`assets/smoke-${i}.png`)),        // 480×480・中心 (240,240)
  shell: loadImage('assets/shell-1.png'),         // 160×160・薬莢
  runfront: CONFIG.title.runCycle.map((c) => loadImage(`assets/runfront-${c.n}.png`)),  // 960×960・3/4正面の走り（駆け足の5コマ）
  stop: loadImage('assets/runfront-stop.png'),    // 960×960・急停止のブレーキポーズ（横向き）
};
const TITLE_TELOP_RATIO = 619 / 1674;   // ロゴの絵の高さ÷幅

// ロゴに流れる光。ロゴの形の中だけを光らせる（小さな作業用キャンバスに、ロゴで型抜きした光を描く）
let LOGO_SHINE = null;
function logoShine(p) {
  const img = TITLE_IMAGES.telop;
  if (!img.complete || !img.naturalWidth) return null;
  if (!LOGO_SHINE) { LOGO_SHINE = document.createElement('canvas'); LOGO_SHINE.width = 837; LOGO_SHINE.height = 310; }
  const cv = LOGO_SHINE;
  const g = cv.getContext('2d');
  g.globalCompositeOperation = 'source-over';
  g.clearRect(0, 0, cv.width, cv.height);
  g.drawImage(img, 0, 0, cv.width, cv.height);
  g.globalCompositeOperation = 'source-in';
  const xc = cv.width * (-0.2 + 1.4 * p);
  const bw = cv.width * 0.1;
  const gr = g.createLinearGradient(xc - bw, 0, xc + bw, bw * 0.7);   // 少し斜め
  gr.addColorStop(0, 'rgba(255,255,255,0)');
  gr.addColorStop(0.5, 'rgba(255,255,255,1)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, cv.width, cv.height);
  return cv;
}

// 画面の配置（テロップ・キービジュアル・文字・ボタン）。画面の大きさから計算する
// 縦長（今まで通り）: テロップ → 猫 → 文字 → ボタンの列を、上から下へ重ねる
// 横長: 中央上にテロップを大きく、右寄りに猫、左に縦のボタンの列、右の下に操作の説明（画面の左右を使う）
function titleLayout(w, h) {
  const land = w > h;
  const tw = land ? Math.min(w * 0.7, h * 1.05, 600) : Math.min(w * 0.9, 560, h * 0.5);
  const th = tw * TITLE_TELOP_RATIO;
  const telopTop = land ? h * 0.04 : Math.max(h * 0.04, 54);   // 縦長は、右上のボタン（下端 48）の下から
  const telopBottom = telopTop + th;
  // 横長: 右上の「ガイド」ボタン（左端 w-244）にロゴが重なる時は、その分だけ左へ寄せる
  const telopCx = land ? Math.min(w / 2, w - 244 - 10 - tw * 0.5) : w / 2;
  let K;
  let ks;
  let kvX;
  let kvY;
  if (land) {
    K = Math.min(h * 0.55, w * 0.36);          // 猫の絵の一辺（px）。横長は右寄りに、足元を画面の下寄りに置く
    ks = K / 960;
    kvX = w * 0.62 - K / 2;
    kvY = h * 0.86 - 726 * ks;                 // 絵の中の 726 が猫の足元
  } else {
    K = Math.min(w * 0.92, h * 0.44 - (telopTop - h * 0.04) * 2);   // ロゴを下げた分は、猫を少し小さくして収める
    ks = K / 960;
    const contentTop = telopBottom + 52;       // 猫の頭が、テロップと文字の下からこれだけ空く
    kvY = contentTop - 233 * ks;               // 絵の中の 233 が猫の頭の上端
    kvX = (w - K) / 2;
  }
  // 撃ち出しの絵の描く位置: 絵の接地線を、猫の接地線（catFeetY）に合わせてずらす（今の猫の位置と同じになる）
  const catY = kvY + (CONFIG.title.catFeetY - CONFIG.title.catArtFeetY) * ks;
  // 銃口の位置（画面の座標）。コマごとに違う（絵の中の座標を、描く位置に合わせる）
  const muzzles = CONFIG.title.catMuzzle.map((m) => ({ x: kvX + m.x * ks, y: catY + m.y * ks }));
  // ボタンの置き場所: 横長は左の縦の列（はじめる・強化/ステージ・LINE）、縦長は猫の足元の下の列
  let btn;
  if (land) {
    const bw = Math.min(260, w * 0.3);
    const y1 = h - 16 - 172;
    btn = { x0: Math.max(16, Math.round(w * 0.05)), bw, y1, y2: y1 + 62, y3: y1 + 124 };
  } else {
    const bw = Math.min(280, w * 0.8);
    const y1 = kvY + 726 * ks + 14;
    btn = { x0: (w - bw) / 2, bw, y1, y2: y1 + 62, y3: y1 + 124 };
  }
  // 1日1回のボーナス（広告）: 横長は、ロゴに重ならない右上の段（重なるなら右下）。縦長は、ボタンの列の下
  const dailyW = 190;
  let daily;
  if (land) {
    const telopRight = telopCx + tw / 2;
    const dw = 236;   // 「広告を見ておやつ +30pt」が枠に収まる幅
    daily = w - 12 - dw >= telopRight + 8
      ? { x: w - 12 - dw, y: 56, w: dw, h: 34 }
      : { x: w - 12 - dw, y: h - 64, w: dw, h: 34 };
  } else {
    daily = { x: btn.x0, y: btn.y3 + 62, w: btn.bw, h: 48 };
  }
  // ハイスコア・おやつポイントのチップ（2行）。横長は猫の右側（作業台の上あたり）に縦に並べる。
  // 縦長は、テロップの下に横に2つ並べる（猫の頭の上）
  const CH = 40;
  let chips;
  if (land) {
    const cx0 = kvX + K * 0.95;
    const cw = Math.max(120, Math.min(190, w - cx0 - 12));
    const cy0 = h * 0.4;
    chips = [0, 1].map((i) => ({ x: cx0, y: cy0 + i * (CH + 6), w: cw, h: CH }));
  } else {
    const gap = 10;
    const cw = Math.min(260, (w * 0.9 - gap) / 2);
    const x0 = (w - (cw * 2 + gap)) / 2;
    const cy0 = telopBottom + 8;
    chips = [0, 1].map((i) => ({ x: x0 + i * (cw + gap), y: cy0, w: cw, h: CH }));
  }
  const chipsBottom = Math.max(...chips.map((c) => c.y + c.h));
  return {
    land,
    w,
    telop: { cx: telopCx, cy: telopTop + th / 2, w: tw, h: th },
    chips,
    kv: { x: kvX, y: kvY, size: K, k: ks },
    catY,                                        // 撃ち出しの絵の上端（画面の y）
    muzzles,
    muzzle: muzzles[CONFIG.title.catShotFrame - 1],   // テロップを打ち出す位置（打ち出しのコマ）
    btn,
    daily,
    // 解放のヒントとエンドレスの記録（ボタンの下）。横長は猫の足元の下（中央は猫の下に合わせる）
    hintY: land ? chipsBottom + 14 : btn.y3 + 66,
    hintX: land ? chips[0].x + chips[0].w / 2 : w / 2,
    // ステージ名ボタン（右の半分）と、解放の吹き出し（タップの時だけ出る）。横長はボタンの右、縦長は下（LINEの下）
    stageBtn: { x: btn.x0 + (btn.bw - 14) / 2 + 14, y: btn.y2, w: (btn.bw - 14) / 2, h: 48 },
    stageBubble: land
      ? { x: btn.x0 + (btn.bw - 14) / 2 + 14 + (btn.bw - 14) / 2 + 12, y: btn.y2 + 4, w: 230, h: 40 }
      : { x: (w - 230) / 2, y: btn.y3 + 66, w: 230, h: 40 },
  };
}

// タイトルの LINE ボタンの置き場所（ボタンの列の3行目）
function titleLineButtons(w, h, L) {
  return [{ ...lineButton(), x: L.btn.x0, y: L.btn.y3, w: L.btn.bw, h: 48 }];
}

// 猫のコマ（catfire の番号 0〜11 = 1〜12）と、フラッシュのコマ（0〜5、無ければ -1）を、時刻から決める
// 止まった後: 狙い（1〜8）を 80ms/コマで進める → 打ち出し（9）→ 咆哮・反動（10・11）→ 収まりかけ（12）→ 通常（1）
// 収まった後は、待機中の短い連射（9→10→11→12→1）を一定間隔で
function catPose(t) {
  const T = CONFIG.title;
  const aimStart = T.runSec + T.stopSec;               // 止まった後、狙い（1コマ目）から
  const shot = T.catShotFrame - 1;                     // 打ち出しのコマ（0始まり。9コマ目 = 8）
  const launch = T.launchSec;
  const land = launch + T.flySec;
  const flashAt = (s) => (s >= 0 && s < 6 * T.flashFrameSec ? Math.floor(s / T.flashFrameSec) : -1);
  if (t < aimStart) return { idx: 0, flashIdx: -1 };
  if (t < launch) {
    // 狙い: 1〜8 を順に（打ち出しの直前のコマまで）
    return { idx: Math.min(shot - 1, Math.floor((t - aimStart) / T.catFrameSec)), flashIdx: -1 };
  }
  // 連射: 撃つたびに 9→10 と反動。最後の「にゃん」は 9→10→11→12 と大きく吠える
  const lt = t - launch;
  const shotFrames = TITLE_IMAGES.cat.length - shot;   // 打ち出し〜収まりかけ（9〜12 の4コマ）
  const n = T.shotAt.length;
  let k = 0;
  while (k + 1 < n && lt >= T.shotAt[k + 1]) k++;
  const since = lt - T.shotAt[k];
  const flashIdx = since < 6 * 0.022 ? Math.floor(since / 0.022) : -1;
  if (k < n - 1) {
    const ready = lt >= T.shotAt[n - 1] - 0.14;        // 「にゃん」の前に、ひと呼吸ためる
    return { idx: ready ? shot - 1 : shot + (since < T.catFrameSec ? 0 : 1), flashIdx };
  }
  if (since < shotFrames * T.catFrameSec * 1.4) {
    return { idx: shot + Math.floor(since / (T.catFrameSec * 1.4)), flashIdx: flashAt(since) };
  }
  const st = t - land - 0.6;                           // 収まってから少し間をあける
  if (st >= 0) {
    const u = st % T.sparkEverySec;
    const seq = [shot, shot + 1, shot + 2, shot + 3, 0];   // 9→10→11→12→1
    const step = Math.floor(u / T.catBurstStepSec);
    if (step < seq.length) return { idx: seq[step], flashIdx: flashAt(u), burst: u };
  }
  return { idx: 0, flashIdx: -1 };
}

// 登場の前半: 右奥の遠くから駆けてきて、滑りながら急停止する。打ち出し前（launchSec より前）だけ使う
// 戻り値: 絵・足元の位置（画面）・絵の一辺の大きさ・絵の中の支点（頭の中心 x・足元 y）・浮く高さ・反り・縦の伸び
function runPose(t, L) {
  const T = CONFIG.title;
  const K = L.kv.size;
  const home = { x: L.kv.x + T.runHeadX * L.kv.k, y: L.kv.y + T.catFeetY * L.kv.k };   // 定位置（頭の真下の地面）
  if (t < T.runSec) {
    // 遠近: 一定の速さで近づくと、大きさは距離に反比例する（近くなるほど、ぐっと大きくなる）
    const p = Math.max(0, t / T.runSec);
    const scale = 1 / (1 / T.runStartScale + (1 - 1 / T.runStartScale) * p);
    const e = (scale - T.runStartScale) / (1 - T.runStartScale);
    const i = Math.floor(t * T.runFps) % T.runCycle.length;
    const c = T.runCycle[i];
    return {
      img: TITLE_IMAGES.runfront[i],
      x: (home.x + K * T.stopSlide) * e + L.w * T.runFromX * (1 - e),
      y: home.y + K * T.runFromY * (1 - e),
      scale,
      size: K * scale * (T.runHeadW / c.head),
      ax: c.x, ay: c.feet, hop: c.hop * L.kv.k * scale, lean: 0, sy: 1,
    };
  }
  if (t < T.runSec + T.stopSec) {
    const q = (t - T.runSec) / T.stopSec;
    const e = easeOut(q);
    return {
      img: TITLE_IMAGES.stop,
      x: home.x + K * T.stopSlide * (1 - e), y: home.y, scale: 1, size: K * T.stopScale,
      ax: 205, ay: T.runFeetY, hop: 0,
      lean: T.stopLean * Math.cos(q * Math.PI * 1.5) * (1 - q), sy: 1 - 0.07 * Math.sin(Math.PI * Math.min(1, q * 1.6)),
    };
  }
  return null;
}

// 登場の音: 時刻が prev から cur までの間にあるものを鳴らす（音OFFなら Sound が鳴らさない）
function titleSoundsBetween(prev, cur) {
  const T = CONFIG.title;
  const launch = T.launchSec;
  const land = launch + T.flySec;
  const between = (e) => prev < e && e <= cur;
  if (between(0.02)) Sound.play('titleWind');
  const stepRate = T.runFps / 2.5;
  for (let n = 0; n / stepRate < T.runSec; n++) if (between(n / stepRate)) Sound.play('titleStep');
  T.shotAt.forEach((s) => { if (between(launch + s)) Sound.play('titleShot'); });
  if (between(launch + T.shotAt[T.shotAt.length - 1] + 0.02)) Sound.play('titleWhoosh');
  // 狙いのコマ（2〜8）ごとに、銃のラチェットの音（打ち出しの前）
  const aimStart = T.runSec + T.stopSec;
  for (let k = 1; k <= T.catShotFrame - 2; k++) {
    if (between(aimStart + k * T.catFrameSec)) Sound.play('titleRatchet');
  }
  if (between(land)) Sound.play('titleLand');
}

// 着地の揺れ（画面全体を少し揺らす）
function titleShake(s) {
  const T = CONFIG.title;
  if (s < 0 || s > T.shakeSec) return { x: 0, y: 0 };
  const a = T.shakeAmp * Math.exp(-s * 8);
  return { x: a * Math.sin(s * 70), y: a * 0.6 * Math.cos(s * 55) };
}

// イーズアウト（最初が速く、だんだん減速）。UIの出現・出入りはこれにそろえる
function easeOut(p) {
  const q = Math.min(1, Math.max(0, p));
  return 1 - Math.pow(1 - q, 3);
}

// タイトルの登場が完全に終わる時刻（秒）。これより前のタップ・キーは「スキップ」になる
function titleIntroEnd() {
  const T = CONFIG.title;
  return T.launchSec + T.flySec + Math.max(T.shellSec, T.textFadeSec) + 0.05;
}

function easeOutBack(p) {
  const c = 1.4;
  return 1 + (c + 1) * Math.pow(p - 1, 3) + c * Math.pow(p - 1, 2);
}

// 部品 i の姿（lt: 最初の1発からの秒数）。銃口から飛び出し、行き過ぎるくらい大きくなって、定位置にドンとはまる
// 戻り値: 中心の位置・大きさ・回転・進み具合 p（まだ撃っていなければ null）
function logoPiecePose(i, lt, L) {
  const T = CONFIG.title;
  const s = lt - T.shotAt[i];
  if (s < 0) return null;
  const last = i === T.shotAt.length - 1;
  const p = Math.min(1, s / (last ? T.flySec - T.shotAt[i] : T.pieceFlySec));
  const b = T.logoPieces[i];
  const k = L.telop.w / 1674;
  const to = { x: L.telop.cx - L.telop.w / 2 + (b.x + b.w / 2) * k, y: L.telop.cy - L.telop.h / 2 + (b.y + b.h / 2) * k };
  const from = L.muzzles[CONFIG.title.catShotFrame - 1];
  const e = 1 - Math.pow(1 - p, 2.2);
  let scale = 0.05 + 0.95 * easeOutBack(p);
  if (!last && p >= 1) { const u = s - T.pieceFlySec; scale = 1 + 0.1 * Math.exp(-u * 13) * Math.sin(u * 34); }   // はまった後の、ぷるっとした揺れ
  return {
    p, scale,
    x: from.x + (to.x - from.x) * e,
    y: from.y + (to.y - from.y) * e - Math.sin(Math.PI * p) * L.telop.h * 0.22,   // 少し山なり
    rot: (last ? -0.35 : (i % 2 ? 1 : -1) * 1.1) * Math.pow(1 - p, 1.5),
  };
}

// 背景: 夜の工房の専用の絵（1920×1080）を、画面いっぱいに（中央で切る）。ゲーム本編のステージ絵は使わない
const TITLE_BG = loadImage('assets/title-bg-v1.png');
function drawTitleBackground(ctx, w, h) {
  const img = TITLE_BG;
  ctx.fillStyle = '#07060d';
  ctx.fillRect(0, 0, w, h);
  if (img && img.complete && img.naturalWidth) {
    const sc = Math.max(w / img.naturalWidth, h / img.naturalHeight);
    const dw = img.naturalWidth * sc;
    const dh = img.naturalHeight * sc;
    ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
  }
  ctx.fillStyle = `rgba(7,6,13,${CONFIG.title.bgDim})`;
  ctx.fillRect(0, 0, w, h);
}

// 猫の周りに漂う薬莢・毛玉（ゆっくり回る。数は少なく、後ろに描く）
function drawTitleDrift(ctx, L, t, land) {
  const T = CONFIG.title;
  const fade = Math.min(1, Math.max(0, (t - land - 0.2) / 0.8));
  if (fade <= 0) return;
  const K = L.kv.size;
  const cx = L.kv.x + K / 2;
  const cy = L.kv.y + K / 2;
  for (let i = 0; i < T.driftCount; i++) {
    const dir = i % 2 ? 1 : -1;
    const ang = i * 2.399 + t * (0.07 + 0.02 * (i % 3)) * dir;   // ゆっくり回る
    // 横長は、薬莢・毛玉を左右へ広げて回す（画面の横の空白を埋める）。縦長は猫の周りだけ
    const rx = L.land ? L.telop.w * (0.62 + 0.14 * ((i * 0.37) % 1)) : K * (0.42 + 0.08 * ((i * 0.37) % 1));
    const ry = K * (0.30 + 0.06 * ((i * 0.61) % 1));
    const x = cx + Math.cos(ang) * rx;
    const y = cy + Math.sin(ang) * ry + Math.sin(t * 0.9 + i) * K * 0.02;
    const a = 0.55 * fade;
    if (i % 2 === 0) {
      const sz = K * (L.land ? 0.1 : 0.07);   // 横長は、左右へ広げた分だけ少し大きく（見えやすく）
      drawCentered(ctx, TITLE_IMAGES.shell, x, y, sz, sz, a, t * 0.6 + i);
    } else {
      // 毛玉（銃の毛玉と同じ見た目を、図形で小さく）
      const r = K * (L.land ? 0.05 : 0.035);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.translate(x, y);
      ctx.rotate(t * 0.8 + i);
      ctx.fillStyle = '#d98a3d';
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(90,40,10,0.7)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.6, 0.3, 4.2);
      ctx.moveTo(-r * 0.8, 0);
      ctx.lineTo(r * 0.8, 0);
      ctx.stroke();
      ctx.restore();
    }
  }
}

// 背景の明かり: 猫の後ろの暖かい光。複数の周期を足して、ゆらぎを不規則に見せる（見た目だけ）
function drawTitleGlow(ctx, L, t, w, h) {
  const G = CONFIG.title.glow;
  const cx = L.kv.x + L.kv.size / 2;
  const cy = L.kv.y + L.kv.size / 2;
  const r = L.kv.size * G.radius * (1 + 0.03 * Math.sin(t * 3.1));
  const a = G.alpha * (1 + 0.18 * Math.sin(t * 2.3) + 0.1 * Math.sin(t * 6.1 + 1.3) + 0.06 * Math.sin(t * 13.7 + 0.4));
  const g = ctx.createRadialGradient(cx, cy, r * 0.1, cx, cy, r);
  g.addColorStop(0, `rgba(255,190,110,${Math.max(0, a).toFixed(3)})`);
  g.addColorStop(1, 'rgba(255,190,110,0)');
  ctx.save();
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

// 画像を、中心 (cx, cy) に、幅 w・高さ h で描く（回転させる場合は rot）
function drawCentered(ctx, img, cx, cy, w, h, alpha = 1, rot = 0) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(cx, cy);
  if (rot) ctx.rotate(rot);
  ctx.drawImage(img, -w / 2, -h / 2, w, h);
  ctx.restore();
}

// 猫の足元の影（つぶれた丸）
function drawCatShadow(ctx, x, y, r, a) {
  if (r <= 0) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, 0.13);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
  g.addColorStop(0, `rgba(4,5,16,${0.55 * a})`);
  g.addColorStop(0.7, `rgba(4,5,16,${0.35 * a})`);
  g.addColorStop(1, 'rgba(4,5,16,0)');
  ctx.fillStyle = g;
  ctx.fillRect(-r, -r, r * 2, r * 2);
  ctx.restore();
}

function drawImageSafe(ctx, img, x, y, w, h) {   // 読み込めていない絵は描かない
  if (img && img.complete && img.naturalWidth) ctx.drawImage(img, x, y, w, h);
}

function drawTitle(ctx, game, w, h) {
  const T = CONFIG.title;
  const t = game.titleT || 0;
  const L = titleLayout(w, h);
  const launch = T.launchSec;
  const land = launch + T.flySec;
  const lt = t - launch;

  ctx.save();
  drawTitleBackground(ctx, w, h);
  drawTitleGlow(ctx, L, t, w, h);   // 背景の明かり（猫の後ろ。弱くゆらぐ）

  // 揺れ（着地のとき）は絵とテロップだけに効かせる（ボタンは動かさない）
  const sh = titleShake(t - land);
  // 走りの足音ごとの、小さな揺れ（足音と同じ間隔）
  let kx = 0;
  let ky = 0;
  if (t < T.runSec) {
    const stepRate = T.runFps / 2.5;
    const n = Math.floor(t * stepRate);
    const since = t - n / stepRate;
    const amp = T.stepKick * Math.exp(-since * 35);
    kx = amp * 0.3 * (n % 2 ? -1 : 1);
    ky = amp * (n % 2 ? 1 : -0.6);
  }
  // 1発ごとの揺れ
  let kick = 0;                                  // 撃った反動（1 → 0）
  if (lt >= 0 && t < land) {
    for (const s of T.shotAt) if (lt >= s) kick = Math.exp(-(lt - s) * 22);
    kx += T.shotShake * kick * Math.sin(lt * 190);
    ky += T.shotShake * kick * Math.cos(lt * 150);
  }
  // 猫が近づくと画面がわずかに寄る（猫の位置を中心に。打ち出しの後に元へ戻る）
  // 寄った後は、打ち出しまでその大きさを保つ（回る・止まる間に戻らないように）
  let zoom = 1;
  if (t < launch) zoom = 1 + T.zoomAmt * Math.pow(Math.min(1, t / T.runSec), 2);
  else if (t < land) zoom = 1 + T.zoomAmt * (1 - Math.min(1, Math.max(0, (t - launch) / T.flySec)));
  const zc = { x: L.kv.x + L.kv.size / 2, y: L.kv.y + L.kv.size / 2 };
  ctx.save();
  ctx.translate(sh.x + kx, sh.y + ky);
  if (zoom !== 1) {
    ctx.translate(zc.x, zc.y);
    ctx.scale(zoom, zoom);
    ctx.translate(-zc.x, -zc.y);
  }

  // 走り: スピード線（右から左へ流れる。走り終わりに薄くなる）
  if (t < T.runSec) {
    const fade = 1 - t / T.runSec;
    ctx.strokeStyle = `rgba(255,255,255,${(0.22 * fade).toFixed(3)})`;
    ctx.lineWidth = 2;
    for (let i = 0; i < T.speedLines; i++) {
      const y = h * (0.12 + 0.4 * ((i * 0.37 + 0.1) % 1));
      const len = 60 + 50 * ((i * 0.61) % 1);
      const x = w + 60 - ((t * 700 + i * 170) % (w + 220));
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + len, y);
      ctx.stroke();
    }
  }

  // 漂う薬莢・毛玉（猫の後ろ）
  drawTitleDrift(ctx, L, t, land);

  // 猫: 打ち出しの前は、右奥から走って来て止まる。打ち出し後は、発射アニメのコマ
  const run = t < launch ? runPose(t, L) : null;
  const pose = catPose(t);
  if (run) {
    // 土煙: 走った跡に残る。急停止では多めに、進む先（左）へ巻き上がる
    for (let k = 0; k * T.dustEverySec < Math.min(t, T.runSec + T.stopSec * 0.6); k++) {
      const born = k * T.dustEverySec;
      const age = t - born;
      if (age < 0 || age > T.dustLifeSec) continue;
      const rp = runPose(born, L);
      const skid = born >= T.runSec;
      const u = L.kv.size * rp.scale;
      const size = u * (skid ? 0.26 : 0.15 + 0.06 * ((k * 0.7) % 1)) * (0.6 + age * 1.6);
      const a = Math.min(1, age * 10) * (1 - age / T.dustLifeSec) * (skid ? 0.6 : 0.45);
      drawCentered(ctx, TITLE_IMAGES.smoke[Math.min(3, Math.floor(age / 0.12))],
        rp.x + u * (skid ? -0.05 - age * 0.5 : 0.28 + age * 0.15), rp.y - size * 0.3 - age * 0.12 * u, size, size, a);
    }
    const shW = L.kv.size * run.scale * 0.36 * (1 - Math.min(0.3, run.hop / (L.kv.size * run.scale) * 4));
    drawCatShadow(ctx, run.x + L.kv.size * run.scale * 0.24, run.y, shW, Math.min(1, t / 0.15));
    // 近くまで来たら、薄い残像を後ろに引く（速さの表現）
    const ghosts = t < T.runSec ? [2, 1, 0] : [0];
    for (const g of ghosts) {
      const rp = g ? runPose(Math.max(0, t - g * 0.03), L) : run;
      const q = rp.size / 960;
      ctx.save();
      ctx.globalAlpha = Math.min(1, t / 0.15) * (g ? 0.16 / g * Math.min(1, run.scale * 1.5) : 1);
      ctx.translate(rp.x, rp.y - rp.hop);
      ctx.transform(1, 0, -rp.lean, rp.sy, 0, 0);
      drawImageSafe(ctx, rp.img, -rp.ax * q, -rp.ay * q, rp.size, rp.size);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  } else if (t >= land + T.idleSec && pose.idx === 0 && pose.burst === undefined) {
    // 待機中の猫: 呼吸（ごく小さく縮んで膨らむ）と、足元を支点にした小さな揺れ。絵の変形だけ
    const size = L.kv.size;
    const fx = L.kv.x + size / 2;
    const fy = L.kv.y + T.catFeetY * (size / 960);
    const br = Math.sin(((t - land) * Math.PI * 2) / T.idleBreathSec);
    const sway = T.idleSwayRad * Math.sin(((t - land) * Math.PI * 2) / T.idleSwaySec);
    ctx.globalAlpha = 1;
    drawCatShadow(ctx, L.kv.x + size * 0.48, fy, size * 0.36, 1);
    ctx.save();
    ctx.translate(fx, fy);
    ctx.rotate(sway);
    ctx.scale(1 - T.idleBreathAmp * 0.5 * br, 1 + T.idleBreathAmp * br);
    ctx.drawImage(TITLE_IMAGES.cat[pose.idx], -size / 2, L.catY - fy, size, size);
    ctx.restore();
  } else {
    ctx.globalAlpha = 1;
    const back = kick * T.shotKick * L.kv.size;
    // 狙いの間は、撃つ直前ほど細かくふるえる
    const aim = t < launch ? Math.pow(Math.max(0, (t - T.runSec - T.stopSec) / (launch - T.runSec - T.stopSec)), 2) : 0;
    const tremble = aim * L.kv.size * 0.006 * Math.sin(t * 160);
    drawCatShadow(ctx, L.kv.x + L.kv.size * 0.48, L.kv.y + T.catFeetY * L.kv.k, L.kv.size * 0.36, 1);
    ctx.drawImage(TITLE_IMAGES.cat[pose.idx], L.kv.x + back + tremble, L.catY, L.kv.size, L.kv.size);
    // ため: 銃口に光が集まる
    if (aim > 0) {
      const m = L.muzzles[pose.idx];
      const r = L.kv.size * (0.05 + 0.16 * aim);
      const g = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, r);
      g.addColorStop(0, `rgba(255,250,215,${0.95 * aim})`);
      g.addColorStop(0.35, `rgba(255,190,70,${0.55 * aim})`);
      g.addColorStop(1, 'rgba(255,140,30,0)');
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = g;
      ctx.fillRect(m.x - r, m.y - r, r * 2, r * 2);
      ctx.fillStyle = 'rgba(255,225,140,0.9)';
      for (let i = 0; i < 8; i++) {                       // まわりから吸い寄せられる火の粉
        const q = 1 - (((t - T.runSec) * 3.2 + i * 0.381) % 1);
        const an = i * 2.4;
        const d = r * 0.4 + q * L.kv.size * 0.24;
        ctx.beginPath();
        ctx.arc(m.x + Math.cos(an) * d, m.y + Math.sin(an) * d, L.kv.size * 0.006 * (1.4 - q), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  // 硝煙: 飛んでいる間、銃口から出て後ろに残る（テロップより先に描く）。出た時のコマの銃口から
  for (let k = 0; ; k++) {
    const born = launch + k * T.smokeEverySec;
    if (born > land + 0.2) break;
    const age = t - born;
    if (age < 0 || age > T.smokeLifeSec) continue;
    const bm = L.muzzles[catPose(born).idx];
    const a = Math.min(1, age * 6) * (1 - age / T.smokeLifeSec) * 0.85;
    const img = TITLE_IMAGES.smoke[Math.min(3, Math.floor(age / 0.33))];
    const size = L.kv.size * (0.5 + 0.35 * age / T.smokeLifeSec);
    drawCentered(ctx, img, bm.x + age * 30 * L.kv.k, bm.y - age * 22 * L.kv.k, size, size, a);
  }

  // フラッシュ（flash-1〜6 のコマ再生）: 打ち出しの瞬間と、待機中の連射の時。表示中のコマの銃口に重ねる
  if (pose.flashIdx >= 0) {
    const fm = L.muzzles[pose.idx];
    const big = lt >= T.shotAt[T.shotAt.length - 1];
    const size = L.kv.size * (pose.burst !== undefined ? 0.6 : big ? 0.95 : 0.55);
    drawCentered(ctx, TITLE_IMAGES.flash[pose.flashIdx], fm.x, fm.y, size, size);
  }

  // ロゴ: 1文字ずつ銃口から飛び出して定位置にはまり、最後の「にゃん」で完成する
  if (lt >= 0) {
    const tp = { x: L.telop.cx, y: L.telop.cy };
    if (t >= land) {
      // 収まった後、小さく1回弾んで落ち着く（上へはねて、少し大きくなり、戻る）
      let scale = 1;
      let by = 0;
      const ls = t - land;
      if (ls >= 0 && ls < T.bounceSec) {
        const u = ls / T.bounceSec;
        const b = Math.sin(Math.PI * u) * (1 - u * 0.5);
        scale = 1 + T.bounceScale * b;
        by = -T.bounceH * L.telop.h * b;
      }
      // 収まった後は、小さく浮いたり沈んだりする（弾みが終わってから、ゆっくり入る）
      if (ls >= T.bounceSec) {
        const wIn = Math.min(1, (ls - T.bounceSec) / 0.3);
        by += wIn * T.floatH * L.telop.h * Math.sin((2 * Math.PI * ls) / T.floatSec);
      }
      const tw = L.telop.w * scale;
      const th = L.telop.h * scale;
      drawCentered(ctx, TITLE_IMAGES.telop, tp.x, tp.y + by, tw, th, 1);
      // たまに、光がスッと左から右へ流れる（テロップの中だけ）
      if (ls >= T.bounceSec) {
        const cyc = (ls - T.bounceSec) % T.sweepEverySec;
        if (cyc < T.sweepSec) {
          const shine = logoShine(cyc / T.sweepSec);
          if (shine) {
            ctx.save();
            ctx.globalAlpha = T.sweepAlpha;
            ctx.drawImage(shine, tp.x - tw / 2, tp.y + by - th / 2, tw, th);
            ctx.restore();
          }
        }
      }
    } else {
      T.logoPieces.forEach((b, i) => {
        const k = L.telop.w / 1674;
        for (const g of [2, 1, 0]) {                       // 飛んでいる間は、後ろに残像を引く
          const pp = logoPiecePose(i, lt - g * 0.022, L);
          if (!pp || (g && pp.p >= 1)) continue;
          drawCentered(ctx, TITLE_IMAGES.pieces[i], pp.x, pp.y, b.w * k * pp.scale, b.h * k * pp.scale, g ? 0.28 / g : 1, pp.rot);
        }
        // はまった瞬間の火花
        const pp = logoPiecePose(i, lt, L);
        const u = lt - T.shotAt[i] - T.pieceFlySec;
        if (pp && i < T.logoPieces.length - 1 && u >= 0 && u < 0.2) {
          const r = b.w * k * (0.55 + u * 2.2);
          ctx.save();
          ctx.strokeStyle = `rgba(255,226,140,${1 - u / 0.2})`;
          ctx.lineWidth = Math.max(1.5, b.w * k * 0.03);
          ctx.beginPath();
          for (let j = 0; j < 8; j++) {
            const an = j * Math.PI / 4 + 0.3;
            ctx.moveTo(pp.x + Math.cos(an) * r, pp.y + Math.sin(an) * r);
            ctx.lineTo(pp.x + Math.cos(an) * r * 1.25, pp.y + Math.sin(an) * r * 1.25);
          }
          ctx.stroke();
          ctx.restore();
        }
      });
    }
  }

  // 薬莢: 着地のときに数個、回転しながら飛び散る
  const ls = t - land;
  if (ls >= 0 && ls < T.shellSec) {
    const ox = L.telop.cx;
    const oy = L.telop.cy + L.telop.h * 0.25;
    for (let i = 0; i < T.shellCount; i++) {
      const ang = -Math.PI / 2 + (i - (T.shellCount - 1) / 2) * 0.42;
      const sp = (260 + 70 * (i % 3)) * L.kv.k * 3;
      const x = ox + Math.cos(ang) * sp * ls;
      const y = oy + Math.sin(ang) * sp * ls + 0.5 * 900 * L.kv.k * 3 * ls * ls;
      drawCentered(ctx, TITLE_IMAGES.shell, x, y, 40, 40, 1 - ls / T.shellSec, ls * (9 + i * 2));
    }
  }
  // 待機中の連射の薬莢: 連射の始まりから、銃口の少し上へはねる
  if (pose.burst !== undefined) {
    const bm = L.muzzles[pose.idx];
    for (let i = 0; i < 3; i++) {
      const u = pose.burst;
      const x = bm.x + (i - 1) * 16 + u * 60 * L.kv.k * 3;
      const y = bm.y - u * 120 * L.kv.k * 3 + 0.5 * 900 * L.kv.k * 3 * u * u;
      drawCentered(ctx, TITLE_IMAGES.shell, x, y, 26, 26, Math.max(0, 1 - u / 0.6), u * (7 + i * 3));
    }
  }
  ctx.restore();   // 揺れ・寄りここまで

  // 撃ち出しの瞬間: 画面全体が一瞬明るくなる（フラッシュの明かり）
  [0, T.shotAt[T.shotAt.length - 1]].forEach((s, i) => {
    const u = (lt - s) / T.flashLightSec;
    if (u < 0 || u >= 1) return;
    ctx.fillStyle = `rgba(255,236,190,${(T.flashLight[i] * (1 - u)).toFixed(3)})`;
    ctx.fillRect(0, 0, w, h);
  });

  // 文字（テロップの下）。登場が収まってから、ふわっと出す（走る猫・飛ぶテロップと重ならないように）
  const textA = easeOut((t - land) / T.textFadeSec);
  ctx.globalAlpha = textA;
  // ハイスコア・おやつポイント: ラベルと数字の2行のチップ（数字は太く大きく）
  const chipRows = [['ハイスコア', game.hiscore], ['おやつポイント', game.save.points]];
  L.chips.forEach((c, i) => {
    ctx.save();
    ctx.fillStyle = 'rgba(14,16,34,0.78)';
    ctx.strokeStyle = '#ffd34e';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(c.x, c.y, c.w, c.h, 12);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    const [lbl, val] = chipRows[i];
    text(ctx, lbl, c.x + 12, c.y + (c.h - 14) / 2, `${FONT_BODY} 12px ${FONT_STACK}`, '#ffe9a8', 'left');
    text(ctx, `${val}`, c.x + c.w - 12, c.y + (c.h - 26) / 2, `${FONT_HEAD} 22px ${FONT_STACK}`, '#ffffff', 'right');
  });
  // 解放の案内: 次のステージが、どれをクリアすれば開くか。常時は出さず、ステージ名をタップした時だけ吹き出しで少し出す
  const lockedI = STAGE_IDS.findIndex((id) => !game.save.unlocked[id]);
  if (lockedI > 0 && game.stageHintAt !== null) {
    const age = (performance.now() - game.stageHintAt) / 1000;
    const shown = CONFIG.title.stageHintSec;
    if (age >= 0 && age < shown) {
      const prev = stageCfg(STAGE_IDS[lockedI - 1]).name;
      const next = stageCfg(STAGE_IDS[lockedI]).name;
      const fade = Math.min(1, (shown - age) / 0.6);   // 最後の0.6秒で消える
      drawStageBubble(ctx, L, `「${prev}」をクリアで「${next}」が開く`, fade * textA);
    }
  }
  // エンドレスの最長生存時間（このステージ）
  const bestSec = game.save.endless[game.stageId] || 0;
  if (bestSec > 0) {
    text(ctx, `エンドレス最長 ${mmssOf(bestSec)}`, L.hintX, L.hintY, `${FONT_BODY} 12px ${FONT_STACK}`, '#aab', 'center');
  }
  ctx.globalAlpha = 1;

  // ボタン（猫の下）。登場が終わるまでは出さず、押せない（その間のタップはスキップになる）
  ctx.globalAlpha = textA;
  // ボタン: 1行目「はじめる」、2行目「強化」と「ステージ」（半分ずつ）、3行目 LINE。音は右上の角
  if (t >= titleIntroEnd()) {
    const open = STAGE_IDS.filter((id) => game.save.unlocked[id]);
    const cur = stageCfg(game.stageId).name;
    const { bw, x0, y1, y2 } = L.btn;
    const half = (bw - 14) / 2;
    game.buttons = [
      { x: x0, y: y1, w: bw, h: 48, label: 'はじめる', action: 'start', primary: true },
      { x: x0, y: y2, w: half, h: 48, label: '強化', action: 'shop' },
      { x: x0 + half + 14, y: y2, w: half, h: 48, label: open.length > 1 ? `${cur} ▶` : cur, action: 'stage' },   // 開いているのが1つだけの時も、押せる見た目のまま（押しても切り替え先が無いので何も起きない）
      ...titleLineButtons(w, h, L),
      ...(Ads.available(game.save) ? [{
        ...L.daily,
        label: dailyClaimable() ? `広告を見ておやつ +${CONFIG.ads.dailyPt}pt` : '今日のボーナスは受け取り済み',
        action: 'dailyAd',
        disabled: !dailyClaimable() || game.dailyBusy,
      }] : []),
      { x: w - 124, y: 12, w: 112, h: 36, label: '設定', action: 'settings' },
      { x: w - 244, y: 12, w: 112, h: 36, label: 'ガイド', action: 'guide' },
      // Game Center のランキング（アプリ版でサインイン済みの時だけ。Web版・未サインインでは出さない）
      ...(GameCenter.canShowBoards() ? [{ x: 12, y: 12, w: 112, h: 36, label: CONFIG.gamecenter.buttonLabel, action: 'gcBoards' }] : []),
    ];
  } else {
    game.buttons = [];
  }
  for (const b of game.buttons) {
    // 「はじめる」だけ、押していない間にごく小さく脈打つ（押した時の沈みは drawButton のまま）
    if (b.action === 'start' && pressAmount(b.pressedAt) === 0) {
      const k = 1 + T.startPulseAmp * (0.5 + 0.5 * Math.sin((2 * Math.PI * t) / T.startPulseSec));
      const cx = b.x + b.w / 2;
      const cy = b.y + b.h / 2;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(k, k);
      ctx.translate(-cx, -cy);
      drawButton(ctx, b);
      ctx.restore();
    } else {
      drawButton(ctx, b);
    }
  }
  ctx.globalAlpha = 1;

  // 利用条件の表記（BGMの作者。小さく右下の隅に）
  ctx.save();
  ctx.globalAlpha = 0.7;
  // 文字の上端を基準に描くので、下の余白（11px の文字 + 余白 8px）を空けて、下端で切れないように置く
  text(ctx, CONFIG.bgm.credit, w - 12, h - 22, `${FONT_BODY} 11px ${FONT_STACK}`, '#e8e8f0', 'right');
  ctx.restore();

  // 操作の説明は、タイトルには出さない（操作方法は設定・ガイドで見られる）
  game.titleHelpBox = null;
  ctx.restore();
}

// やられた（復活の画面）: 後ろの世界は止めたまま。広告を見ると、体力が半分で戻る（1ランに1回）
function drawRevive(ctx, game, w, h) {
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
  outlinedText(ctx, 'やられた…', w / 2, h * 0.16, `${FONT_HEAD} 36px ${FONT_STACK}`, '#9fb0d0', 'center');
  outlinedText(ctx, `広告を見ると、体力が半分で戻ります（${CONFIG.ads.revive.invulSec}秒は無敵）`, w / 2, h * 0.16 + 46, `${FONT_BODY} 15px ${FONT_STACK}`, '#eef0fb', 'center');
  outlinedText(ctx, 'このランは、1回だけ復活できます', w / 2, h * 0.16 + 70, `${FONT_BODY} 13px ${FONT_STACK}`, '#ccd3ee', 'center');
  game.buttons = endButtonLayout(w, h, [
    { label: '広告を見て復活', action: 'reviveAd', primary: true },
    { label: 'リザルトへ', action: 'reviveSkip' },
  ], h * 0.5);
  for (const b of game.buttons) drawButton(ctx, b);
}

// 広告を見た後の報酬の選択（A・B・C）。C を選んだら、ルーレット（回す → 受け取る）へ
function drawAdPanel(ctx, game, w, h) {
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.6)';
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
  if (game.roulette) return drawRoulette(ctx, game, w, h);
  const top = h * 0.22;
  outlinedText(ctx, '報酬を選ぶ（1つだけ）', w / 2, top, `${FONT_HEAD} 24px ${FONT_STACK}`, '#ffd34e', 'center');
  const d = `${FONT_BODY} 13px ${FONT_STACK}`;
  outlinedText(ctx, 'A: このランのおやつを2倍 ／ B: 次のランをちゅーる1本つきで', w / 2, top + 34, d, '#eef0fb', 'center');
  outlinedText(ctx, 'C: ルーレットを回して、ランダムに1つ受け取る', w / 2, top + 54, d, '#eef0fb', 'center');
  game.buttons = endButtonLayout(w, h, [
    { label: 'A　おやつ2倍', action: 'pickDouble' },
    { label: 'B　ちゅーる持ち越し', action: 'pickChuru' },
    { label: 'C　ルーレット', action: 'pickRoulette', primary: true },
  ], top + 84);
  for (const b of game.buttons) drawButton(ctx, b);
}

// ルーレット: 回すと、項目が次々に切り替わって、最後に当たりが出る。結果は回す前に決めてある
function drawRoulette(ctx, game, w, h) {
  const R = game.roulette;
  const now = performance.now();
  const done = rouletteDone(now);
  const spinning = !!R.spinAt && !done;
  const items = CONFIG.ads.roulette.items;
  let label = 'ルーレット';
  if (done) label = R.item.label;
  else if (spinning) label = items[Math.floor((now - R.spinAt) / 90) % items.length].label;
  outlinedText(ctx, 'ルーレット', w / 2, h * 0.2, `${FONT_HEAD} 26px ${FONT_STACK}`, '#ffd34e', 'center');
  outlinedText(ctx, label, w / 2, h * 0.42, `${FONT_HEAD} 26px ${FONT_STACK}`, done ? '#ffd34e' : '#eef0fb', 'center');
  if (done) game.buttons = endButtonLayout(w, h, [{ label: '受け取る', action: 'rouletteGet', primary: true }], h * 0.6);
  else if (spinning) game.buttons = [];
  else game.buttons = endButtonLayout(w, h, [{ label: '回す', action: 'rouletteSpin', primary: true }], h * 0.6);
  for (const b of game.buttons) drawButton(ctx, b);
}

// 終わりの画面（ゲームオーバー・クリア）
// ねらいのガイド: 手動ねらいで撃っている間だけ、猫からねらいの方向へ薄い点線を短く出す
function aimGuideOn(p) {
  return p.gatling.manual && p.gatling.firing;
}

// ワールドの座標で描く（猫の中心から、ねらいの方向へ）
function drawAimGuide(ctx, p) {
  if (!aimGuideOn(p)) return;
  const a = p.gatling.aim;
  const len = CONFIG.gatling.aimGuideLen;
  ctx.save();
  ctx.strokeStyle = 'rgba(255,240,200,0.45)';
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.setLineDash([5, 7]);
  ctx.beginPath();
  ctx.moveTo(p.x + Math.cos(a) * 36, p.y + Math.sin(a) * 36);
  ctx.lineTo(p.x + Math.cos(a) * (36 + len), p.y + Math.sin(a) * (36 + len));
  ctx.stroke();
  ctx.restore();
}

// 終わりの画面（クリア／ゲームオーバー）。猫の絵は既存の絵を使う
// 出現: 見出し → 結果の数字 → 数・記録 → ボタンの順に、イーズアウトで少しずつ出す
// 結果の称号: 点数で段階を決める（表示用。点数の計算は変えない）
function resultTitle(score) {
  let t = CONFIG.result.titles[0];
  for (const x of CONFIG.result.titles) if (score >= x.min) t = x;
  return t;
}

// 終わりの画面のボタン。縦長は縦に並べる（今まで通り）。横長は、高さが足りないので一列に並べて、画面の外へ出ないようにする
function endButtonLayout(w, h, items, y0) {
  if (w <= h) return buttonLayout(w, h, items, y0);
  const gap = 14;
  const n = items.length;
  const bw = Math.min(260, (w * 0.92 - gap * (n - 1)) / n);
  const total = bw * n + gap * (n - 1);
  const x0 = (w - total) / 2;
  return items.map((it, i) => ({ x: x0 + i * (bw + gap), y: y0, w: bw, h: 48, ...it }));
}

// 終わりの画面の中央の列（上から順に、重ならないように詰めて置く）。
// 文字の高さは「文字の大きさ × 1.25」で数える。全部がボタンの上に入らない時は、列の全体を同じ割合で縮める
function endColumn(w, h, cleared, hasRec, hasCorner, btnBlock) {
  const R = CONFIG.result;
  const cap = cleared ? R.clearCatPx : R.overCatPx;
  const LH = 1.25;
  // 縦長で隅のボタン（広告の2倍）と重ならないように、上を空ける
  const top = w <= h && hasCorner ? 60 : h * 0.03;
  // [文字の大きさ, 上の余白] の並び（猫の下から）
  const rows = [
    ['head', cleared ? 40 : 36, 0],
    ['line', 16, 4],
    ['scoreLbl', 15, 10],
    ['score', 52, 0],
    ['statLbl', 14, 12],
    ['statVal', 30, 0],
    ['tier', 24, 12],
    ['rec', hasRec ? 22 : 16, 6],
    ['info', 13, 6],
    ['next', 13, 6],
  ];
  const catGap = 6;
  const textH = rows.reduce((a, r) => a + r[1] * LH + r[2], 0);
  const catS0 = Math.min(cap, h * 0.26);
  const avail = h - top - btnBlock - 24;
  const f = Math.min(1, avail / (catS0 + catGap + textH));
  const pos = { s: catS0 * f, catY: top, f };
  let y = top + catS0 * f + catGap * f;
  for (const [key, font, gap] of rows) {
    y += gap * f;
    pos[key] = { y, font: font * f };
    y += font * f * LH;
  }
  pos.endY = y;   // 列の一番下（ボタンはこの下）
  return pos;
}

function drawEnd(ctx, game, w, h) {
  ctx.save();
  const R = CONFIG.result;
  const cleared = game.screen === 'clear';
  const now = performance.now();
  // 終わった時刻からの経過（ms）。出現・数え上げは全部これで決まる
  const endAt = game.endAt || 0;
  const elapsed = now - endAt;
  // 出現の進み具合（0〜1）。delayMs だけ遅らせて、イーズアウトで出す
  const appear = (delayMs) => easeOut((elapsed - delayMs) / CONFIG.ui.appearMs);
  // 数え上げ: i 番目の項目は少しずつ遅らせて、0 から本当の値まで数える（最後は必ず本当の値）
  const countStart = (i) => R.countStartMs + i * R.countStaggerMs;
  const countEndMs = countStart(2) + R.countSec * 1000;
  const countOf = (i, target) => Math.round(target * easeOut((elapsed - countStart(i)) / (R.countSec * 1000)));
  // 出現の一区切り: 透明度を上げ、少し下から上がってくる
  const fadeIn = (e, fn) => {
    ctx.save();
    ctx.globalAlpha = e;
    ctx.translate(0, (1 - e) * 14);
    fn();
    ctx.restore();
  };

  // ボタンの置き場所の見積もり（横長は一列、縦長は縦に並べる）。隅のボタン（広告・GC）の有無も含めて決める
  const btnCount = cleared ? 2 : 3;
  const btnBlock = w <= h ? btnCount * 62 - 14 : 48;
  const hasCorner = resultAdOffer();
  const L = endColumn(w, h, cleared, game.newRecord, hasCorner, btnBlock);
  const f = L.f;

  // 背景: クリアは紺に黄色い光、ゲームオーバーは落ち着いた暗い灰紺
  ctx.fillStyle = cleared ? 'rgba(14,16,46,0.9)' : 'rgba(8,8,18,0.92)';
  ctx.fillRect(0, 0, w, h);

  // 猫の絵: クリアは大きく、光の中で通常の姿。ゲームオーバーは一回り小さく、倒れて静止したやられの絵（down-6）
  const s = L.s;
  const catCx = w / 2;
  const catCy = L.catY + s / 2;
  if (cleared) {
    const g = ctx.createRadialGradient(catCx, catCy, 10, catCx, catCy, s * 1.6);
    g.addColorStop(0, 'rgba(255,211,78,0.28)');
    g.addColorStop(1, 'rgba(255,211,78,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    drawCentered(ctx, PLAYER_IMAGES.base, catCx, catCy, s, s, appear(0), 0);
  } else {
    // やられ: 倒れて静止したコマ（down-6）。傾けない
    drawCentered(ctx, DOWN_IMAGES[DOWN_IMAGES.length - 1], catCx, catCy, s, s, 0.8 * appear(0), 0);
  }

  // 見出し・ひとこと
  const head = L.head;
  fadeIn(appear(0), () => {
    outlinedText(ctx, cleared ? 'クリア！' : 'やられた…', w / 2, head.y, `${FONT_HEAD} ${head.font}px ${FONT_STACK}`, cleared ? '#ffd34e' : '#9fb0d0', 'center');
  });
  // 生き残った時間の言い方: 600秒 → 10分、90秒 → 90秒
  const lim = stageTimeLimit();
  const limText = lim % 60 === 0 ? `${lim / 60}分` : `${lim}秒`;
  const line = cleared
    ? (game.bossDown ? 'ボスを倒した！' : (stageTargetScore() !== null ? '目標スコア達成！' : `${limText}、生き残った！`))
    : (game.missedTarget ? `目標スコア ${stageTargetScore()} に届かなかった` : 'もう一度、がんばろう');
  fadeIn(appear(80), () => {
    outlinedText(ctx, line, w / 2, L.line.y, `${FONT_BODY} ${L.line.font}px ${FONT_STACK}`, '#eef0fb', 'center');
  });

  // 結果の数字（0 から数え上げる。最後は本当の値）
  fadeIn(appear(R.countStartMs - 100), () => {
    outlinedText(ctx, 'スコア', w / 2, L.scoreLbl.y, `${FONT_BODY} ${L.scoreLbl.font}px ${FONT_STACK}`, '#ccd3ee', 'center');
    outlinedText(ctx, String(countOf(0, game.score())), w / 2, L.score.y, `${FONT_NUM} ${L.score.font}px ${FONT_STACK}`, '#ffffff', 'center');
  });

  // 撃破数・生きた時間（左右に並べる。それぞれ少し遅れて数える）
  fadeIn(appear(R.countStartMs + R.countStaggerMs - 100), () => {
    const kills = countOf(1, game.enemies.kills);
    const secs = countOf(2, Math.floor(game.time));
    const dx = 110 * f;
    for (const [cx, label, value] of [
      [w / 2 - dx, '撃破', String(kills)],
      [w / 2 + dx, '生きた時間', mmssOf(secs)],
    ]) {
      outlinedText(ctx, label, cx, L.statLbl.y, `${FONT_BODY} ${L.statLbl.font}px ${FONT_STACK}`, '#ccd3ee', 'center');
      outlinedText(ctx, value, cx, L.statVal.y, `${FONT_NUM} ${L.statVal.font}px ${FONT_STACK}`, '#ffffff', 'center');
    }
  });

  // 数え終わってから: 称号（点数の段階）→ 新記録かハイスコア
  const tier = resultTitle(game.score());
  const titleCol = cleared ? '#ffd34e' : '#c9d6ff';
  fadeIn(appear(countEndMs), () => {
    outlinedText(ctx, `「${tier.name}」`, w / 2, L.tier.y, `${FONT_HEAD} ${L.tier.font}px ${FONT_STACK}`, titleCol, 'center');
  });
  fadeIn(appear(countEndMs + 120), () => {
    if (game.newRecord) {
      outlinedText(ctx, '★ 新記録！', w / 2, L.rec.y, `${FONT_HEAD} ${L.rec.font}px ${FONT_STACK}`, '#ffd34e', 'center');
    } else {
      outlinedText(ctx, `ハイスコア ${game.hiscore}`, w / 2, L.rec.y, `${FONT_BODY} ${L.rec.font}px ${FONT_STACK}`, '#dde2f4', 'center');
    }
  });
  // おやつポイントの獲得と、エンドレスの記録（記録の行の下）
  fadeIn(appear(countEndMs + 200), () => {
    let info = `おやつポイント +${game.earned}`;
    if (game.endlessRun) {
      info += `　エンドレス ${mmssOf(Math.floor(game.endlessT))}（最長 ${mmssOf(game.save.endless[game.stageId] || 0)}）`;
    }
    outlinedText(ctx, info, w / 2, L.info.y, `${FONT_BODY} ${L.info.font}px ${FONT_STACK}`, '#ffe9a8', 'center');
  });
  // 大のキラキラ: 数え終わった瞬間に一度だけ（新記録は記録の文字、クリアは称号の上から）
  if (elapsed >= countEndMs && (game.newRecord || cleared) && !game.endFxSpawned) {
    if (game.newRecord) Feedback.celebrate(w / 2, L.rec.y + L.rec.font * 0.6);
    else Feedback.celebrate(w / 2, L.tier.y - 14);
    game.endFxSpawned = true;
  }
  Feedback.drawSparks(ctx);

  // 「あと少し」: 次に買える永続強化までの不足（広告のおやつ2倍で届くなら、その旨を書く）
  const goal = goalLine();
  if (goal && elapsed >= countEndMs + 200) {
    fadeIn(appear(countEndMs + 200), () => {
      outlinedText(ctx, goal, w / 2, L.next.y, `${FONT_BODY} ${L.next.font}px ${FONT_STACK}`, '#c9d6ff', 'center');
    });
  }

  // 広告を見た後: 報酬の選択（A・B・C）か、ルーレット。後ろの結果は暗くして、ボタンはこの画面のものだけ
  if (game.adPanel) {
    drawAdPanel(ctx, game, w, h);
    ctx.restore();
    return;
  }

  // ボタン: 数え終わってから出す（押し感・3Dの見た目は今のまま）。出るまでは押せない
  const btnMs = countEndMs + 200;
  if (elapsed >= btnMs) {
    const btnY = L.endY + 16;
    game.buttons = cleared
      ? endButtonLayout(w, h, [
        { label: 'エンドレスで続ける', action: 'endless', primary: true },
        { label: 'おわる', action: 'title' },
      ], btnY)
      : endButtonLayout(w, h, [
        { label: 'もう1回', action: 'start', primary: true },
        lineButton(),
        { label: 'タイトルへ戻る', action: 'title' },
      ], btnY);
    // 広告を見ておやつポイント2倍（アプリ版・広告を消していない・まだ2倍にしていない・おやつがある時だけ）
    if (hasCorner) {
      game.buttons.push({ x: w - 232, y: 12, w: 220, h: 40, label: `広告を見てもう +${game.earned}pt`, action: 'adDouble', primary: true, disabled: game.doubling });
    }
    // Game Center のランキング（左上の角。アプリ版でサインイン済みの時だけ）
    if (GameCenter.canShowBoards()) {
      game.buttons.push({ x: 12, y: 12, w: 112, h: 36, label: CONFIG.gamecenter.buttonLabel, action: 'gcBoards' });
    }
  } else {
    game.buttons = [];
  }
  ctx.globalAlpha = appear(btnMs);
  for (const b of game.buttons) drawButton(ctx, b);
  ctx.restore();
}

// ---- 音（音源ファイルは使わず、短い音を電子音で鳴らす。M5） ----
const Sound = {
  enabled: true,
  ac: null,
  lastShot: 0,
  out: null,      // 効果音の出口（音量）
  sfxVol: 1,
  ensure() {
    if (!this.ac) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        this.ac = new AC();
        // 画面を見ている間に止まったら（割り込みが終わって suspended に変わった時など）、起こす
        this.ac.addEventListener('statechange', () => this.wake());
      }
    }
    this.wake();
    // 効果音の出口（音量の掛け算。BGMとは別）
    if (this.ac && !this.out) {
      this.out = this.ac.createGain();
      this.out.gain.value = this.sfxVol;
      this.out.connect(this.ac.destination);
    }
  },
  // 止まっている音を起こす（効果音も BGM も同じ AudioContext なので、これで両方戻る）
  // iPhone では、電話・Siri・広告の動画などの後に 'suspended' ではなく 'interrupted' で止まる。どちらでも起こす
  wake() {
    const ac = this.ac;
    if (!ac || ac.state === 'closed' || document.hidden) return;
    if (ac.state !== 'running') { ac.resume().catch(() => {}); return; }   // まだ起こせない時は、次のきっかけでもう一度
    this.checkFrozen(ac);
  },
  // 状態は 'running' なのに時計が進まず無音のままになることがある。その時は、いったん止めて動かし直す
  checkFrozen(ac) {
    if (this.checking) return;
    this.checking = true;
    const t = ac.currentTime;
    setTimeout(() => {
      this.checking = false;
      if (document.hidden || ac.state !== 'running' || ac.currentTime !== t) return;
      ac.suspend().then(() => ac.resume()).catch(() => {});
    }, 500);
  },
  // 効果音の音量（0〜1）。設定で変える
  setSfxVolume(f) {
    this.sfxVol = f;
    if (this.out) this.out.gain.value = f;
  },
  tone(freq, dur, type = 'square', vol = 0.05, slideTo = null, delay = 0) {
    if (!this.enabled || !this.ac) return;
    const t0 = this.ac.currentTime + delay;
    const o = this.ac.createOscillator();
    const g = this.ac.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(this.out || this.ac.destination);
    o.start(t0);
    o.stop(t0 + dur);
  },
  // ノイズの音（風・土・衝撃）。type は filter の種類。f0→f1 へ周波数を動かす（風の音など）
  noise(dur, vol, type, f0, f1 = f0, delay = 0) {
    if (!this.enabled || !this.ac) return;
    const ac = this.ac;
    const t0 = ac.currentTime + delay;
    const len = Math.max(1, Math.floor(ac.sampleRate * dur));
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = ac.createBufferSource();
    src.buffer = buf;
    const f = ac.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(f0, t0);
    if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
    const g = ac.createGain();
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f).connect(g).connect(this.out || ac.destination);
    src.start(t0);
    src.stop(t0 + dur);
  },
  play(name) {
    switch (name) {
      // タイトルの登場（走り・撃ち出し・飛翔・着地）
      case 'titleWind': this.noise(CONFIG.title.runSec, 0.03, 'bandpass', 700, 2200); break; // 風切り（走る長さに合わせる）
      case 'titleStep': this.noise(0.05, 0.035, 'lowpass', 420); break;              // 足音（軽く）
      case 'titleShot':                                                              // ガトリングの発射（短い衝撃）
        this.noise(0.1, 0.07, 'highpass', 1600, 400);
        this.tone(180, 0.08, 'square', 0.035, 60);
        break;
      case 'titleRatchet': this.noise(0.03, 0.025, 'highpass', 2600); break;         // 連射の細かい音
      case 'titleWhoosh': this.noise(0.6, 0.05, 'bandpass', 300, 3000); break;       // テロップが飛び出す
      case 'titleLand':                                                              // 着地（ドン）
        this.tone(110, 0.25, 'sine', 0.12, 40);
        this.noise(0.12, 0.06, 'lowpass', 400);
        break;
      case 'shot': {
        // 連射の音は間引く（連射が速いと音が潰れるため）
        const now = performance.now();
        if (now - this.lastShot < 70) return;
        this.lastShot = now;
        this.tone(880, 0.03, 'square', 0.02, 660);
        break;
      }
      case 'kill': this.tone(420, 0.06, 'triangle', 0.05, 200); break;
      case 'hurt': this.tone(140, 0.12, 'sawtooth', 0.06, 90); break;
      case 'levelup':
        this.tone(523, 0.1, 'square', 0.05);
        this.tone(659, 0.1, 'square', 0.05, null, 0.1);
        this.tone(784, 0.2, 'square', 0.05, null, 0.2);
        break;
      case 'overheat': // 短い警告音（ピッ・ピッ）
        this.tone(880, 0.07, 'square', 0.05);
        this.tone(880, 0.07, 'square', 0.05, null, 0.12);
        break;
      case 'boss': this.tone(70, 0.6, 'sawtooth', 0.08, 40); break;
      case 'rage': // 第2フェーズへの移行（低い唸りから、上がる音）
        this.tone(80, 0.6, 'sawtooth', 0.09, 300);
        this.tone(660, 0.12, 'square', 0.04, null, 0.3);
        this.tone(880, 0.16, 'square', 0.04, null, 0.45);
        break;
      case 'warning': // ボス登場の警告（ピー・ピー・ピー。音OFFなら鳴らない）
        this.tone(740, 0.12, 'square', 0.05);
        this.tone(587, 0.12, 'square', 0.05, null, 0.16);
        this.tone(740, 0.12, 'square', 0.05, null, 0.32);
        this.tone(587, 0.12, 'square', 0.05, null, 0.48);
        break;
      case 'clear':
        this.tone(523, 0.15, 'triangle', 0.07);
        this.tone(659, 0.15, 'triangle', 0.07, null, 0.15);
        this.tone(784, 0.15, 'triangle', 0.07, null, 0.3);
        this.tone(1047, 0.4, 'triangle', 0.07, null, 0.45);
        break;
      case 'over': this.tone(330, 0.8, 'triangle', 0.07, 60); break;
      case 'heal': // ちゅーるで回復（やわらかく上がる2音）
        this.tone(523, 0.1, 'sine', 0.06);
        this.tone(784, 0.18, 'sine', 0.06, null, 0.1);
        break;
      case 'event': // ランダムイベントの始まり（上がる3音）
        this.tone(440, 0.12, 'square', 0.05);
        this.tone(660, 0.12, 'square', 0.05, null, 0.12);
        this.tone(880, 0.25, 'square', 0.05, null, 0.24);
        break;
      case 'click': this.tone(760, 0.05, 'square', 0.04, 520); break;     // ボタンを押した音（音OFFなら鳴らない）
      default: break;
    }
  },
};

// ---- ポーズ ----
// プレイ中の右上（スコアの板の下）のポーズボタン。スティック・発射ボタンとは重ならない
function pauseButtonRect(w) {
  // hitPad: 押せる範囲を、見た目の外へ広げる（指で押しやすいように。タップの最小の大きさ 44pt 以上）
  return { x: w - 6 - 76, y: 86, w: 76, h: 36, label: 'ポーズ', action: 'pause', hitPad: 12 };
}

// ポーズの画面: 後ろを暗くして、つづける・設定・タイトルへもどる。タイトルは確認を挟む
function drawPause(ctx, game, w, h) {
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
  if (game.pauseConfirm) {
    drawConfirmPanel(ctx, w, h, 'タイトルへ戻りますか？', 'このプレイは終わりになります。記録とおやつポイントは残りません');
    const box = permConfirmBox(w, h);
    game.buttons = confirmButtons(box, box.y + box.h - 66, 'タイトルへ戻る', 'pauseTitleYes', 'やめる', 'pauseTitleNo');
  } else {
    const y0 = h / 2 - 80;
    text(ctx, 'ポーズ', w / 2, y0 - 34, `${FONT_HEAD} 22px ${FONT_STACK}`, '#ffffff', 'center');
    game.buttons = buttonLayout(w, h, [
      { label: 'つづける', action: 'resume', primary: true },
      { label: '設定', action: 'pauseSettings' },
      { label: 'タイトルへもどる', action: 'pauseTitle' },
    ], y0);
  }
  for (const b of game.buttons) drawButton(ctx, b);
}
