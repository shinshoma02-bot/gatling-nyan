// 入力（キーボード・仮想スティック）と HUD（画面の数字・バー）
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

// HUD: 経過時間・体力バー（画面座標・CSSピクセル）
function drawHud(ctx, game, screenW) {
  ctx.save();

  // 経過時間（mm:ss）
  const t = Math.floor(game.time);
  const mm = String(Math.floor(t / 60)).padStart(2, '0');
  const ss = String(t % 60).padStart(2, '0');
  ctx.font = 'bold 22px sans-serif';
  ctx.fillStyle = '#fff';
  ctx.shadowColor = 'rgba(0,0,0,0.7)';
  ctx.shadowBlur = 4;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(`${mm}:${ss}`, 16, 14);

  // 体力バー
  const p = game.player;
  const bw = Math.min(260, screenW * 0.4);
  const bh = 14;
  const bx = 16;
  const by = 48;
  ctx.shadowBlur = 0;
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.fillRect(bx, by, bw, bh);
  ctx.fillStyle = p.hp > p.maxHp * 0.3 ? '#6fd36f' : '#e05050';
  ctx.fillRect(bx, by, bw * Math.max(0, p.hp) / p.maxHp, bh);
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(bx, by, bw, bh);
  ctx.font = '12px sans-serif';
  ctx.fillStyle = '#fff';
  ctx.fillText(`HP ${Math.ceil(Math.max(0, p.hp))} / ${p.maxHp}`, bx, by + bh + 4);

  // ガトリングの回転ゲージ（連射の速さ）。オーバーヒート中は赤く残り秒数を出す
  const g = p.gatling;
  const gy = by + bh + 26;
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.fillRect(bx, gy, bw, bh);
  if (g.overheated) {
    ctx.fillStyle = '#e05050';
    ctx.fillRect(bx, gy, bw * (g.overheatLeft / CONFIG.gatling.overheatSec), bh);
    ctx.fillStyle = '#fff';
    ctx.fillText(`オーバーヒート 残り ${g.overheatLeft.toFixed(1)} 秒`, bx, gy + bh + 4);
  } else {
    ctx.fillStyle = '#f2c14e';
    ctx.fillRect(bx, gy, bw * g.spin, bh);
    ctx.fillStyle = '#fff';
    ctx.fillText(`連射 ${g.firing || g.spin > 0 ? g.rate().toFixed(1) : '0.0'} 発/秒`, bx, gy + bh + 4);
  }
  ctx.strokeStyle = '#fff';
  ctx.strokeRect(bx, gy, bw, bh);

  ctx.restore();
}
