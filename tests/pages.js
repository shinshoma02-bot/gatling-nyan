// 提出用のページ（プライバシーポリシー・サポート）の確認: node tests/pages.js
// 2ページが有ること・必要な文言・サイトマップ・アプリの設定URL・提出リストの記載が、そろっているかを見る（ブラウザは使わない）
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf-8');
let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`);
  if (!ok) failures++;
}
const base = 'https://shinshoma02-bot.github.io/gatling-nyan/';
const privacy = read('privacy.html');
const support = read('support.html');

check('プライバシーポリシーのページがある', fs.existsSync(path.join(root, 'privacy.html')));
check('サポートのページがある', fs.existsSync(path.join(root, 'support.html')));
for (const [name, text] of [['プライバシー', privacy], ['サポート', support]]) {
  check(`${name}: 問い合わせ先と運営者`, text.includes('info@wadome-do.com') && text.includes('ワドメ堂'));
  check(`${name}: 文字は17px以上・濃紺の背景`, /font-size: 17px/.test(text) && text.includes('#07060d'));
}
for (const phrase of ['運営者が集める情報', '遊んでいる端末の中にだけ保存', '運営者のサーバーへ送信することはありません', 'Game Center へ送られます', 'アプリ版（iOS）だけです', 'Unity Ads・LevelPlay', 'Google（AdMob）', 'IPアドレス', 'game-player-and-app-user-privacy-policy', 'リワード広告', 'プレイ中に広告が割り込むことはありません', '最終更新日: 2026年12月24日']) {
  check(`プライバシー: 「${phrase}」`, privacy.includes(phrase));
}
for (const phrase of ['音量', 'ON/OFF', 'ブラウザのデータ', '横向き']) {
  check(`サポート: 「${phrase}」`, support.includes(phrase));
}

const sitemap = read('sitemap.xml');
check('サイトマップに2ページがある', sitemap.includes(base + 'privacy.html') && sitemap.includes(base + 'support.html'));

const links = JSON.parse(read('app/links.json'));
check('アプリの設定に2つのURLが入っている', links.privacyPolicyUrl === base + 'privacy.html' && links.supportUrl === base + 'support.html', JSON.stringify(links));

const checklist = read('app/store/submission-checklist.md');
check('提出リストの2つのURLが埋まっている', checklist.includes(base + 'privacy.html') && checklist.includes(base + 'support.html') && !/\[ \] \*\*(プライバシーポリシー|サポート)のURL/.test(checklist));

console.log(failures ? `\n${failures} failed` : '\nall passed');
process.exit(failures ? 1 : 0);
