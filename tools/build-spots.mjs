#!/usr/bin/env node
// クイズ10か所の 3D 用データ: 地点の近く（半径 R m）の PLATEAU の建物（高さと外形）と道、近くの避難所を局所座標にして site/data/spots.json に書く
// 使い方: node tools/build-spots.mjs --roads site/data/roads.json --bldg <bldg-ward.json> --related <関連データセット> --out site/data/spots.json
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { chooseSpotsAt, decode } from '../lib/spots.mjs';
import { toLocal } from '../site/view3d.mjs';
import { valueOf } from '../site/quiz.mjs';

const { values: v } = parseArgs({ options: { roads: { type: 'string' }, bldg: { type: 'string' }, related: { type: 'string' }, hinan: { type: 'string' }, driven: { type: 'string' }, out: { type: 'string' }, r: { type: 'string', default: '160' } } });
const R = Number(v.r);
const D = JSON.parse(readFileSync(v.roads, 'utf8'));
const bldg = JSON.parse(readFileSync(v.bldg, 'utf8')); // [[id, 高さ, [[lat,lng],…]], …]
const geo = (name) => JSON.parse(readFileSync(path.join(v.related, readdirSync(v.related).find((f) => f.endsWith(`_${name}.geojson`))), 'utf8'));
// 避難所: 国土地理院の指定避難所（--hinan・市町村別の GeoJSON）を優先し、無ければ PLATEAU の避難施設
const shelters = v.hinan
  ? JSON.parse(readFileSync(v.hinan, 'utf8')).features.map((f) => ({ name: f.properties['施設・場所名'], lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0], kind: '指定避難所' }))
  : geo('shelter').features.map((f) => ({ name: f.properties['名称'], lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0], kind: f.properties['施設の種類'] }));

// 建物の数の升目（約100m）: 周りに建物がある地点を選ぶ（3D が空にならないように）
const cnt = new Map();
for (const [, , ring] of bldg) { const k = `${Math.floor(ring[0][0] / 0.001)},${Math.floor(ring[0][1] / 0.001)}`; cnt.set(k, (cnt.get(k) ?? 0) + 1); }
const dense = ([la, ln]) => { let n = 0; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) n += cnt.get(`${Math.floor(la / 0.001) + a},${Math.floor(ln / 0.001) + b}`) ?? 0; return n >= 60; };
// --driven: tools/driven-roads.mjs の出力（カンマ区切りで複数可・このリポジトリには入っていない）。区間ごとに、通った回数が多く区間の真ん中に近い点を地点にする
const prefer = {};
if (v.driven) {
  const by = new Map();
  for (const p of v.driven.split(',').flatMap((f) => JSON.parse(readFileSync(f, 'utf8')).points)) (by.get(p.road) ?? by.set(p.road, []).get(p.road)).push(p);
  for (const [i, ps] of by) {
    const m = ps[Math.floor(ps.length / 2)];
    const best = ps.slice().sort((a, b) => b.passes.length - a.passes.length || Math.hypot(a.lat - m.lat, a.lng - m.lng) - Math.hypot(b.lat - m.lat, b.lng - m.lng))[0];
    prefer[i] = [best.lat, best.lng];
  }
}
const spots = [], drivenSpots = new Set();
for (const scKey of ['fld', 'htd', 'rain']) {
  // 写真のある道かどうかは公開のデータに書かない＝画面の出力だけ
  for (const { i, m: [lat0, lng0], driven } of chooseSpotsAt(D, { sc: scKey, ok: dense, prefer })) {
    if (driven) drivenSpots.add(`${scKey} ${D.names[D.roads[i][0]]}`);
    const r = D.roads[i], pts = decode(r, D.origin, D.scale);
    const L = toLocal(lat0, lng0);
    // 10m おきに点を足してから、半径の中だけ残す（頂点がまばらな長い道でも消えないように）
    const loc = pts.map(([la, ln]) => L(la, ln)), dense = [loc[0]];
    for (let q = 1; q < loc.length; q++) { const [a, b] = [loc[q - 1], loc[q]], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 10); for (let t = 1; t <= n; t++) dense.push([Math.round((a[0] + ((b[0] - a[0]) * t) / n) * 10) / 10, Math.round((a[1] + ((b[1] - a[1]) * t) / n) * 10) / 10]); }
    const road = dense.filter(([x, y]) => Math.hypot(x, y) < R * 1.2);
    // 道の向き: 写真のある所に置いた地点は一番近い道の点、それ以外は半径の中の真ん中の点
    const j = driven ? road.reduce((k, p, q) => (Math.hypot(...p) < Math.hypot(...road[k]) ? q : k), 0) : Math.floor(road.length / 2), a = road[Math.max(0, j - 1)], b = road[Math.min(road.length - 1, j + 1)];
    const heading = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const near = [];
    for (const [, ht, ring] of bldg) {
      const [x, y] = L(ring[0][0], ring[0][1]);
      if (Math.hypot(x, y) > R || !(ht > 0)) continue;
      const loc = ring.map(([la, ln]) => L(la, ln));
      // 道の上に建物が乗る誤差（地点の 6m 以内）は除く
      if (loc.some(([x, y]) => Math.hypot(x, y) < 6)) continue;
      near.push([Math.round(ht * 10) / 10, loc]);
    }
    const sh = shelters.map((s) => ({ ...s, d: Math.hypot(...L(s.lat, s.lng)) })).sort((p, q) => p.d - q.d).slice(0, 3).map((s) => [s.name, Math.round(s.lat * 1e5) / 1e5, Math.round(s.lng * 1e5) / 1e5]);
    spots.push({ sc: scKey, road: i, name: D.names[r[0]], lat: Math.round(lat0 * 1e5) / 1e5, lng: Math.round(lng0 * 1e5) / 1e5, rank: valueOf(r, scKey), under: r[2], heading: Math.round(heading * 1000) / 1000, roadLocal: road, bldg: near, shelters: sh });
  }
}
const attribution = ['建物: 国土交通省 3D都市モデル PLATEAU 江東区を加工して作成', '道路: © OpenStreetMap contributors（ODbL）'];
attribution.push(v.hinan ? '避難所: 「指定緊急避難場所・指定避難所データ」（国土地理院）（https://hinanmap.gsi.go.jp/）の江東区の指定避難所をもとに作成' : '避難所: 国土交通省 PLATEAU 江東区の避難施設を加工して作成');
const out = { version: 1, attribution, shelterSource: v.hinan ? 'gsi' : 'plateau', radiusM: R, spots, shelters: shelters.map((s) => [s.name, Math.round(s.lat * 1e5) / 1e5, Math.round(s.lng * 1e5) / 1e5]) };
writeFileSync(v.out, JSON.stringify(out));
for (const s of spots) console.log(s.sc, s.rank, s.under ? 'アンダーパス' : '', drivenSpots.has(`${s.sc} ${s.name}`) ? '写真あり' : '', s.name, `建物 ${s.bldg.length}`);
console.log(`出力 ${v.out} ${(statSync(v.out).size / 1e6).toFixed(2)}MB`);
