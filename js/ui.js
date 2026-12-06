// 入力（キーボード・仮想スティック）、HUD（画面の数字・バー）、画面（タイトル・終わり）、音
// 入力: 移動と射撃を分ける
//  - 移動: キー（WASD・矢印）。スマホは「画面の左半分」を仮想スティックにする
//  - 射撃: 長押しの間だけ撃つ。PCはマウス長押し・スペース長押し、スマホは「画面の右半分」を長押し
// 右半分に触れても移動はしない。左半分に触れても撃たない。
class Input {
  constructor(canvas) {
    this.keys = new Set();          // 移動キー
    this.stick = null;              // 仮想スティック（左半分で始まった指。浮動式）
    this.fireKey = false;           // スペースキー長押し
    this.fireMouse = false;         // マウス左ボタン長押し
    this.fireTouchId = null;        // 右半分で触れている指のID（射撃ボタン）
    this.touchSeen = false;         // タッチ操作の端末か（射撃ボタンの表示に使う）
    this.mouseAim = null;           // PC: マウスが画面の中にあるときの位置（画面座標・CSSピクセル）。なければ null
    this.touchAim = null;           // スマホ: 右半分の指を動かしたときの位置。動かすまでは null（自動ねらい）
    this.keyMap = {
      KeyW: 'up', ArrowUp: 'up',
      KeyS: 'down', ArrowDown: 'down',
      KeyA: 'left', ArrowLeft: 'left',
      KeyD: 'right', ArrowRight: 'right',
    };

    window.addEventListener('keydown', (e) => {
      const k = this.keyMap[e.code];
      if (k) {
        this.keys.add(k);
        e.preventDefault(); // 矢印キーでページがスクロールしないように
      }
      if (e.code === 'Space') {
        this.fireKey = true;
        e.preventDefault();
      }
    });
    window.addEventListener('keyup', (e) => {
      const k = this.keyMap[e.code];
      if (k) this.keys.delete(k);
      if (e.code === 'Space') this.fireKey = false;
    });
    // ウィンドウから離れたら押しっぱなし扱いを解除
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.fireKey = false;
      this.fireMouse = false;
      this.fireTouchId = null;
      this.touchAim = null;
      this.stick = null;
    });

    canvas.addEventListener('pointerdown', (e) => {
      const rightHalf = e.clientX >= window.innerWidth / 2;
      if (e.pointerType === 'touch') {
        this.touchSeen = true;
        if (rightHalf) {
          this.fireTouchId = e.pointerId;     // 右半分: 射撃（移動はしない）
        } else {
          this.stick = { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: e.clientX, y: e.clientY };
        }
      } else if (e.pointerType === 'mouse' && e.button === 0) {
        this.fireMouse = true;                // マウス長押しで射撃
      }
    });
    canvas.addEventListener('pointermove', (e) => {
      if (this.stick && e.pointerId === this.stick.id) {
        this.stick.x = e.clientX;
        this.stick.y = e.clientY;
      }
      // 手動ねらい: PCはマウスの位置、スマホは右半分の指を動かした位置
      if (e.pointerType === 'mouse') {
        this.mouseAim = { x: e.clientX, y: e.clientY };
      } else if (e.pointerType === 'touch' && e.pointerId === this.fireTouchId) {
        this.touchAim = { x: e.clientX, y: e.clientY };
      }
    });
    // マウスが画面の外へ出たら、手動ねらいをやめて自動ねらいに戻す
    canvas.addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'mouse') this.mouseAim = null;
    });
    // 指を離す・マウスを離す（キャンバスの外で離しても止まるように window で受ける）
    const release = (e) => {
      if (this.stick && e.pointerId === this.stick.id) this.stick = null;
      if (e.pointerId === this.fireTouchId) {
        this.fireTouchId = null;
        this.touchAim = null;
      }
      if (e.pointerType === 'mouse') this.fireMouse = false;
    };
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
  }

  // 射撃の長押しが続いているか
  fire() {
    return this.fireKey || this.fireMouse || this.fireTouchId !== null;
  }

  // 手動ねらいの位置（画面座標）。ねらっていなければ null（自動ねらい）
  // スマホで指を動かしていれば指の位置、PCならマウスの位置
  aim() {
    return this.touchAim || this.mouseAim;
  }

  // 移動方向を返す。x,y は -1〜1、斜めでも長さは1以下
  move() {
    let x = 0;
    let y = 0;
    const k = this.keys;
    if (k.has('left')) x -= 1;
    if (k.has('right')) x += 1;
    if (k.has('up')) y -= 1;
    if (k.has('down')) y += 1;

    if (this.stick) {
      const R = Input.STICK_RADIUS;
      const dx = (this.stick.x - this.stick.ox) / R;
      const dy = (this.stick.y - this.stick.oy) / R;
      const d = Math.hypot(dx, dy);
      if (d > Input.STICK_DEAD) {
        const m = Math.min(1, d);
        x = dx / d * m;
        y = dy / d * m;
      }
    }

    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    return { x, y };
  }

  // 仮想スティックと射撃ボタンの描画（画面座標・CSSピクセル）
  drawControls(ctx, w, h) {
    ctx.save();
    if (this.touchSeen) {
      // 射撃ボタン（右下）。押している間は明るくなる
      const R = Input.FIRE_RADIUS;
      const cx = w - R - 24;
      const cy = h - R - 24;
      ctx.globalAlpha = this.fire() ? 0.6 : 0.22;
      ctx.fillStyle = this.fire() ? '#ff8a3c' : '#ffffff';
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.9;
      ctx.fillStyle = '#1b1020';
      ctx.font = 'bold 18px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('撃つ', cx, cy);
    }

    if (this.stick) {
      // 仮想スティック（左半分の浮動式）
      const R = Input.STICK_RADIUS;
      const s = this.stick;
      ctx.globalAlpha = 0.35;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(s.ox, s.oy, R, 0, Math.PI * 2);
      ctx.fill();
      let dx = s.x - s.ox;
      let dy = s.y - s.oy;
      const d = Math.hypot(dx, dy);
      if (d > R) {
        dx = dx / d * R;
        dy = dy / d * R;
      }
      ctx.globalAlpha = 0.6;
      ctx.beginPath();
      ctx.arc(s.ox + dx, s.oy + dy, R * 0.42, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}
Input.STICK_RADIUS = 60; // 仮想スティックの半径（CSSピクセル）
Input.STICK_DEAD = 0.12; // 中心付近の遊び（半径に対する割合）
Input.FIRE_RADIUS = 48;  // 射撃ボタンの半径（CSSピクセル）

// 文字の描画（影つき）
function text(ctx, s, x, y, font, color = '#fff', align = 'left') {
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'top';
  ctx.fillText(s, x, y);
}

// HUD: 時間・体力・ガトリングのゲージ（左上）、スコア・レベル（右上）、サブ武器・ボスの体力（画面の下と上）
function drawHud(ctx, game, w, h) {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.7)';
  ctx.shadowBlur = 4;

  // 残り時間（10:00から減る）
  const left = Math.max(0, Math.ceil(CONFIG.timeLimit - game.time));
  const mm = String(Math.floor(left / 60)).padStart(2, '0');
  const ss = String(left % 60).padStart(2, '0');
  text(ctx, `${mm}:${ss}`, 16, 12, 'bold 22px sans-serif');

  // 体力バー
  const p = game.player;
  const bw = Math.min(260, w * 0.4);
  const bh = 14;
  const bx = 16;
  const by = 46;
  ctx.shadowBlur = 0;
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.fillRect(bx, by, bw, bh);
  ctx.fillStyle = p.hp > p.maxHp * 0.3 ? '#6fd36f' : '#e05050';
  ctx.fillRect(bx, by, bw * Math.min(1, Math.max(0, p.hp) / p.maxHp), bh);
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(bx, by, bw, bh);
  text(ctx, `HP ${Math.ceil(Math.max(0, p.hp))} / ${p.maxHp}`, bx, by + bh + 3, '12px sans-serif');

  // ガトリングの回転ゲージ
  const g = p.gatling;
  const gy = by + bh + 26;
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.fillRect(bx, gy, bw, bh);
  if (g.overheated) {
    ctx.fillStyle = '#e05050';
    ctx.fillRect(bx, gy, bw * (g.overheatLeft / g.overheatLength()), bh);
    text(ctx, `オーバーヒート 残り ${g.overheatLeft.toFixed(1)} 秒`, bx, gy + bh + 3, '12px sans-serif');
  } else {
    ctx.fillStyle = '#f2c14e';
    ctx.fillRect(bx, gy, bw * g.spin, bh);
    const r = g.firing || g.spin > 0 ? g.rate().toFixed(1) : '0.0';
    text(ctx, `連射 ${r} 発/秒`, bx, gy + bh + 3, '12px sans-serif');
  }
  ctx.strokeStyle = '#fff';
  ctx.strokeRect(bx, gy, bw, bh);

  // 右上: スコア・撃破数・レベル
  const rx = w - 16;
  text(ctx, `スコア ${game.score()}`, rx, 12, 'bold 20px sans-serif', '#fff', 'right');
  text(ctx, `撃破 ${game.enemies.kills}　Lv ${game.level}`, rx, 40, '13px sans-serif', '#fff', 'right');
  const xw = 160;
  const xy = 62;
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
    text(ctx, `${CONFIG.sub[s.type].name} Lv${s.lv}`, sx + 8, sy + 8, '13px sans-serif');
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
    text(ctx, CONFIG.enemies.boss.name, w / 2, 30, 'bold 13px sans-serif', '#fff', 'center');
  }
  ctx.restore();
}

// ボタン: 画面座標の矩形。押せる範囲を返すために rect を保存する
function drawButton(ctx, b) {
  ctx.save();
  ctx.fillStyle = b.primary ? '#f2a03c' : '#2b2f45';
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(b.x, b.y, b.w, b.h, 12);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = b.primary ? '#1b1020' : '#fff';
  ctx.font = 'bold 18px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2);
  ctx.restore();
}

// ボタンを縦に並べた配置（中央寄せ）
function buttonLayout(w, h, labels, y0) {
  const bw = Math.min(280, w * 0.8);
  const bh = 48;
  const gap = 14;
  return labels.map((l, i) => ({ x: (w - bw) / 2, y: y0 + i * (bh + gap), w: bw, h: bh, ...l }));
}

// タイトル画面
// 画像: キービジュアル（撃っている猫）とテロップ。テロップは銃口から飛び出し、収まった後も少し生きて動く
const TITLE_IMAGES = {
  key: loadImage('assets/title-keyvisual.png'),   // 960×960。左向き・反転しない
  telop: loadImage('assets/title-telop.png'),     // 1600×640
};
const TITLE_TELOP_RATIO = 640 / 1600;

// 画面の配置（テロップ・キービジュアル・文字・ボタン）。画面の大きさから計算する
function titleLayout(w, h) {
  const tw = Math.min(w * 0.9, 560, h * 0.5);
  const th = tw * TITLE_TELOP_RATIO;
  const telopTop = h * 0.04;
  const telopBottom = telopTop + th;
  const K = Math.min(w * 0.92, h * 0.44);      // キービジュアルの一辺（px）
  const ks = K / 960;
  const contentTop = telopBottom + 52;         // 猫の頭が、テロップと文字の下からこれだけ空く
  const kvY = contentTop - 233 * ks;           // 絵の中の 233 が猫の頭の上端
  const kvX = (w - K) / 2;
  return {
    telop: { cx: w / 2, cy: telopTop + th / 2, w: tw, h: th },
    kv: { x: kvX, y: kvY, size: K, k: ks },
    muzzle: { x: kvX + CONFIG.title.keyMuzzle.x * ks, y: kvY + CONFIG.title.keyMuzzle.y * ks },
    subY: telopBottom + 8,
    hiscoreY: telopBottom + 26,
    buttonsY: kvY + 726 * ks + 14,             // 猫の足元の下
  };
}

// 着地の揺れ（画面全体を少し揺らす）
function titleShake(s) {
  const T = CONFIG.title;
  if (s < 0 || s > T.shakeSec) return { x: 0, y: 0 };
  const a = T.shakeAmp * Math.exp(-s * 8);
  return { x: a * Math.sin(s * 70), y: a * 0.6 * Math.cos(s * 55) };
}

function easeOutBack(p) {
  const c = 1.4;
  return 1 + (c + 1) * Math.pow(p - 1, 3) + c * Math.pow(p - 1, 2);
}

function drawTitle(ctx, game, w, h) {
  const T = CONFIG.title;
  const t = game.titleT || 0;
  const L = titleLayout(w, h);
  const M = L.muzzle;
  const launch = T.launchSec;
  const land = launch + T.flySec;

  ctx.save();
  ctx.fillStyle = '#07060d';
  ctx.fillRect(0, 0, w, h);

  // 揺れ（着地のとき）は絵とテロップだけに効かせる（ボタンは動かさない）
  const sh = titleShake(t - land);
  ctx.save();
  ctx.translate(sh.x, sh.y);

  // キービジュアル（最初にふわっと出る）
  ctx.globalAlpha = Math.min(1, t / 0.3);
  ctx.drawImage(TITLE_IMAGES.key, L.kv.x, L.kv.y, L.kv.size, L.kv.size);
  ctx.globalAlpha = 1;

  // 飛び出すとき: 銃口の光（テロップと一緒に広がって消える）
  const lt = t - launch;
  if (lt >= 0 && lt < 0.25) {
    const a = 1 - lt / 0.25;
    const r = 70 * L.kv.k * (0.6 + lt * 4);
    const g = ctx.createRadialGradient(M.x, M.y, 0, M.x, M.y, r);
    g.addColorStop(0, `rgba(255,255,230,${a.toFixed(3)})`);
    g.addColorStop(0.4, `rgba(255,190,60,${(a * 0.7).toFixed(3)})`);
    g.addColorStop(1, 'rgba(255,120,30,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(M.x, M.y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // テロップ: 銃口で小さく → 勢いよく飛び出して大きく → 中央で収まる → ごく小さく脈打つ
  if (lt >= 0) {
    const p = Math.min(1, lt / T.flySec);
    const e = 1 - Math.pow(1 - p, 3);                  // 位置はだんだん減速
    const x = M.x + (L.telop.cx - M.x) * e;
    const y = M.y + (L.telop.cy - M.y) * e;
    let scale = 0.1 + 0.9 * Math.min(1, Math.max(0, easeOutBack(p)));
    if (p >= 1) scale *= 1 + T.pulseAmp * Math.sin(Math.PI * 2 * (t - land) / T.pulseSec);
    ctx.save();
    ctx.globalAlpha = Math.min(1, p * 4);
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.drawImage(TITLE_IMAGES.telop, -L.telop.w / 2, -L.telop.h / 2, L.telop.w, L.telop.h);
    ctx.restore();
  }

  // 収まった後の小さな演出: 一定間隔で、小さなフラッシュと薬莢が銃口から出る
  const st = t - land - 0.6;
  if (st >= 0) {
    const u = st % T.sparkEverySec;
    if (u < 0.15) {
      const a = 1 - u / 0.15;
      ctx.fillStyle = `rgba(255,220,120,${(a * 0.9).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(M.x, M.y, 14 * L.kv.k * 2, 0, Math.PI * 2);
      ctx.fill();
    }
    if (u < 0.6) {
      // 薬莢は上へはねてから落ちる（小さな楕円）
      const a = Math.max(0, 1 - u / 0.6);
      const sx = M.x + u * 90;
      const sy = M.y - u * 80 + 240 * u * u;
      ctx.fillStyle = `rgba(200,160,70,${a.toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(sx, sy, 4, 2, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();   // 揺れここまで

  // 文字（テロップの下）
  text(ctx, 'ガトリングを担いだマンチカンの2Dサバイバル', w / 2, L.subY, '14px sans-serif', '#ddd', 'center');
  text(ctx, `ハイスコア ${game.hiscore}`, w / 2, L.hiscoreY, '14px sans-serif', '#fff', 'center');

  // ボタン（猫の下）
  game.buttons = buttonLayout(w, h, [
    { label: 'はじめる', action: 'start', primary: true },
    { label: 'LINEスタンプ作者ページ（仮）', action: 'line' },
    { label: `音: ${Sound.enabled ? 'ON' : 'OFF'}`, action: 'sound' },
  ], L.buttonsY);
  for (const b of game.buttons) drawButton(ctx, b);

  // 操作の説明（スマホの幅でも収まるように短く分けて書く）
  const help = [
    '【PC】移動: WASD・矢印キー',
    '射撃: マウス長押し・スペース長押し',
    '手動ねらい: マウスを動かすと、その方向を狙う',
    '（マウスを画面の外へ出すと自動ねらいに戻る）',
    '【スマホ】左半分で移動、右半分の長押しで射撃',
    '手動ねらい: 右半分で指を動かした方向を狙う',
    '（指を離すと自動ねらいに戻る）',
  ];
  help.forEach((line, i) => {
    text(ctx, line, w / 2, h - 140 + i * 16, '13px sans-serif', '#ccc', 'center');
  });
  ctx.restore();
}

// 終わりの画面（ゲームオーバー・クリア）
function drawEnd(ctx, game, w, h) {
  ctx.save();
  ctx.fillStyle = 'rgba(5,4,14,0.75)';
  ctx.fillRect(0, 0, w, h);
  const cleared = game.screen === 'clear';
  text(ctx, cleared ? 'クリア！' : 'やられた…', w / 2, h * 0.3, 'bold 38px sans-serif', cleared ? '#ffd34e' : '#ff8080', 'center');
  text(ctx, `スコア ${game.score()}`, w / 2, h * 0.3 + 56, 'bold 22px sans-serif', '#fff', 'center');
  const newBest = game.score() > 0 && game.score() >= game.hiscore;
  text(ctx, newBest ? '★ ハイスコア更新！' : `ハイスコア ${game.hiscore}`, w / 2, h * 0.3 + 90, '16px sans-serif', newBest ? '#ffd34e' : '#ddd', 'center');
  text(ctx, `撃破 ${game.enemies.kills}　経過 ${Math.floor(game.time)} 秒`, w / 2, h * 0.3 + 116, '14px sans-serif', '#ccc', 'center');

  game.buttons = buttonLayout(w, h, [
    { label: 'もう一度', action: 'start', primary: true },
    { label: 'LINEスタンプ作者ページ（仮）', action: 'line' },
    { label: 'タイトルへ', action: 'title' },
  ], h * 0.3 + 150);
  for (const b of game.buttons) drawButton(ctx, b);
  ctx.restore();
}

// ---- 音（音源ファイルは使わず、短い音を電子音で鳴らす。M5） ----
const Sound = {
  enabled: true,
  ac: null,
  lastShot: 0,
  ensure() {
    if (!this.ac) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ac = new AC();
    }
    if (this.ac && this.ac.state === 'suspended') this.ac.resume();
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
    o.connect(g).connect(this.ac.destination);
    o.start(t0);
    o.stop(t0 + dur);
  },
  play(name) {
    switch (name) {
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
      case 'overheat': this.tone(300, 0.5, 'sawtooth', 0.06, 70); break;
      case 'boss': this.tone(70, 0.6, 'sawtooth', 0.08, 40); break;
      case 'clear':
        this.tone(523, 0.15, 'triangle', 0.07);
        this.tone(659, 0.15, 'triangle', 0.07, null, 0.15);
        this.tone(784, 0.15, 'triangle', 0.07, null, 0.3);
        this.tone(1047, 0.4, 'triangle', 0.07, null, 0.45);
        break;
      case 'over': this.tone(330, 0.8, 'triangle', 0.07, 60); break;
      default: break;
    }
  },
};
