#!/usr/bin/env node
// バス停の画面だけを、別の URL（GitHub Pages）で公開するフォルダに集める。
// 地図・クイズ・経路の画面は入れない。使い方: node tools/build-pages.mjs [--out pages-dist]
import { cpSync, readFileSync, writeFileSync, rmSync, mkdirSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { parseArgs } from 'node:util';
const { values: v } = parseArgs({ options: { out: { type: 'string', default: 'pages-dist' } } });
const O = v.out, DATA = ['roads.json', 'base.json', 'bus.json', 'rain10.png', 'flood10.png', 'ground10.png'], CSS = ['style.css', 'keiro.css', 'bus.css'];
rmSync(O, { recursive: true, force: true }); mkdirSync(path.join(O, 'data'), { recursive: true });
// bus.js から import をたどって、要る部品だけを集める
const mods = new Set(), walk = (f) => { if (mods.has(f)) return; mods.add(f); for (const m of readFileSync(`site/${f}`, 'utf8').matchAll(/from '\.\/([\w-]+\.mjs)'/g)) walk(m[1]); }; walk('bus.js');
const all = [...mods, ...CSS, 'bus.html', 'bus-about.html'].map((f) => `site/${f}`).concat(DATA.map((f) => `site/data/${f}`)).sort();
const h = createHash('sha256'); for (const f of all) h.update(f).update(readFileSync(f)); const V = h.digest('hex').slice(0, 10);
const js = (t) => t.replace(/from '\.\/([\w-]+\.mjs)'/g, `from './$1?v=${V}'`).replace(/'data\/([\w-]+\.json)'/g, `'data/$1?v=${V}'`).replace(/`data\/\$\{([^}]+)\}`/g, `\`data/\${$1}?v=${V}\``);
const html = (t) => t.replace(/(src|href)="(bus\.js|(?:style|keiro|bus)\.css)"/g, `$1="$2?v=${V}"`).replaceAll('href="bus.html"', 'href="./"');
for (const f of mods) writeFileSync(path.join(O, f), js(readFileSync(`site/${f}`, 'utf8')));
for (const f of CSS) cpSync(`site/${f}`, path.join(O, f));
for (const f of DATA) cpSync(`site/data/${f}`, path.join(O, 'data', f));
writeFileSync(path.join(O, 'index.html'), html(readFileSync('site/bus.html', 'utf8'))); writeFileSync(path.join(O, 'bus-about.html'), html(readFileSync('site/bus-about.html', 'utf8')));
cpSync('open-data', path.join(O, 'open-data'), { recursive: true }); writeFileSync(path.join(O, '.nojekyll'), '');
console.log(`${O}/ ${readdirSync(O, { recursive: true }).length}件・部品 ${[...mods].join(' ')}・版の印 ${V}`);
