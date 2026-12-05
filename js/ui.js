// 入力（キーボード・仮想スティック）、HUD（画面の数字・バー）、画面（タイトル・終わり）、音
class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.stick = null; // 仮想スティック（浮動式）。押している間だけ存在する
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
    });
    window.addEventListener('keyup', (e) => {
      const k = this.keyMap[e.code];
      if (k) this.keys.delete(k);
    });
    // ウィンドウから離れたら押しっぱなし扱いを解除
    window.addEventListener('blur', () => this.keys.clear());

    // スマホ: 画面のどこを押しても、そこが仮想スティックの中心になる
    canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'touch') return;
      this.stick = { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: e.clientX, y: e.clientY };
    });
    canvas.addEventListener('pointermove', (e) => {
      if (this.stick && e.pointerId === this.stick.id) {
        this.stick.x = e.clientX;
        this.stick.y = e.clientY;
      }
    });
    const end = (e) => {
      if (this.stick && e.pointerId === this.stick.id) this.stick = null;
    };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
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

  // 仮想スティックの描画（画面座標・CSSピクセル）
  drawStick(ctx) {
    if (!this.stick) return;
    const R = Input.STICK_RADIUS;
    const s = this.stick;
    ctx.save();
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(s.ox, s.oy, R, 0, Math.PI * 2);
    ctx.fill();
    // つまみ（半径Rの中で動く）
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
    ctx.restore();
  }
}
Input.STICK_RADIUS = 60; // 仮想スティックの半径（CSSピクセル）
Input.STICK_DEAD = 0.12; // 中心付近の遊び（半径に対する割合）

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
  ctx.fillRect(bx, by, bw * Math.max(0, p.hp) / p.maxHp, bh);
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
function buttonLayout(w, h, labels) {
  const bw = Math.min(280, w * 0.8);
  const bh = 48;
  const gap = 14;
  const total = labels.length * bh + (labels.length - 1) * gap;
  const y0 = h / 2 + 40;
  return labels.map((l, i) => ({ x: (w - bw) / 2, y: y0 + i * (bh + gap), w: bw, h: bh, ...l }));
}

// タイトル画面
function drawTitle(ctx, game, w, h) {
  ctx.save();
  ctx.fillStyle = '#07060d';
  ctx.fillRect(0, 0, w, h);
  // 猫（仮の図形を大きめに）
  ctx.translate(w / 2, h * 0.3);
  ctx.scale(2.2, 2.2);
  game.titleCat.facing = -Math.PI / 2;
  game.titleCat.gatling.aim = -Math.PI / 2;
  game.titleCat.draw(ctx);
  ctx.restore();

  text(ctx, 'ガトリングにゃん', w / 2, h * 0.5 - 10, 'bold 34px sans-serif', '#ffd34e', 'center');
  text(ctx, 'ガトリングを担いだマンチカンの2Dサバイバル', w / 2, h * 0.5 + 34, '14px sans-serif', '#ddd', 'center');
  text(ctx, `ハイスコア ${game.hiscore}`, w / 2, h * 0.5 + 60, '14px sans-serif', '#fff', 'center');

  game.buttons = buttonLayout(w, h, [
    { label: 'はじめる', action: 'start', primary: true },
    { label: 'LINEスタンプ作者ページ（仮）', action: 'line' },
    { label: `音: ${Sound.enabled ? 'ON' : 'OFF'}`, action: 'sound' },
  ]);
  for (const b of game.buttons) drawButton(ctx, b);
  text(ctx, 'PC: WASD・矢印キー　スマホ: 画面を押して動かす', w / 2, h - 30, '12px sans-serif', '#aaa', 'center');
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
  ]);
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
