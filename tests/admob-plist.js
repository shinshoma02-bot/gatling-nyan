// AdMob 用の設定の照合（Info.plist）: node tests/admob-plist.js
// 1) GADApplicationIdentifier が、AdMob のアプリIDと一致する（無いと起動時に落ちる）
// 2) SKAdNetworkItems に、Google の公式一覧の ID が全部入っている（2026-12-21 に公式一覧と照合: 50件）
// 3) 既存の Unity Ads / LevelPlay 分の ID を消していない（既存の件数を下回らない）
// 4) 直接の AdMob 設定（js/config.js の admob.enabled）は、既定で false のまま
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`);
  if (!ok) failures++;
}

const plist = fs.readFileSync(path.join(root, 'app/ios/App/App/Info.plist'), 'utf8');
const config = fs.readFileSync(path.join(root, 'js/config.js'), 'utf8');

// 1)
const gadId = (plist.match(/<key>GADApplicationIdentifier<\/key>\s*<string>([^<]+)<\/string>/) || [])[1];
check('GADApplicationIdentifier が AdMob のアプリIDと一致', gadId === 'ca-app-pub-9366895654732858~2719982239', gadId || '無し');

// 2) Google 公式一覧（developers.google.com/admob/ios/ios14 の SKAdNetworkIdentifier 50件）
const GOOGLE = `cstr6suwn9 4fzdc2evr5 2fnua5tdw4 ydx93a7ass p78axxw29g v72qych5uu ludvb6z3bs cp8zw746q7 3sh42y64q3 c6k4g5qg8m s39g8k73mm
wg4vff78zm 3qy4746246 f38h382jlk hs6bdukanm mlmmfzh3r3 v4nxqhlyqp wzmmz9fp6w su67r6k2v3 yclnxrl5pm t38b2kh725 7ug5zh24hu gta9lk7p23
vutu7akeur y5ghdn5j9k v9wttpbfk9 n38lu8286q 47vhws6wlr kbd757ywx3 9t245vhmpl a2p9lx4jpn 22mmun2rn5 44jx6755aq k674qkevps 4468km3ulz
2u9pt9hc89 8s468mfl3y klf5c3l5u5 ppxm28t8ap kbmxgpxpgc uw77j35x4d 578prtvx9j 4dzt52r2t5 tl55sbb4fm c3frkrj4fj e5fvkxwrpn 8c4e2ghe7u
3rd42ekr43 97r2b46745 3qcr597p9d`.split(/\s+/).map((s) => s + '.skadnetwork');
const have = new Set([...plist.matchAll(/<string>([a-z0-9]+\.skadnetwork)<\/string>/g)].map((m) => m[1]));
const missing = GOOGLE.filter((id) => !have.has(id));
check('SKAdNetwork に Google 公式の ID が全部ある', missing.length === 0, missing.length ? '無い: ' + missing.join(', ') : `${GOOGLE.length}件`);

// 3) 既存の分（Unity Ads / LevelPlay 等）を消していない: 2026-12-21 時点で 90 件
check('SKAdNetwork の件数が既存を下回らない（既存 90 件）', have.size >= 90, `現在 ${have.size} 件`);
check('cstr6suwn9 は重複なく1件', (plist.match(/cstr6suwn9\.skadnetwork/g) || []).length === 1);

// 4) 直接の AdMob は既定で無効（初期化も読み込みも走らない）
const admobBlock = (config.match(/admob:\s*\{\s*enabled:\s*(true|false)/) || [])[1];
check('CONFIG.ads.admob.enabled は既定で false', admobBlock === 'false', admobBlock || '不明');

console.log(failures ? `\n${failures} FAILED` : '\nALL PASS');
process.exit(failures ? 1 : 0);
