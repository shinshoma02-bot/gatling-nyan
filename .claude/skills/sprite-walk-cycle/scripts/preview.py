#!/usr/bin/env python3
"""歩行コマの確認用。
  python preview.py grid   元絵.png 出力.png                      座標を読むための目盛り付き拡大図
  python preview.py config config.json 出力.png                   設定の線（足の囲み・骨・切り取り線・地面）を元絵に重ねる
  python preview.py sheet  コマのフォルダ 名前 出力.png             全コマを並べる＋数字の点検
  python preview.py gif    出力.gif 1周ミリ秒 接頭辞[,接頭辞...] ...  接頭辞ごとに横、引数ごとに縦へ並べて動かす（前後比較用）
接頭辞は「フォルダ/walk」のように、-1.png より前の部分。"""
import glob, json, os, re, sys
import numpy as np
from PIL import Image, ImageDraw
BG = (90, 110, 120)
COL = [(255, 60, 60), (60, 160, 255), (255, 200, 0), (200, 80, 255)]
def frames(prefix):
    fs = [(int(m[1]), f) for f in glob.glob(glob.escape(prefix) + '-*.png') if (m := re.fullmatch(re.escape(prefix) + r'-(\d+)\.png', f))]
    if not fs: sys.exit(f'コマが無い: {prefix}-1.png')
    return [Image.open(f).convert('RGBA') for _, f in sorted(fs)]
def flat(a): b = Image.new('RGBA', a.size, BG + (255,)); b.alpha_composite(a); return b.convert('RGB')
def grid(a, z):
    im = flat(a).resize((a.width * z, a.height * z), Image.LANCZOS); d = ImageDraw.Draw(im); st = 20 if a.width <= 640 else 40
    for v in range(0, a.width, st): d.line([(v * z, 0), (v * z, im.height)], fill=(170, 190, 200) if v % (st * 5) else (255, 255, 0)); d.text((v * z + 2, 2), str(v), fill='white')
    for v in range(0, a.height, st): d.line([(0, v * z), (im.width, v * z)], fill=(170, 190, 200) if v % (st * 5) else (255, 255, 0)); d.text((2, v * z + 2), str(v), fill='white')
    return im, d
def cmd_grid(src, out):
    a = Image.open(src).convert('RGBA'); grid(a, max(1, 1400 // a.width))[0].save(out)
def cmd_config(cfg, out):
    with open(cfg, encoding='utf-8') as f: c = json.load(f)
    base = os.path.dirname(os.path.abspath(cfg)); ims = []
    def op(f):
        a = Image.open(os.path.join(base, f)).convert('RGBA'); return a.transpose(Image.FLIP_LEFT_RIGHT) if c.get('facing') == 'right' else a
    srcs = list(dict.fromkeys([p['src'] for p in c['parts'].values()] + [v['src'] for v in c['variants'].values()]))
    for s in srcs:
        a = op(s); z = max(1, 960 // a.width); im, d = grid(a, z); T = lambda ps: [(x * z, y * z) for x, y in ps]
        for (n, p), col in zip(c['parts'].items(), COL):
            if p['src'] == s: d.line(T(p['poly'] + p['poly'][:1]), fill=col, width=3); d.line(T(p['bone']), fill=col, width=5); d.text(T(p['poly'][:1])[0], n, fill='white')
        for v in c['variants'].values():
            if v['src'] != s: continue
            d.line(T(v['cut']), fill=(0, 255, 120), width=3); d.line(T([(0, v['ground']), (a.width, v['ground'])]), fill=(255, 0, 0), width=2)
            for l in v['legs']: x, y = T([l['pivot']])[0]; d.ellipse([x - 7, y - 7, x + 7, y + 7], outline='black' if l.get('far') else 'white', width=3)
            for x, y in T(list(v.get('track', {}).values())): d.line([(x - 9, y), (x + 9, y)], fill=(255, 0, 255), width=3); d.line([(x, y - 9), (x, y + 9)], fill=(255, 0, 255), width=3)
        ims.append(im)
    W = sum(i.width for i in ims); o = Image.new('RGB', (W, ims[0].height)); x = 0
    for i in ims: o.paste(i, (x, 0)); x += i.width
    o.save(out)
def cmd_sheet(folder, name, out):
    fs = frames(os.path.join(folder, name)); n = len(fs); arr = [np.asarray(f).astype(np.float32) for f in fs]
    al = np.max([a[..., 3] for a in arr], 0) > 8; ys, xs = np.where(al); box = (max(0, xs.min() - 6), max(0, ys.min() - 6), xs.max() + 7, ys.max() + 7)
    col = min(4, n); w = 480; h = int(w * (box[3] - box[1]) / (box[2] - box[0])); o = Image.new('RGB', (col * w, -(-n // col) * h), BG); d = ImageDraw.Draw(o)
    for i, f in enumerate(fs):
        p = flat(f).crop(box).resize((w, h), Image.LANCZOS); o.paste(p, (i % col * w, i // col * h)); d.text((i % col * w + 6, i // col * h + 6), str(i + 1), fill=(255, 255, 0))
    o.save(out)
    pm = [np.dstack([a[..., :3] * a[..., 3:] / 255, a[..., 3]]) for a in arr]; area = np.mean([(a[..., 3] > 128).sum() for a in arr])
    diff = [float((np.abs(pm[i] - pm[(i + 1) % n]).max(-1) > 40).sum() / area * 100) for i in range(n)]
    bottom = [int(np.where((a[..., 3] > 128).any(1))[0].max()) for a in arr]
    print('次のコマとの違い(%):', [round(x, 1) for x in diff]); print('一番下の画素のy   :', bottom)
    if min(diff) < max(diff) * .35: print('注意: ほとんど動かないコマがある（止まって見える）')
    if max(diff) > np.median(diff) * 1.8: print('注意: 1か所だけ大きく変わる（カクッと見える）')
    if max(bottom) - min(bottom) > fs[0].height * .015: print('注意: 地面の高さがコマごとに違う（体ごと跳ねて見える。跳ねる動きならOK）')
    edge = np.concatenate([a[..., 3][:, [0, -1]].ravel() for a in arr] + [a[..., 3][[0, -1]].ravel() for a in arr])
    if edge.max() > 128: print('注意: 絵の端まで届いている（切れている所がないか見る）')
def cmd_gif(out, ms, *rows):
    R = [[frames(p) for p in r.split(',')] for r in rows]; sz = 300; cols = max(map(len, R)); T = max(len(f) for r in R for f in r); ims = []
    for t in range(T):
        im = Image.new('RGB', (cols * sz, len(R) * sz), BG)
        for y, r in enumerate(R):
            for x, f in enumerate(r): a = f[t * len(f) // T]; im.paste(flat(a).resize((sz, sz * a.height // a.width), Image.LANCZOS), (x * sz, y * sz))
        ims.append(im)
    # 色が落ちないように、全コマ共通の色表を使う
    pal = Image.new('RGB', (cols * sz, len(R) * sz * 2)); pal.paste(ims[0], (0, 0)); pal.paste(ims[T // 2], (0, len(R) * sz)); pal = pal.quantize(255)
    q = [i.quantize(palette=pal, dither=Image.Dither.FLOYDSTEINBERG) for i in ims]
    q[0].save(out, save_all=True, append_images=q[1:], duration=max(20, round(int(ms) / T / 10) * 10), loop=0)
if __name__ == '__main__':
    f = {'grid': cmd_grid, 'config': cmd_config, 'sheet': cmd_sheet, 'gif': cmd_gif}.get(sys.argv[1] if len(sys.argv) > 1 else '')
    if not f: sys.exit(__doc__)
    try: f(*sys.argv[2:])
    except TypeError as e: sys.exit(f'{e}\n{__doc__}')
