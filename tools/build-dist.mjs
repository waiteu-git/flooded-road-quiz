#!/usr/bin/env node
// 配布用フォルダ dist/ を作る（site/ を写し、street.js のキーの差し込み口を埋める）。dist/ は git の外。
// 使い方: node tools/build-dist.mjs [--key-file <Maps Embed API のキーを1行だけ書いたファイル>] [--media <写真のフォルダ>]
// 実写の写真（site/media）は既定では入れない。看板の確認が済んだ物だけ --media で入れる（build-media.mjs で作る）
// キーは画面に出さない・ログに出さない。--key-file が無ければ差し込み口のまま（街の写真は「準備中」と出る）
import { cpSync, readFileSync, writeFileSync, rmSync, existsSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { parseArgs } from 'node:util';

const { values: v } = parseArgs({ options: { 'key-file': { type: 'string' }, media: { type: 'string' }, out: { type: 'string', default: 'dist' } } });
const OUT = v.out;
rmSync(OUT, { recursive: true, force: true });
cpSync('site', OUT, { recursive: true, filter: (f) => path.relative('site', f).split(path.sep)[0] !== 'media' });
if (v.media) { if (!existsSync(path.join(v.media, 'index.json'))) { console.error('--media のフォルダに index.json がありません'); process.exit(2); } cpSync(v.media, path.join(OUT, 'media'), { recursive: true, dereference: true }); }
// 版の印: site の中身から作る。呼び出しに ?v= を付け、デプロイし直した時に古い部品が残らないようにする
const files = []; const walk = (d) => { for (const f of readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (p === path.join('site', 'media')) continue; if (f.isDirectory()) walk(p); else files.push(p); } }; walk('site');
const h = createHash('sha256'); for (const f of files.sort()) h.update(f).update(readFileSync(f));
// 写真を入れる時は写真も印に入れる（写真だけ差し替えて上げ直した時も古い写真が残らない）
if (v.media) for (const f of readdirSync(v.media).sort()) h.update(f).update(readFileSync(path.join(v.media, f)));
const VER = h.digest('hex').slice(0, 10);
for (const f of files) {
  const rel = path.relative('site', f), out = path.join(OUT, rel);
  if (/\.html$/.test(f)) {
    let t = readFileSync(out, 'utf8');
    t = t.replace(/(src|href)="((?:app|street|keiro)\.js|(?:style|keiro)\.css)"/g, `$1="$2?v=${VER}"`);
    writeFileSync(out, t);
  } else if (/\.(m?js)$/.test(f)) {
    let t = readFileSync(out, 'utf8');
    t = t.replace(/from '\.\/([\w-]+\.mjs)'/g, `from './$1?v=${VER}'`)
      .replace(/fetch\('data\/([\w-]+\.json)'\)/g, `fetch('data/$1?v=${VER}')`)
      .replace(/`data\/\$\{([^}]+)\}`/g, `\`data/\${$1}?v=${VER}\``)
      .replace("fetch('media/index.json')", `fetch('media/index.json?v=${VER}')`)
      .replace(/`media\/\$\{([^}]+)\}`/g, `\`media/\${$1}?v=${VER}\``);
    writeFileSync(out, t);
  }
}
let key = '';
if (v['key-file']) {
  if (!existsSync(v['key-file'])) { console.error('キーのファイルが見つかりません'); process.exit(2); }
  key = readFileSync(v['key-file'], 'utf8').trim();
  if (!/^[A-Za-z0-9_-]{20,60}$/.test(key)) { console.error('キーの形が想定と違います（中身は表示しません）'); process.exit(2); }
}
const p = path.join(OUT, 'street.js');
const src = readFileSync(p, 'utf8');
if (!src.includes("'__EMBED_KEY__'")) { console.error('差し込み口が見つかりません'); process.exit(2); }
if (key) writeFileSync(p, src.replace("'__EMBED_KEY__'", JSON.stringify(key)));
console.log(`${OUT}/ を作りました（街の写真のキー: ${key ? '差し込み済み' : 'なし＝準備中の表示'}・実写の写真: ${v.media ? 'あり' : 'なし'}・版の印 ${VER}）`);
