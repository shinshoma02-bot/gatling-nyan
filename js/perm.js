// 永続強化（おやつポイントで買う。買った分は次のプレイからずっと効く）とエンドレスの強さ
// 素の数値は変えない。ここで返すのは「買った分の上乗せ」だけ（素の状態では 1 / 0）

const PERM_IDS = ['boots', 'cool', 'bullet', 'magnet', 'hp'];

// 効果の「段数」: Lv1〜5 は1段ずつ、Lv6 からは1段が tier2.perMul 段ぶん（半分）として数える
function permSteps(lv) {
  const T = CONFIG.perm.tier2;
  return Math.min(lv, T.from) + Math.max(0, lv - T.from) * T.perMul;
}

// 買った段階から、効果（倍率・足す量）を求める
function permFx() {
  const P = (game.save && game.save.perm) || {};
  const C = CONFIG.perm;
  const lv = (id) => permSteps(P[id] || 0);
  return {
    boots: 1 + lv('boots') * C.boots.per,         // 移動速度の倍率
    cool: 1 - lv('cool') * C.cool.per,            // オーバーヒートの時間の倍率（短くなる）
    bullet: 1 + lv('bullet') * C.bullet.per,      // 毛玉の威力の倍率
    magnet: lv('magnet') * C.magnet.per,          // おやつ磁石の足す量
    hp: lv('hp') * C.hp.per,                      // 最大体力の足す量
  };
}

// 1段階ごとの効果量の文（ショップ・ガイドの数字。CONFIG の per から作る）
function permStepText(id) {
  const p = CONFIG.perm[id];
  const pct = Math.round(p.per * 100);
  if (id === 'boots') return `移動速度 +${pct}%／段`;
  if (id === 'cool') return `冷却時間 −${pct}%／段`;
  if (id === 'bullet') return `毛玉の威力 +${pct}%／段`;
  if (id === 'magnet') return `おやつを拾う範囲 +${p.per}px／段`;
  return `最大体力 +${p.per}／段`;   // hp
}

// 次の1段階の値段（今の段階 lv から）。段階ごとに少しずつ高くなる。10の位で丸める
// Lv1〜5（lv = 0〜4）は今までどおり base × growth^lv。Lv6 から（lv >= tier2.from）は、
// Lv5 の値段（丸める前）から tier2.growth ずつ伸ばす（1.8倍のままだと Lv10 が 1万pt を超えるため）
function permPrice(id, lv) {
  const C = CONFIG.perm[id];
  const T = CONFIG.perm.tier2;
  if (lv < T.from) return Math.round((C.base * Math.pow(C.growth, lv)) / 10) * 10;
  const lv5 = C.base * Math.pow(C.growth, T.from - 1);
  return Math.round((lv5 * Math.pow(T.growth, lv - T.from + 1)) / 10) * 10;
}

// 買う。買えたら true（ポイントを使い、段階を1つ上げて、保存する）
function buyPerm(id) {
  const C = CONFIG.perm;
  const lv = game.save.perm[id] || 0;
  if (!PERM_IDS.includes(id) || lv >= C.maxLevel) return false;
  const price = permPrice(id, lv);
  if (game.save.points < price) return false;
  game.save.points -= price;
  game.save.perm[id] = lv + 1;
  writeSave();
  return true;
}

// 買った強化に使ったおやつポイントの合計（段階ごとの値段を、今までに買った分だけ足す）
function permSpent() {
  let total = 0;
  for (const id of PERM_IDS) {
    const lv = game.save.perm[id] || 0;
    for (let l = 0; l < lv; l++) total += permPrice(id, l);
  }
  return total;
}

// 初期化: 買った強化を全部0に戻し、使ったおやつポイントを全部手元に戻す。戻したポイントを返す
function resetPerm() {
  const refund = permSpent();
  game.save.points += refund;
  for (const id of PERM_IDS) game.save.perm[id] = 0;
  writeSave();
  return refund;
}

// 持ち越しのちゅーるを、おやつポイントで1本買う。買えたら true（上限の本数・ポイント不足は false）
function buyCarryChuru() {
  const S = CONFIG.carryShop.churu;
  const c = game.save.carry;
  if (c.churu >= S.max || game.save.points < S.price) return false;
  game.save.points -= S.price;
  c.churu += 1;
  writeSave();
  return true;
}

// エンドレス: 続けた時間から、何段階目の強さか（rampSec ごとに1段階）
function endlessStep() {
  return game.endless ? Math.floor(game.endlessT / CONFIG.endless.rampSec) : 0;
}
function endlessSpawnMul() {
  return 1 + endlessStep() * CONFIG.endless.spawnPerStep;
}
function endlessHpMul() {
  return 1 + endlessStep() * CONFIG.endless.hpPerStep;
}
