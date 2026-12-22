#!/usr/bin/env node
// 川の氾濫（fld）と高潮（htd）の深さの区分を、大雨と同じ約10m の升目の画像 1 枚にする（道のりに沿って深さを引くため）。
// 使い方: node tools/build-flood10.mjs --fld <fld-ward> --htd <htd-ward> [--base site/data/base.json] [--out site/data/flood10.png]
// 画素の値＝1 + fld の区分(0〜6) + 8×htd の区分(0〜6)。0＝区の外。升目の位置は base.json の rain10 と同じ（中心の点で引く）
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { fillRing, scanGml } from '../lib/raster.mjs';
import { insideAny } from '../lib/border.mjs';
import { grayPng } from '../lib/png.mjs';

const { values: v } = parseArgs({ options: { fld: { type: 'string' }, htd: { type: 'string' }, base: { type: 'string', default: 'site/data/base.json' }, roads: { type: 'string', default: 'site/data/roads.json' }, out: { type: 'string', default: 'site/data/flood10.png' } } });
if (!v.fld || !v.htd) { console.error('使い方: --fld <fld-ward> --htd <htd-ward>'); process.exit(2); }
const R = JSON.parse(readFileSync(v.base, 'utf8')).rain10, rings = JSON.parse(readFileSync(v.roads, 'utf8')).border.map((r) => r.map(([la, ln]) => [ln, la]));
// GML は 1 本で 500MB を超える物がある＝読みながら、その場で升目に塗る（重なる所は深い方）
function raster(dir) {
  const files = [], px = new Uint8Array(R.w * R.h); let n = 0;
  const walk = (d) => { for (const f of readdirSync(d)) { const p = path.join(d, f); if (statSync(p).isDirectory()) walk(p); else if (/\.gml(\.gz)?$/.test(f)) files.push(p); } };
  walk(dir);
  for (const f of files) { const b = readFileSync(f); scanGml(f.endsWith('.gz') ? gunzipSync(b) : b, (rank, ring) => { n++; fillRing(px, R, ring, rank); }); }
  console.log(`${path.basename(dir)}: ${files.length} 本・面 ${n}`);
  return px;
}
const fld = raster(v.fld), htd = raster(v.htd);
const px = new Uint8Array(R.w * R.h); let n = 0;
for (let y = 0; y < R.h; y++) for (let x = 0; x < R.w; x++) {
  if (!insideAny(rings, R.west + (x + 0.5) * R.dLng, R.north - (y + 0.5) * R.dLat)) continue;
  const k = y * R.w + x; px[k] = 1 + fld[k] + 8 * htd[k]; n++;
}
writeFileSync(v.out, grayPng(R.w, R.h, px));
console.log(`${v.out} ${R.w}×${R.h}・区内 ${n} 升・${(statSync(v.out).size / 1e3).toFixed(0)}KB`);
