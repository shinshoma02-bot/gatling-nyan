# 猫の歩行コマ（walk・walkf・walkh・walktired の各8枚）を作る。元の絵 src/ を胴体と足に分け、足を曲げて並べ直す
# 使い方: pip install numpy scipy opencv-python-headless のあと  python tools/walk/make_walk.py tools/walk/src assets
# 最後に出る数字は銃口の位置。変わったら js/config.js の sprite.muzzle へ写す
import sys, numpy as np, cv2
from scipy import ndimage as nd
SRC,OUT=sys.argv[1],sys.argv[2]
N=8
def load(f):
    a=cv2.imread(f'{SRC}/{f}.png',cv2.IMREAD_UNCHANGED).astype(np.float32)/255
    # 輪郭に残った緑のにじみを消す（目は輪郭から離れているので触らない）
    edge=nd.distance_transform_edt(a[...,3]>.5)<9
    b,g,r=a[...,0],a[...,1],a[...,2]; m=edge&(g>np.maximum(r,b)); m[185:275,40:122]=False; a[...,1]=np.where(m,np.maximum(r,b)*.98,g)
    a[...,:3]*=a[...,3:]; return a          # アルファを掛けた色で扱う（にじみ防止）
def over(d,s): return s+d*(1-s[...,3:])
def polymask(p,feather=1.2):
    m=np.zeros((480,480),np.uint8); cv2.fillPoly(m,[np.array(p,np.int32)],255)
    return cv2.GaussianBlur(m.astype(np.float32)/255,(0,0),feather)
def ss(x,a,b): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
Y,X=np.mgrid[0:480,0:480].astype(np.float32)

def bez(P,n=160):
    P=np.array(P,np.float32); t=np.linspace(0,1,n)[:,None]
    c=(1-t)**2*P[0]+2*(1-t)*t*P[1]+t*t*P[2]
    # 長さで等間隔に取り直し、両端はまっすぐ延ばす
    d=np.r_[0,np.cumsum(np.hypot(*np.diff(c,axis=0).T))]; L=d[-1]
    s=np.linspace(-.35,1.35,240); q=np.c_[np.interp(s*L,d,c[:,0]),np.interp(s*L,d,c[:,1])]
    t0=(c[1]-c[0])/np.hypot(*(c[1]-c[0])); t1=(c[-1]-c[-2])/np.hypot(*(c[-1]-c[-2]))
    q[s<0]=c[0]+(s[s<0,None]*L)*t0; q[s>1]=c[-1]+((s[s>1,None]-1)*L)*t1
    tg=np.gradient(q,axis=0); tg/=np.hypot(tg[:,0],tg[:,1])[:,None]
    return s,q,tg,L
def warp(img,rest,pose):
    """rest の背骨に沿った絵を、pose の背骨に沿うように曲げる"""
    sr,qr,tr,_=bez(rest); sp,qp,tp,Lp=bez(pose); _,_,_,Lr=bez(rest)
    # 足先（s>1）は伸び縮みさせない
    out=np.zeros_like(img); x0,x1=int(qp[:,0].min()-60),int(qp[:,0].max()+60); y0,y1=int(qp[:,1].min()-45),480
    x0,y0=max(0,x0),max(0,y0); x1=min(480,x1)
    gx,gy=np.meshgrid(np.arange(x0,x1),np.arange(y0,y1)); pts=np.stack([gx,gy],-1).reshape(-1,2).astype(np.float32)
    d=((pts[:,None]-qp[None])**2).sum(-1); i=d.argmin(1)
    v=pts-qp[i]; along=(v*tp[i]).sum(1); u=v[:,0]*-tp[i,1]+v[:,1]*tp[i,0]
    s=sp[i]; over1=np.where(s>1,(s-1)*Lp/Lr,0); s2=np.where(s>1,1+over1,s)
    j=np.interp(s2,sr,np.arange(len(sr))); f=lambda a:np.interp(j,np.arange(len(sr)),a)
    mx=f(qr[:,0])-f(tr[:,1])*u+f(tr[:,0])*along; my=f(qr[:,1])+f(tr[:,0])*u+f(tr[:,1])*along
    sh=gx.shape
    out[y0:y1,x0:x1]=np.clip(cv2.remap(img,mx.reshape(sh).astype(np.float32),my.reshape(sh).astype(np.float32),cv2.INTER_CUBIC,borderValue=(0,0,0,0)),0,1)
    out[...,:3]=np.minimum(out[...,:3],out[...,3:]); return out

base=load('walk-3')
# 前足・後ろ足の部品（上の端は毛並みになじむようにぼかす）
FRONT_REST=[(196,350),(190,388),(188,424)]
HIND_REST =[(322,356),(340,386),(336,422)]
mf=polymask([(168,340),(219,340),(217,395),(213,415),(213,445),(158,445),(158,412),(170,396)])
mh=polymask([(292,350),(346,350),(353,376),(355,400),(356,445),(308,445),(308,412),(318,402),(304,396)])
front=base*(mf*ss(Y,348,384))[...,None]
hind =base*(mh*ss(Y,360,396))[...,None]
def shade(l):                      # 奥の足: 少し暗く、ほんの少し青く
    o=l.copy(); o[...,0]*=.84; o[...,1]*=.79; o[...,2]*=.77; return o

VAR={
 # src: 胴体を取るコマ / belly: これより下を消す線 / ground: 地面 / 前足・後ろ足の付け根(手前) / mz: 銃口
 'walk':     dict(src='walk-3', belly=[(0,392),(108,391),(120,380),(160,386),(208,386),(216,381),(250,381),(272,386),(290,396),(318,402),(346,392),(352,372),(356,360),(480,480)],gun=374,ground=438,f=(194,350),h=(318,356),mz=(28,362),sw=40,lift=20,bob=3.5,duty=.5,gait='trot'),
 'walkf':    dict(src='walkf-4',belly=[(0,377),(118,375),(124,362),(160,372),(216,376),(250,376),(272,384),(310,388),(330,376),(336,352),(345,346),(480,480)],gun=360,ground=433,f=(196,338),h=(306,346),mz=(39,345),sw=40,lift=20,bob=3.5,duty=.5,gait='trot'),
 'walkh':    dict(src='walkh-4',belly=[(0,377),(118,375),(124,362),(160,372),(216,376),(250,376),(272,384),(310,388),(330,376),(336,352),(345,346),(480,480)],gun=360,ground=433,f=(196,338),h=(306,346),mz=(39,345),sw=40,lift=20,bob=3.5,duty=.5,gait='trot'),
 'walktired':dict(src='walktired-1',belly=[(0,400),(118,399),(124,382),(160,388),(206,388),(216,381),(250,381),(272,385),(288,396),(330,402),(352,398),(366,380),(372,372),(480,480)],gun=384,ground=438,f=(196,352),h=(332,362),mz=(28,362),sw=30,lift=9,bob=2.5,duty=.65,gait='walk'),
}
PH={'trot':dict(nh=0,nf=.5,fh=.5,ff=0),'walk':dict(nh=0,nf=.25,fh=.5,ff=.75)}
def pose(piv,cx,ph,v,hindleg):
    ph%=1; D,A=v['duty'],v['sw']; ank=v['ground']-14
    if ph<D: x=cx-A+2*A*ph/D; y=ank; tilt=0                      # 接地: 地面と同じ速さで後ろへ
    else:                                                       # 振り出し: 後ろで蹴って、持ち上げて前へ
        q=(ph-D)/(1-D); x=cx+A-2*A*ss(q,0,1); y=ank-v['lift']*np.sin(np.pi*q)**.9; tilt=.75*np.sin(np.pi*min(1,q*1.25))*(1-q*.5)
    L=30; back=(8 if hindleg else 0)
    p1=(x-L*np.sin(tilt)+back*.6,y-L*np.cos(tilt))
    return [piv,p1,(x,y)]
def body(v):
    a=load(v['src']); xs=[p[0] for p in v['belly']]; ys=[p[1] for p in v['belly']]
    rng=np.random.RandomState(4); zig=np.interp(np.arange(480),np.arange(0,481,4),rng.uniform(-4,4,121))   # 毛先のぎざぎざ
    line=np.interp(np.arange(480),xs,ys)+zig*(np.arange(480)>122)
    # 銃の下にのぞいている奥の前足の残り（白っぽい毛）を消す
    y0=v['gun']; lum=a[...,:3].max(-1); sat=lum-a[...,:3].min(-1); pale=((lum>.6)&(sat<.22)&(a[...,3]>.05)&(X<126)&(Y>y0)).astype(np.uint8)
    pale=cv2.morphologyEx(pale,cv2.MORPH_OPEN,np.ones((4,4),np.uint8)); pale=cv2.dilate(pale,np.ones((5,5),np.uint8))*((X<126)&(Y>y0))
    a=a*(1-cv2.GaussianBlur(pale.astype(np.float32),(0,0),.7))[...,None]
    k=1-ss(Y,line[None]-1.2,line[None]+1.2)
    rim=ss(Y,line[None]-9,line[None])*(X>122)*(X<345); a[...,:3]*=(1-.16*rim)[...,None]   # おなかの下の陰
    return (a*k[...,None]).astype(np.float32)
def sway(b,ph,v):                    # しっぽをゆらし、頭を少し遅れてうなずかせる
    ang=.075*np.sin(2*np.pi*(ph+.1)); w=ss(X,340,420); px,py=340,300
    dx=-(Y-py)*ang*w; dy=(X-px)*ang*w
    hw=(1-ss(Y,300,335))*(1-ss(X,150,215)); dy=dy+hw*1.8*np.sin(4*np.pi*(ph-.12))
    r=cv2.remap(b.astype(np.float32),(X-dx).astype(np.float32),(Y-dy).astype(np.float32),cv2.INTER_CUBIC,borderValue=(0,0,0,0)); r=np.clip(r,0,1); r[...,:3]=np.minimum(r[...,:3],r[...,3:]); return r
import json; info={}
for n,v in VAR.items():
    B=body(v); info[n]=[]
    for i in range(N):
        ph=i/N; g=PH[v['gait']]; bob=-v['bob']*np.cos(4*np.pi*(ph-.02))*-1    # 接地の真ん中で低く、宙で高く
        bob=v['bob']*np.cos(4*np.pi*ph)*.5*2 if v['gait']=='trot' else v['bob']*np.cos(4*np.pi*ph)
        P=lambda p,d=0:(p[0]+d,p[1]+bob)
        im=np.zeros((480,480,4),np.float32)
        fcx,hcx=v['f'][0]-8,v['h'][0]+10
        im=over(im,shade(warp(hind,HIND_REST,pose(P(v['h'],-34),hcx-36,ph+g['fh'],v,1))))
        im=over(im,shade(warp(front,FRONT_REST,pose(P(v['f'],-46),fcx-48,ph+g['ff'],v,0))))
        M=np.float32([[1,0,0],[0,1,bob]]); im=over(im,np.clip(cv2.warpAffine(sway(B,ph,v),M,(480,480),flags=cv2.INTER_LINEAR),0,1))
        im=over(im,warp(hind,HIND_REST,pose(P(v['h']),hcx,ph+g['nh'],v,1)))
        im=over(im,warp(front,FRONT_REST,pose(P(v['f']),fcx,ph+g['nf'],v,0)))
        al=im[...,3:]; o=im.copy(); o[...,:3]=np.where(al>1e-3,im[...,:3]/np.maximum(al,1e-3),0)
        cv2.imwrite(f'{OUT}/{n}-{i+1}.png',(np.clip(o,0,1)*255+.5).astype(np.uint8),[cv2.IMWRITE_PNG_COMPRESSION,9])
        info[n].append([v['mz'][0],round(float(v['mz'][1]+bob))])
print(json.dumps(info))
