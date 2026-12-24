// タイトルロゴを作る: node tools/logo/make_logo.js  → assets/logo-full.png と、1文字ずつの assets/logo-1〜6.png、js/config.js に写す位置
// 文字の形は Dela Gothic One（SIL OFL 1.1。ロゴに使ってよい書体）。glyphs.json に使う8文字の輪郭だけ入れてある
const fs = require('fs'); const path = require('path'); const { chromium } = require('playwright');
const { glyphs: G, upm } = JSON.parse(fs.readFileSync(path.join(__dirname, 'glyphs.json'), 'utf8'));
const out = path.join(__dirname, '..', '..', 'assets');
const W = 1674, H = 619;
// 文字ごとの置き方: 左右の中心 x・文字の下端 y・大きさ・傾き（度）・横の伸び
const TOP = [
  ['カ', 208, 292, 240, -5, .86], ['ト', 542, 278, 236, -3, .84], ['リ', 830, 271, 236, -1, .86],
  ['ン', 1132, 271, 238, 2, .86], ['ク', 1436, 279, 240, 5, .84]];
const LOW = [['に', 716, 566, 226, -4, .96], ['ゃ', 998, 566, 246, 0, 1], ['ん', 1284, 566, 232, 4, .96]];
const NAVY = '#141a38', CREAM = '#fff4dc';
function place([c, cx, by, size, rot, sx]) {
  const [x0, y0, x1] = G[c].b; const s = size / (G[c].b[3] - y0 > upm * .7 ? G[c].b[3] - y0 : upm * .86);
  return { d: G[c].d, t: `translate(${cx} ${by}) rotate(${rot}) scale(${s * sx} ${-s}) translate(${-(x0 + x1) / 2} ${-y0})`, s, c };
}
const p = (g, a) => `<path d="${g.d}" transform="${g.t}" ${a}/>`;
const stroke = (g, w, col) => p(g, `fill="${col}" stroke="${col}" stroke-width="${w}" vector-effect="non-scaling-stroke" stroke-linejoin="round"`);
// 弾丸（濁点の代わり）
const bullet = (x, y, r, k = 1) => `<g transform="translate(${x} ${y}) rotate(${r}) scale(${k})">
  <path d="M-17 48 V-8 C-17 -34 -6 -52 0 -60 C6 -52 17 -34 17 -8 V48 Z" fill="${NAVY}" stroke="${NAVY}" stroke-width="15" stroke-linejoin="round"/>
  <path d="M-16 -8 C-16 -33 -6 -50 0 -58 C6 -50 16 -33 16 -8 Z" fill="url(#copper)"/><rect x="-17" y="-8" width="34" height="48" fill="url(#brassH)"/>
  <rect x="-19" y="40" width="38" height="9" rx="2" fill="url(#brassH)"/><rect x="-17" y="-9" width="34" height="4" fill="#8a4a12"/><rect x="-10" y="-4" width="6" height="42" rx="3" fill="#fff" opacity=".65"/></g>`;
const BUL = { 0: [[340, 84, 14, .86], [390, 92, 14, .86]], 4: [[1566, 88, 24, .86], [1613, 108, 24, .86]] };
const bulBack = (i, w, col) => (BUL[i] || []).map(([x, y, r, k]) => `<path transform="translate(${x} ${y}) rotate(${r}) scale(${k})" d="M-17 48 V-8 C-17 -34 -6 -52 0 -60 C6 -52 17 -34 17 -8 V48 Z" fill="${col}" stroke="${col}" stroke-width="${w / k}" stroke-linejoin="round"/>`).join('');
// 耳（ゃの上）・しっぽ（んの右）
const EARS = [['M908 398 L922 318 L984 372 Z', 'M927 378 L932 342 L961 368 Z'], ['M1014 372 L1076 318 L1090 398 Z', 'M1037 368 L1066 342 L1071 378 Z']];
const TAIL = 'M1412 512 C1476 566 1566 532 1562 448 C1558 388 1500 380 1492 420';
const defs = `<defs>
 <linearGradient id="brass" x1="0" y1="0" x2="0" y2="1" gradientUnits="objectBoundingBox"><stop offset="0" stop-color="#b8791f"/><stop offset=".4" stop-color="#f6b93a"/><stop offset=".53" stop-color="#fffbe0"/><stop offset=".56" stop-color="#ffd45c"/><stop offset="1" stop-color="#fff0a8"/></linearGradient>
 <linearGradient id="brassH"><stop offset="0" stop-color="#a86a16"/><stop offset=".3" stop-color="#ffe89a"/><stop offset=".6" stop-color="#e9a92e"/><stop offset="1" stop-color="#8d5510"/></linearGradient>
 <linearGradient id="copper"><stop offset="0" stop-color="#a5441c"/><stop offset=".35" stop-color="#ffc09a"/><stop offset=".65" stop-color="#e07a45"/><stop offset="1" stop-color="#8c3512"/></linearGradient>
 <filter id="wc" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency=".018 .03" numOctaves="3" seed="8"/><feDisplacementMap in="SourceGraphic" scale="34" xChannelSelector="R" yChannelSelector="G"/></filter>
 <radialGradient id="steel"><stop offset="0" stop-color="#dfe6f2"/><stop offset=".7" stop-color="#8c97b0"/><stop offset="1" stop-color="#5a6480"/></radialGradient></defs>`;
// 三毛の柄（主役の猫と同じ、青みの灰色とクリーム色）
const patch = `<g filter="url(#wc)"><g fill="#8fa3bd"><ellipse cx="650" cy="350" rx="80" ry="62"/><ellipse cx="850" cy="560" rx="80" ry="42"/><ellipse cx="1060" cy="400" rx="66" ry="42"/><ellipse cx="930" cy="560" rx="50" ry="36"/><ellipse cx="1330" cy="330" rx="86" ry="64"/><ellipse cx="1200" cy="560" rx="60" ry="42"/></g>
 <g fill="#f2c08d"><ellipse cx="820" cy="370" rx="62" ry="40"/><ellipse cx="670" cy="520" rx="56" ry="46"/><ellipse cx="960" cy="440" rx="42" ry="40"/><ellipse cx="1090" cy="520" rx="44" ry="40"/><ellipse cx="1240" cy="440" rx="46" ry="46"/><ellipse cx="1400" cy="520" rx="66" ry="46"/></g></g>`;
const DEPTH = 16;
function piece(kind, i) {      // 1つの部品 = 縁・厚み・面
  const g = place(kind === 'top' ? TOP[i] : LOW[i]); const low = kind === 'low'; const ear = low && i === 1, tail = low && i === 2;
  const extra = (w, col) => bulBack(low ? -1 : i, w, col) + (ear ? EARS.map(([o]) => `<path d="${o}" fill="${col}" stroke="${col}" stroke-width="${w}" stroke-linejoin="round"/>`).join('') : '')
    + (tail ? `<path d="${TAIL}" fill="none" stroke="${col}" stroke-width="${w + 38}" stroke-linecap="round"/>` : '');
  const outer = `<g>${stroke(g, 46, CREAM)}${extra(40, CREAM)}<g transform="translate(0 ${DEPTH})">${stroke(g, 46, CREAM)}${extra(40, CREAM)}</g></g>`;
  let dep = ''; for (let k = DEPTH; k >= 0; k -= 2) dep += `<g transform="translate(0 ${k})">${stroke(g, 26, NAVY)}${extra(22, NAVY)}</g>`;
  const id = `c${kind}${i}`;
  let face = `<clipPath id="${id}"><path d="${g.d}" transform="${g.t}"/></clipPath>`;
  if (!low) {
    face += p(g, 'fill="url(#brass)"').replace('url(#brass)', 'url(#brassUp)');
    face += `<g clip-path="url(#${id})">${p(g, 'fill="none" stroke="#fff6cf" stroke-width="7" vector-effect="non-scaling-stroke" opacity=".85"')}</g>`;
    face += (BUL[i] || []).map((b) => bullet(...b)).join('');
  } else {
    const tailFace = tail ? `<path d="${TAIL}" fill="none" stroke="#fffaf0" stroke-width="38" stroke-linecap="round"/><path d="${TAIL}" fill="none" stroke="#8fa3bd" stroke-width="38" stroke-dasharray="34 40" stroke-dashoffset="-62" opacity=".9"/><path d="M1562 448 C1558 388 1500 380 1492 420" fill="none" stroke="#f2c08d" stroke-width="38" stroke-linecap="round"/>` : '';
    const earFace = ear ? EARS.map(([o, n], k) => `<path d="${o}" fill="${k ? '#8fa3bd' : '#f2c08d'}" stroke="${k ? '#8fa3bd' : '#f2c08d'}" stroke-width="5" stroke-linejoin="round"/><path d="${n}" fill="#ff9fb0" stroke="#ff9fb0" stroke-width="5" stroke-linejoin="round"/>`).join('') : '';
    face += tailFace + earFace + p(g, 'fill="#fffaf0"') + `<g clip-path="url(#${id})">${patch}<g transform="translate(0 -7)">${p(g, 'fill="none" stroke="#6f7fa3" stroke-width="10" vector-effect="non-scaling-stroke" opacity=".0"')}</g></g>`;
  }
  return { outer, dep, face };
}
// ガトリングの銃口（6本の筒）
const MZ = (x, y, r) => { let s = `<circle cx="${x}" cy="${y}" r="${r}" fill="url(#brassH)" stroke="${NAVY}" stroke-width="13"/><circle cx="${x}" cy="${y}" r="${r * .8}" fill="url(#steel)" stroke="${NAVY}" stroke-width="7"/>`;
  for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3 + .3; s += `<circle cx="${x + Math.cos(a) * r * .5}" cy="${y + Math.sin(a) * r * .5}" r="${r * .19}" fill="#11162e" stroke="#eef2fb" stroke-width="5"/>`; }
  return s + `<circle cx="${x}" cy="${y}" r="${r * .15}" fill="url(#brassH)" stroke="${NAVY}" stroke-width="5"/>`; };
const mz = [436, 454, 100];
const muzzle = { outer: `<circle cx="${mz[0]}" cy="${mz[1]}" r="${mz[2] + 23}" fill="${CREAM}"/><circle cx="${mz[0]}" cy="${mz[1] + DEPTH}" r="${mz[2] + 23}" fill="${CREAM}"/>`, dep: `<circle cx="${mz[0]}" cy="${mz[1] + DEPTH}" r="${mz[2] + 11}" fill="${NAVY}"/><circle cx="${mz[0]}" cy="${mz[1]}" r="${mz[2] + 11}" fill="${NAVY}"/>`, face: MZ(...mz) };
// 金属の色は、上下を反転した文字（フォントの座標）でも上から光が当たるよう、向きを合わせる
const defs2 = defs.replace('</defs>', `<linearGradient id="brassUp" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#fff3b0"/><stop offset=".46" stop-color="#ffcb45"/><stop offset=".5" stop-color="#c9811f"/><stop offset=".78" stop-color="#f2ab35"/><stop offset="1" stop-color="#ffe28a"/></linearGradient></defs>`);
const svg = (ps) => `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${defs2}${ps.map((q) => q.outer).join('')}${ps.map((q) => q.dep).join('')}${ps.map((q) => q.face).join('')}</svg>`;
(async () => {
  const b = await chromium.launch(); const pg = await b.newPage({ viewport: { width: W, height: H } });
  const T = TOP.map((_, i) => piece('top', i)), L = LOW.map((_, i) => piece('low', i));
  const sets = { full: [...T, muzzle, ...L], 1: [T[0]], 2: [T[1]], 3: [T[2]], 4: [T[3]], 5: [T[4]], 6: [muzzle, ...L] };
  const boxes = [];
  for (const [n, ps] of Object.entries(sets)) {
    await pg.setContent(`<body style="margin:0">${svg(ps)}</body>`);
    let clip = { x: 0, y: 0, width: W, height: H };
    if (n !== 'full') {          // 余白を切り落とす（位置は config に写す）
      const png = (await pg.screenshot({ omitBackground: true })).toString('base64');
      clip = await pg.evaluate(async (s) => { const i = new Image(); i.src = 'data:image/png;base64,' + s; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0); const d = g.getImageData(0, 0, c.width, c.height).data; let x0 = 1e9, y0 = 1e9, x1 = 0, y1 = 0; for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (d[(y * c.width + x) * 4 + 3] > 2) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } return { x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 }; }, png);
      boxes.push({ x: clip.x, y: clip.y, w: clip.width, h: clip.height });
    }
    await pg.screenshot({ path: path.join(out, `logo-${n}.png`), omitBackground: true, clip });
  }
  console.log(boxes.map((q) => JSON.stringify(q)).join(',\n')); await b.close();
})();
