// アプリに入れる Web の中身（www/）を、リポジトリ直下の Web版から作る。
// Web版（GitHub Pages）の元ファイルは触らない。www/ は作り直し用なので git には入れない。
import { rmSync, mkdirSync, cpSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');   // リポジトリ直下（Web版）
const out = join(here, '..', 'www');

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
// 遊ぶのに要るもの: 画面（index.html）・スクリプト・絵とフォント・Web向けの印（favicon・manifest）
const items = ['index.html', 'js', 'assets', 'favicon.png', 'manifest.webmanifest'];
for (const item of items) {
  const src = join(root, item);
  if (!existsSync(src)) { console.log(`skip (not found): ${item}`); continue; }
  cpSync(src, join(out, item), { recursive: true });
}
// アプリの設定に出す URL（links.json）も www/ に入れる（プライバシーポリシー・サポートは後で入れる）
cpSync(join(here, '..', 'links.json'), join(out, 'links.json'));
console.log(`www を作りました: ${out}`);
