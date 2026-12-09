#!/usr/bin/env node
// 静的サイトのデータを作る: OSM の車道を、PLATEAU の浸水想定（洪水 fld・高潮 htd）の深さの区分で塗り分けた形に直す。
// 使い方: node tools/build-data.mjs --osm <osm-roads.json> --fld <fld-ward> --htd <htd-ward> --out site/data/roads.json
// 入力は各自が取得した公開データ（README の「データを作り直す」）。出力は公開データの加工物（出典は site/about.html と JSON の attribution）。
import { readFileSync, writeFileSync, readdirSync, statSync, createReadStream, mkdirSync } from 'node:fs';
import { createGunzip } from 'node:zlib';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { parseFloodGml, floodIndex } from '../lib/flood.mjs';
import { buildRoads, buildGrid } from '../lib/roads.mjs';
import { chainRings, insideAny } from '../lib/border.mjs';
import { parseRainCsv, rainIndex } from '../lib/rain.mjs';

const { values: v } = parseArgs({ options: { osm: { type: 'string' }, fld: { type: 'string' }, htd: { type: 'string' }, related: { type: 'string' }, rain: { type: 'string', multiple: true }, out: { type: 'string' } } });
if (!v.osm || !v.fld || !v.htd || !v.related || !v.out) { console.error('使い方: --osm --fld --htd --related <PLATEAU 関連データセットを展開したフォルダ> --out'); process.exit(2); }
const geo = (name) => JSON.parse(readFileSync(path.join(v.related, readdirSync(v.related).find((f) => f.endsWith(`_${name}.geojson`))), 'utf8'));
const rings = chainRings(geo('border').features.map((f) => f.geometry.coordinates)).map((r) => r.ring);
const inside = (lat, lng) => insideAny(rings, lng, lat);
// 区の内側の判定は升目で覚えて速くする
const memo = new Map();
const insideFast = (lat, lng) => { const k = `${Math.round(lat * 2e4)},${Math.round(lng * 2e4)}`; let r = memo.get(k); if (r === undefined) { r = inside(lat, lng); memo.set(k, r); } return r; };

async function readFeats(dir) {
  const files = [];
  const walk = (d) => { for (const f of readdirSync(d)) { const p = path.join(d, f); if (statSync(p).isDirectory()) walk(p); else if (/\.gml(\.gz)?$/.test(f)) files.push(p); } };
  walk(dir);
  const feats = [];
  for (const f of files) {
    let buf = '';
    const st = createReadStream(f);
    const src = f.endsWith('.gz') ? st.pipe(createGunzip()) : st;
    src.setEncoding('utf8');
    for await (const chunk of src) {
      buf += chunk;
      const last = buf.lastIndexOf('<wtr:WaterBody');
      if (last > 0) { feats.push(...parseFloodGml(buf.slice(0, last))); buf = buf.slice(last); }
    }
    feats.push(...parseFloodGml(buf));
  }
  return { files: files.length, feats };
}

const fld = await readFeats(v.fld);
const htd = await readFeats(v.htd);
const fldAt = floodIndex(fld.feats), htdAt = floodIndex(htd.feats);
const osm = JSON.parse(readFileSync(v.osm, 'utf8'));
let rainGrid;
for (const f of v.rain ?? []) rainGrid = parseRainCsv(readFileSync(f, 'utf8'), rainGrid);
const rainAt = rainGrid ? rainIndex(rainGrid) : () => undefined;
const roads = buildRoads(osm, fldAt, htdAt, insideFast, rainAt);
const grid = buildGrid(roads.bbox, fldAt, htdAt, insideFast, rainAt);
const r5 = (x) => Math.round(x * 1e5) / 1e5;
const border = rings.filter((r) => r.length >= 8).map((r) => r.map(([x, y]) => [r5(y), r5(x)]));
const stations = [...new Map(geo('station').features.map((f) => [f.properties['駅名'], f])).values()].map((f) => [f.properties['駅名'], r5(f.geometry.coordinates[1]), r5(f.geometry.coordinates[0])]);
const out = {
  version: 1,
  attribution: [
    '道路: © OpenStreetMap contributors（ODbL）',
    '浸水想定（洪水・高潮）・区の境界・駅: 国土交通省 3D都市モデル PLATEAU 江東区（2025年度）を加工して作成',
    '大雨の浸水予想: 「浸水予想区域図（改定）江東内部河川流域・隅田川及び新河岸川流域 浸水深・地盤高データ」、東京都、クリエイティブ・コモンズ・ライセンス 表示 4.0 国際（https://creativecommons.org/licenses/by/4.0/deed.ja）を加工して作成',
  ],
  ranks: ['想定なし', '0.5m未満', '0.5〜3m', '3〜5m', '5〜10m', '10〜20m', '20m以上'],
  ...roads,
  grid,
  border,
  stations,
};
mkdirSync(path.dirname(v.out), { recursive: true });
writeFileSync(v.out, JSON.stringify(out));
const cnt = (k) => { const c = {}; for (const r of roads.roads) c[r[k]] = (c[r[k]] ?? 0) + 1; return JSON.stringify(c); };
console.log(`fld GML ${fld.files} 本・多角形 ${fld.feats.length}／htd GML ${htd.files} 本・多角形 ${htd.feats.length}`);
console.log(`区間 ${roads.roads.length}（洪水の区分 ${cnt(3)}・高潮の区分 ${cnt(4)}・大雨の区分 ${cnt(6)}）・升目 ${grid.nx}×${grid.ny}`);
console.log(`出力 ${v.out} ${(statSync(v.out).size / 1e6).toFixed(2)}MB`);
