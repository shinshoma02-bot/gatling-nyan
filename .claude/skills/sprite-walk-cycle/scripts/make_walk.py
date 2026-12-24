#!/usr/bin/env python3
"""1枚絵を胴体と足に分け、足を曲げて並べ直し、歩行コマを作る。
使い方: python make_walk.py config.json 出力フォルダ
設定の書き方は references/config.md。元絵のパスは config.json からの相対。
座標はすべて「左向きにした絵」の画素。facing が right の絵は読む時と書く時に反転する。"""
import json, os, sys
from multiprocessing import Pool
import numpy as np, cv2
from scipy import ndimage as nd

def ss(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def over(d, s): return s + d * (1 - s[..., 3:])
def premul_clip(r):
    r = np.clip(r, 0, 1); r[..., :3] = np.minimum(r[..., :3], r[..., 3:]); return r

class Maker:
    def __init__(self, path):
        self.dir = os.path.dirname(os.path.abspath(path))
        with open(path, encoding='utf-8') as f: self.c = json.load(f)
        self.flip = self.c.get('facing', 'left') == 'right'
        first = next(iter(self.c['parts'].values()))['src']
        self.H, self.W = self.read(first).shape[:2]
        self.S = self.H / 480                       # 既定値は 480px の絵で決めた数字なので、大きさに合わせる
        self.Y, self.X = np.mgrid[0:self.H, 0:self.W].astype(np.float32)
        self.parts = {k: self.part(p) for k, p in self.c['parts'].items()}

    def read(self, f):
        a = cv2.imread(os.path.join(self.dir, f), cv2.IMREAD_UNCHANGED)
        if a is None: sys.exit(f'絵が読めない: {f}')
        if a.ndim != 3 or a.shape[2] != 4: sys.exit(f'背景が透明なPNG（RGBA）が必要: {f}')
        if a.dtype != np.uint8: sys.exit(f'8bitのPNGが必要: {f}')
        return a[:, ::-1].copy() if self.flip else a

    def load(self, f):
        raw = self.read(f)
        if raw.shape[:2] != (self.H, self.W): sys.exit(f'絵の大きさがそろっていない: {f}')
        a = raw.astype(np.float32) / 255
        dg = self.c.get('degreen')                  # 緑背景を抜いた時に輪郭へ残った緑を消す
        if dg:
            edge = nd.distance_transform_edt(a[..., 3] > .5) < dg.get('width', 9 * self.S)
            b, g, r = a[..., 0], a[..., 1], a[..., 2]; m = edge & (g > np.maximum(r, b))
            for x0, y0, x1, y1 in dg.get('protect', []): m[y0:y1, x0:x1] = False
            a[..., 1] = np.where(m, np.maximum(r, b) * .98, g)
        a[..., :3] *= a[..., 3:]                    # アルファを掛けた色で扱う（縁の色にじみ防止）
        return a

    def part(self, p):
        m = np.zeros((self.H, self.W), np.uint8); cv2.fillPoly(m, [np.array(p['poly'], np.int32)], 255)
        m = cv2.GaussianBlur(m.astype(np.float32) / 255, (0, 0), 1.2)
        if 'fade_bone' in p:                        # 骨に沿ってぼかす（横へ伸びた足。Y でぼかすと継ぎ目が見える）
            sp, q, _, _ = self.bez(p['bone']); d = np.full(self.X.shape, 1e9, np.float32); at = np.zeros_like(d)
            for s0, (x, y) in zip(sp, q): e = (self.X - x) ** 2 + (self.Y - y) ** 2; at = np.where(e < d, s0, at); d = np.minimum(d, e)
            fade = cv2.GaussianBlur(ss(at, *p['fade_bone']).astype(np.float32), (0, 0), 3 * self.S)
        else: fade = ss(self.Y, *p['fade'])
        a = self.load(p['src']); solid = p.get('far_solid')      # 奥の足は胴体に隠れるので、付け根をぼかさなくてよい
        return dict(img=a * (m * fade)[..., None], far=a * (m if solid else m * fade)[..., None], bone=p['bone'], heel=p.get('heel', 0))

    @staticmethod
    def bez(P, n=160):
        P = np.array(P, np.float32); t = np.linspace(0, 1, n)[:, None]
        c = (1 - t) ** 2 * P[0] + 2 * (1 - t) * t * P[1] + t * t * P[2]
        d = np.r_[0, np.cumsum(np.hypot(*np.diff(c, axis=0).T))]; L = d[-1]
        s = np.linspace(-.35, 1.35, 240); q = np.c_[np.interp(s * L, d, c[:, 0]), np.interp(s * L, d, c[:, 1])]
        t0 = (c[1] - c[0]) / np.hypot(*(c[1] - c[0])); t1 = (c[-1] - c[-2]) / np.hypot(*(c[-1] - c[-2]))
        q[s < 0] = c[0] + (s[s < 0, None] * L) * t0; q[s > 1] = c[-1] + ((s[s > 1, None] - 1) * L) * t1
        tg = np.gradient(q, axis=0); tg /= np.hypot(tg[:, 0], tg[:, 1])[:, None]
        return s, q, tg, L

    def warp(self, img, rest, pose):
        """rest の背骨に沿った絵を、pose の背骨に沿うように曲げる。足先（s>1）は伸び縮みさせない"""
        sr, qr, tr, Lr = self.bez(rest); sp, qp, tp, Lp = self.bez(pose); out = np.zeros_like(img)
        x0, x1 = max(0, int(qp[:, 0].min() - 60 * self.S)), min(self.W, int(qp[:, 0].max() + 60 * self.S))
        y0, y1 = max(0, int(qp[:, 1].min() - 45 * self.S)), self.H
        if x1 <= x0 or y1 <= y0: return out
        gx, gy = np.meshgrid(np.arange(x0, x1), np.arange(y0, y1)); sh = gx.shape
        pts = np.stack([gx, gy], -1).reshape(-1, 2).astype(np.float32)
        i = ((pts[:, None] - qp[None]) ** 2).sum(-1).argmin(1)
        v = pts - qp[i]; along = (v * tp[i]).sum(1); u = v[:, 0] * -tp[i, 1] + v[:, 1] * tp[i, 0]
        s = sp[i]; s2 = np.where(s > 1, 1 + np.where(s > 1, (s - 1) * Lp / Lr, 0), s)
        k = np.arange(len(sr)); j = np.interp(s2, sr, k); f = lambda a: np.interp(j, k, a)
        mx = f(qr[:, 0]) - f(tr[:, 1]) * u + f(tr[:, 0]) * along; my = f(qr[:, 1]) + f(tr[:, 0]) * u + f(tr[:, 1]) * along
        out[y0:y1, x0:x1] = cv2.remap(img, mx.reshape(sh).astype(np.float32), my.reshape(sh).astype(np.float32), cv2.INTER_CUBIC, borderValue=(0, 0, 0, 0))
        return premul_clip(out)

    def root_move(self, leg, ph, v):
        """付け根（肩・股関節）の回転角と持ち上げ量。足先の位置から決めるので、太ももと足が必ず同じ向きに振れる"""
        if 'root' not in leg: return 0., 0.
        rx, ry = leg['root']; x, y = self.leg_pose(leg, ph, v, 0, False)[2]; ank = v['ground'] - v.get('foot_height', 14 * self.S)
        return leg.get('swing', .9) * float(np.arctan2(x - leg['cx'], ank - ry)), .28 * float(ank - y)

    @staticmethod
    def turn(x, y, root, a, up):
        c, s = np.cos(a), np.sin(a); dx, dy = x - root[0], y - root[1]
        return root[0] + c * dx + s * dy, root[1] - s * dx + c * dy - up

    def flex(self, b, ph, v):
        """手前の足の付け根まわり（太もも・肩）を、胴体の絵ごと足に合わせて回す。周りへ向けてなめらかに弱める"""
        X, Y = self.X, self.Y; legs = [l for l in v['legs'] if 'root' in l and not l.get('far')]; hip = v.get('hip')
        if not legs and not hip: return b
        mv = [(l, *self.root_move(l, ph + l['phase'], v)) for l in legs]; qx, qy = X.copy(), Y.copy()
        for _ in range(16):                         # 行き先→元の位置を、少しずつ寄せて求める
            dx = np.zeros_like(X); dy = np.zeros_like(X)
            for l, a, up in mv:
                rx, ry = l['root']; (l0, l1), (r1, r0) = l['reach'][:2], l['reach'][2:]; t0, t1 = l['fade']
                w = ss(qx, l0, l1) * (1 - ss(qx, r1, r0)) * ss(qy, t0, t1); tx, ty = self.turn(qx, qy, (rx, ry), a, up)
                dx += w * (tx - qx); dy += w * (ty - qy)
            if hip: dy += ss(qx, *hip['fade_x']) * hip['amp'] * np.sin(4 * np.pi * (ph + .06))      # 腰は胴体より少し遅れて上下する
            qx += .6 * (X - dx - qx); qy += .6 * (Y - dy - qy)
        qx = X + cv2.GaussianBlur((qx - X).astype(np.float32), (0, 0), 5 * self.S); qy = Y + cv2.GaussianBlur((qy - Y).astype(np.float32), (0, 0), 5 * self.S)   # 縮んだ所の乱れをならす
        return premul_clip(cv2.remap(b, qx.astype(np.float32), qy.astype(np.float32), cv2.INTER_CUBIC, borderValue=(0, 0, 0, 0)))

    def leg_pose(self, leg, ph, v, bob, root=True):
        ph %= 1; D, A = v['duty'], v['stride']; ank = v['ground'] - v.get('foot_height', 14 * self.S); cx = leg['cx']
        if ph < D: x = cx - A + 2 * A * ph / D; y = ank; tilt = 0      # 接地: 地面と同じ速さでまっすぐ後ろへ
        else:                                                       # 振り出し: 後ろで蹴り、持ち上げて前へ
            q = (ph - D) / (1 - D); x = cx + A - 2 * A * ss(q, 0, 1); y = ank - v['lift'] * np.sin(np.pi * q) ** .9
            tilt = .75 * np.sin(np.pi * min(1, q * 1.25)) * (1 - q * .5)
        L = v.get('shank', 30 * self.S); px, py = leg['pivot']
        if root and 'root' in leg: px, py = self.turn(px, py, leg['root'], *self.root_move(leg, ph, v))
        return [(px, py + bob), (x - L * np.sin(tilt) + self.parts[leg['part']]['heel'] * .6, y - L * np.cos(tilt)), (x, y)]

    def body(self, v):
        a = self.load(v['src']); X, Y, W, S = self.X, self.Y, self.W, self.S
        xs, ys = zip(*v['cut']); fx0, fx1 = v.get('fur', [0, W])
        n = W // 4 + 1; amp = v.get('fur_jag', 4 * S)
        jag = np.interp(np.arange(W), np.arange(n) * 4, np.random.RandomState(4).uniform(-amp, amp, n))   # 毛先のぎざぎざ
        line = np.interp(np.arange(W), xs, ys) + jag * ((np.arange(W) > fx0) & (np.arange(W) < fx1))
        for x0, y0, x1, y1 in v.get('erase_pale', []):              # 囲みの中の白っぽい毛（消し残した奥の足）を消す
            box = (X >= x0) & (X < x1) & (Y > y0) & (Y < y1); hi = a[..., :3].max(-1); sat = hi - a[..., :3].min(-1)
            m = ((hi > .6) & (sat < .22) & (a[..., 3] > .05) & box).astype(np.uint8)
            m = cv2.dilate(cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((4, 4), np.uint8)), np.ones((5, 5), np.uint8)) * box
            a = a * (1 - cv2.GaussianBlur(m.astype(np.float32), (0, 0), .7))[..., None]
        keep = 1 - ss(Y, line[None] - 1.2, line[None] + 1.2)
        rim = ss(Y, line[None] - 9 * S, line[None]) * (X > fx0) * (X < fx1)
        a[..., :3] *= (1 - v.get('belly_shade', .16) * rim)[..., None]      # おなかの下の陰
        return (a * keep[..., None]).astype(np.float32)

    def split_belly(self, b, v):
        """お腹を胴体から切り離す。足と一緒に曲げず、足の後ろに固定で置く（前後の足に押されて凹むのを防ぐ）"""
        g = v.get('belly')
        if not g: return b, None
        m = np.zeros((self.H, self.W), np.uint8); cv2.fillPoly(m, [np.array(g['poly'], np.int32)], 255)
        soft = lambda q: cv2.GaussianBlur(q.astype(np.float32) / 255, (0, 0), 1.5 * self.S)[..., None]
        xs = [p[0] for p in g['poly']]; cx = (min(xs) + max(xs)) / 2; k = g.get('grow', 1.25)     # 足が離れた時に隙間が出ないよう、横へ伸ばす
        M = np.float32([[k, 0, cx * (1 - k)], [0, 1, 0]])
        up = int(30 * self.S); under = b * soft(cv2.dilate(m, np.ones((up, 5), np.uint8), anchor=(2, 0)))       # 上へも伸ばす（腰が浮いた時の隙間を埋める）
        return b * (1 - soft(m)), premul_clip(cv2.warpAffine(under, M, (self.W, self.H), flags=cv2.INTER_CUBIC))

    def sway(self, b, ph, v):
        """しっぽをゆらし、頭を少し遅れてうなずかせる。どちらも設定が無ければ動かさない"""
        X, Y = self.X, self.Y; dx = np.zeros_like(X); dy = np.zeros_like(X)
        t = v.get('tail', self.c.get('tail')); h = v.get('head', self.c.get('head'))
        if t:
            ang = t.get('angle', .075) * np.sin(2 * np.pi * (ph + .1)); w = ss(X, *t['fade_x']); px, py = t['pivot']
            if 'fade_y' in t: w = w * (1 - ss(Y, *t['fade_y']))
            dx = -(Y - py) * ang * w; dy = (X - px) * ang * w
        if h: dy = dy + (1 - ss(Y, *h['fade_y'])) * (1 - ss(X, *h['fade_x'])) * h.get('nod', 1.8 * self.S) * np.sin(4 * np.pi * (ph - .12))
        if not (t or h): return b
        return premul_clip(cv2.remap(b, (X - dx).astype(np.float32), (Y - dy).astype(np.float32), cv2.INTER_CUBIC, borderValue=(0, 0, 0, 0)))

    def run(self, out, only=None):
        os.makedirs(out, exist_ok=True); N = self.c.get('frames', 8); info = {}
        far = np.array(self.c.get('far_shade', [.77, .79, .84])[::-1], np.float32)   # 奥の足: 少し暗く、ほんの少し青く
        for name, v in self.c['variants'].items():
            if only and name != only: continue
            B, belly = self.split_belly(self.body(v), v); pts = {k: [] for k in v.get('track', {})}
            for i in range(N):
                ph = i / N; bob = v.get('bob', 0) * np.cos(4 * np.pi * ph)      # 足が着く時に沈み、入れ替わる時に浮く
                im = np.zeros((self.H, self.W, 4), np.float32)
                def draw(is_far):
                    nonlocal im
                    for leg in v['legs']:
                        if bool(leg.get('far')) != is_far: continue
                        p = self.parts[leg['part']]; l = self.warp(p['far' if is_far else 'img'], p['bone'], self.leg_pose(leg, ph + leg['phase'], v, bob))
                        if is_far: l[..., :3] *= far
                        im = over(im, l)
                draw(True)
                M = np.float32([[1, 0, 0], [0, 1, bob]])
                if belly is not None: im = over(im, np.clip(cv2.warpAffine(belly, M, (self.W, self.H), flags=cv2.INTER_LINEAR), 0, 1))
                im = over(im, np.clip(cv2.warpAffine(self.sway(self.flex(B, ph, v), ph, v), M, (self.W, self.H), flags=cv2.INTER_LINEAR), 0, 1))
                draw(False)
                al = im[..., 3:]; o = im.copy(); o[..., :3] = np.where(al > 1e-3, im[..., :3] / np.maximum(al, 1e-3), 0)
                o = (np.clip(o, 0, 1) * 255 + .5).astype(np.uint8)
                if self.flip: o = o[:, ::-1]
                cv2.imwrite(os.path.join(out, f'{name}-{i + 1}.png'), o, [cv2.IMWRITE_PNG_COMPRESSION, 9])
                for k, (x, y) in v.get('track', {}).items(): pts[k].append([self.W - 1 - x if self.flip else x, round(float(y + bob))])
            info[name] = dict(cycle_px=round(2 * v['stride'] / v['duty'], 1), track=pts)   # cycle_px: 1周で進む長さ（絵の画素）
        return info

def one(a): cv2.setNumThreads(1); return Maker(a[0]).run(a[1], a[2])

if __name__ == '__main__':
    if len(sys.argv) != 3: sys.exit(__doc__)
    names = list(Maker(sys.argv[1]).c['variants']); info = {}
    with Pool(min(len(names), max(1, (os.cpu_count() or 2) - 1))) as p:
        for r in p.imap(one, [(sys.argv[1], sys.argv[2], n) for n in names]): info.update(r)
    print(json.dumps(info, ensure_ascii=False))
