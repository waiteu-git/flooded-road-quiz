#!/usr/bin/env node
// 解説の地図の下地: 水面・緑地（PLATEAU 土地利用）・町丁目の名前・鉄道（PLATEAU 関連データセット）を site/data/base.json に、
// 大雨の深さの区分（東京都 浸水予想区域図・約10m）を site/data/rain10.png（8bit・値＝区分+1・0＝点なし）にする
// 使い方: node tools/build-base.mjs --luse2 <plateau-luse2.json> --related <関連データセット> --rain <csv> [--rain <csv>] --out-dir site/data
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { chainRings, insideAny } from '../lib/border.mjs';
import { parseRainCsv, rainBin } from '../lib/rain.mjs';
import { simplify, pack, areaM2 } from '../lib/simplify.mjs';
import { grayPng } from '../lib/png.mjs';

const { values: v } = parseArgs({ options: { luse2: { type: 'string' }, related: { type: 'string' }, rain: { type: 'string', multiple: true }, 'out-dir': { type: 'string' } } });
const geo = (name) => JSON.parse(readFileSync(path.join(v.related, readdirSync(v.related).find((f) => f.endsWith(`_${name}.geojson`))), 'utf8'));
const rings = chainRings(geo('border').features.map((f) => f.geometry.coordinates)).map((r) => r.ring);
const inside = (lat, lng) => insideAny(rings, lng, lat);
let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
for (const r of rings) for (const [ln, la] of r) { if (la < a) a = la; if (ln < b) b = ln; if (la > c) c = la; if (ln > d) d = ln; }
const origin = [Math.floor(a * 1000) / 1000, Math.floor(b * 1000) / 1000];

const L = JSON.parse(readFileSync(v.luse2, 'utf8'));
const near = (ring) => ring.some(([la, ln]) => la >= a - 0.002 && la <= c + 0.002 && ln >= b - 0.002 && ln <= d + 0.002);
const areas = { water: [], green: [] };
for (const [k, ring] of L.areas) {
  if (k > 1 || !near(ring) || areaM2(ring) < 150) continue;
  const s = simplify(ring, 1.5);
  if (s.length >= 3) areas[k === 0 ? 'water' : 'green'].push(pack(s, origin));
}
const towns = L.towns.filter(([, la, ln]) => inside(la, ln)).map(([n, la, ln]) => [n, Math.round(la * 1e5) / 1e5, Math.round(ln * 1e5) / 1e5]);
const rail = [];
for (const f of geo('railway').features) {
  const g = f.geometry, lines = g.type === 'MultiLineString' ? g.coordinates : [g.coordinates];
  for (const l of lines) { const s = simplify(l.map(([ln, la]) => [la, ln]), 2); if (s.length >= 2) rail.push(pack(s, origin)); }
}

// 大雨の深さ（10m）: 区の範囲の升目に、区分+1 を入れる
let grid; const ground = new Map();
for (const f of v.rain ?? []) grid = parseRainCsv(readFileSync(f, 'utf8'), grid, ground);
const j0 = Math.floor(a * 12000), j1 = Math.floor(c * 12000), i0 = Math.floor(b * 8000), i1 = Math.floor(d * 8000);
const W = i1 - i0 + 1, H = j1 - j0 + 1, px = new Uint8Array(W * H), gp = new Uint8Array(W * H);
// 地盤高: 値＝round((m+7)/0.06)+1（-7m〜+8.2m・6cm 刻み・それより高い所は 8.2m に丸める）・0＝なし。基準面は未確認＝画面では周りとの差と区の中の順位だけに使う
const gv = []; const enc = (m) => Math.max(1, Math.min(255, Math.round((m + 7) / 0.06) + 1));
let n = 0;
for (let y = 0; y < H; y++) {
  const jj = j1 - y;
  for (let x = 0; x < W; x++) {
    const dd = grid?.get(jj * 1e7 + (i0 + x));
    if (dd === undefined) continue;
    const la = (jj + 0.5) / 12000, ln = (i0 + x + 0.5) / 8000;
    if (!inside(la, ln)) continue;
    px[y * W + x] = rainBin(dd) + 1; n++;
    const g = ground.get(jj * 1e7 + (i0 + x)); if (g !== undefined) { gp[y * W + x] = enc(g); gv.push(g); }
  }
}
writeFileSync(path.join(v['out-dir'], 'rain10.png'), grayPng(W, H, px));
writeFileSync(path.join(v['out-dir'], 'ground10.png'), grayPng(W, H, gp));
gv.sort((p, q) => p - q);
const pct = Array.from({ length: 101 }, (_, k) => Math.round(gv[Math.min(gv.length - 1, Math.floor((k / 100) * (gv.length - 1)))] * 100) / 100);
const out = {
  version: 1,
  attribution: ['水面・緑地・町丁目・鉄道: 国土交通省 3D都市モデル PLATEAU 江東区を加工して作成', '大雨の浸水予想（約10m）: 東京都 浸水予想区域図（改定）（CC BY 4.0）を加工して作成'],
  origin, scale: 1e5, areas, towns, rail,
  rain10: { file: 'rain10.png', north: (j1 + 1) / 12000, west: i0 / 8000, dLat: 1 / 12000, dLng: 1 / 8000, w: W, h: H },
  ground10: { file: 'ground10.png', min: -7, step: 0.06, pct },
};
writeFileSync(path.join(v['out-dir'], 'base.json'), JSON.stringify(out));
const sz = (f) => (statSync(path.join(v['out-dir'], f)).size / 1e6).toFixed(2);
console.log(`水面 ${areas.water.length}・緑地 ${areas.green.length}・町丁目 ${towns.length}・鉄道 ${rail.length}・大雨の点 ${n}（${W}×${H}）`);
console.log(`base.json ${sz('base.json')}MB・rain10.png ${sz('rain10.png')}MB・ground10.png ${sz('ground10.png')}MB・地盤高 ${gv.length} 点（${gv[0]}〜${gv[gv.length - 1]}m）`);
