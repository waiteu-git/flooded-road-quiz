#!/usr/bin/env node
// ほかの人が使えるデータを書き出す: 道の区間とバス停の浸水の想定（GeoJSON・JSON-LD としても読める）
// 使い方: node tools/build-open.mjs --osm <osm-roads.json> --base <公開する URL> [--out open-data]
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { readGray } from '../lib/readpng.mjs';
import { depthGrid, rangeOf } from '../site/path.mjs';
import { valueOf } from '../site/quiz.mjs';

const { values: v } = parseArgs({ options: { osm: { type: 'string' }, base: { type: 'string' }, out: { type: 'string', default: 'open-data' } } });
if (!v.osm || !v.base) { console.error('使い方: --osm <osm-roads.json> --base <URL>'); process.exit(2); }
const J = (f) => JSON.parse(readFileSync(f, 'utf8')), P = 'site/data/';
const D = J(P + 'roads.json'), A = J(P + 'road-aux.json'), B = J(P + 'base.json'), U = J(P + 'bus.json'), osm = J(v.osm), R = B.rain10;
const r = readGray(readFileSync(P + 'rain10.png')), f = readGray(readFileSync(P + 'flood10.png')), depthAt = depthGrid(R, (i, j) => r.at(i, j), (i, j) => f.at(i, j));
const KEY = { rain: 'rain', fld: 'river', htd: 'surge' };
// 深さは m。上限の決まっていない区分（2m以上・20m以上）は max を null にする。範囲外は両方 null
const depth = (get) => Object.fromEntries(Object.entries(KEY).flatMap(([sc, k]) => { const d = rangeOf(get(sc), sc), open = d && /以上$/.test(d.label); return [[`${k}_min_m`, d ? d.lo : null], [`${k}_max_m`, d ? (open ? null : d.hi) : null], [`${k}_label`, d ? d.label : '想定の範囲外']]; }));

// 区間 → OpenStreetMap の way の番号
const pos = new Map(), edge = new Map(), k4 = (p, q) => `${p[0]},${p[1]},${q[0]},${q[1]}`;
for (const e of osm.elements) if (e.type === 'node') pos.set(e.id, [Math.round((e.lat - D.origin[0]) * D.scale), Math.round(((e.lon ?? e.lng) - D.origin[1]) * D.scale)]);
for (const w of osm.elements) { if (w.type !== 'way' || !w.tags?.highway) continue; const p = w.nodes.map((n) => pos.get(n)).filter(Boolean); for (let i = 0; i + 1 < p.length; i++) { const k = k4(p[i], p[i + 1]); if (!edge.has(k)) edge.set(k, w.id); } }
const way = (id) => `https://www.openstreetmap.org/way/${id}`, round = (x) => Math.round(x * 1e6) / 1e6;
let missing = 0;
const segs = D.roads.map((x, i) => {
  const c = []; let a = 0, b = 0; for (let j = 0; j < x[5].length; j += 2) { a += x[5][j]; b += x[5][j + 1]; c.push([a, b]); }
  const id = edge.get(k4(c[0], c[1])); if (!id) missing++;
  return { i, id, xy: c.map(([p, q]) => [round(D.origin[1] + q / D.scale), round(D.origin[0] + p / D.scale)]), x };
});
if (missing) { console.error(`way の見つからない区間 ${missing}`); process.exit(1); }
const roads = segs.map(({ i, id, xy, x }) => ({ type: 'Feature', id: `road/${i}`, geometry: { type: 'LineString', coordinates: xy }, properties: { name: D.names[x[0]] || null, osm_way: way(id), road_class: D.classes[x[1]], underpass: x[2] === 1, bridge: A.bridge[i] === '1', ...depth((sc) => valueOf(x, sc)) } }));
// のりばに一番近い道（50m 以内）
const K = Math.cos((35.67 * Math.PI) / 180);
function nearest(la, ln) {
  let best = 50, out = null;
  for (const s of segs) for (let j = 1; j < s.xy.length; j++) { const [b, a] = s.xy[j - 1], [d, c] = s.xy[j]; if (Math.min(a, c) - la > 0.0006 || la - Math.max(a, c) > 0.0006) continue; const x1 = (b - ln) * 111320 * K, y1 = (a - la) * 110540, dx = (d - b) * 111320 * K, dy = (c - a) * 110540, t = Math.max(0, Math.min(1, -(x1 * dx + y1 * dy) / (dx * dx + dy * dy || 1))), m = Math.hypot(x1 + dx * t, y1 + dy * t); if (m < best) { best = m; out = s; } }
  return out;
}
const lines = new Map(); for (const l of U.lines) for (const q of l.seq) if (Array.isArray(q)) { const k = q.join(); (lines.get(k) ?? lines.set(k, new Set()).get(k)).add(l.n.replace(/\(.*\)$/, '')); }
const stops = U.stops.flatMap(([name, kana, ps], s) => ps.map(([id, la, ln, platform, trips], p) => { const n = nearest(la, ln); return { type: 'Feature', id: `stop/${id}`, geometry: { type: 'Point', coordinates: [ln, la] }, properties: { name, kana, platform: platform || null, gtfs_stop_id: id, routes: [...(lines.get(`${s},${p}`) ?? [])], weekday_trips: trips, nearest_road: n ? `road/${n.i}` : null, osm_way: n ? way(n.id) : null, ...depth((sc) => depthAt(sc, la, ln)) } }; }));

const base = v.base.endsWith('/') ? v.base : `${v.base}/`, V = `${base}README.md#`;
const context = { '@version': 1.1, '@base': base, geojson: 'https://purl.org/geojson/vocab#', schema: 'https://schema.org/', gtfs: 'http://vocab.gtfs.org/terms#', v: V, id: '@id', type: '@type', FeatureCollection: 'geojson:FeatureCollection', Feature: 'geojson:Feature', Point: 'geojson:Point', LineString: 'geojson:LineString', features: 'geojson:features', geometry: 'geojson:geometry', coordinates: { '@id': 'geojson:coordinates', '@container': '@list' }, properties: '@nest', name: 'schema:name', kana: 'schema:alternateName', license: { '@id': 'schema:license', '@type': '@id' }, attribution: 'schema:creditText', platform: 'gtfs:platformCode', gtfs_stop_id: 'schema:identifier', osm_way: { '@id': 'http://www.w3.org/2000/01/rdf-schema#seeAlso', '@type': '@id' }, nearest_road: { '@id': 'v:nearest_road', '@type': '@id' }, ...Object.fromEntries(['routes', 'weekday_trips', 'road_class', 'underpass', 'bridge', ...Object.values(KEY).flatMap((k) => [`${k}_min_m`, `${k}_max_m`, `${k}_label`])].map((k) => [k, `v:${k}`])) };
const credit = ['国土交通省 3D都市モデル PLATEAU 江東区（2025年度）を加工して作成', '「浸水予想区域図（改定）江東内部河川流域・隅田川及び新河岸川流域 浸水深・地盤高データ」、東京都、CC BY 4.0 を加工して作成', '© OpenStreetMap contributors（ODbL 1.0）'], bus = `東京都交通局・公共交通オープンデータ協議会、東京都交通局 バス関連情報、CC BY 4.0 を加工して作成（${U.fetched} 取得）`;
const write = (n, features, attribution) => { mkdirSync(v.out, { recursive: true }); const head = JSON.stringify({ '@context': context, type: 'FeatureCollection', license: 'https://opendatacommons.org/licenses/odbl/1-0/', attribution }); writeFileSync(`${v.out}/${n}`, `${head.slice(0, -1)},"features":[\n${features.map((x) => JSON.stringify(x)).join(',\n')}\n]}\n`); console.log(`${n} ${features.length}件`); };
write('roads.geojson', roads, credit); write('bus-stops.geojson', stops, [...credit, bus]);
console.log(`道に結び付いたのりば ${stops.filter((x) => x.properties.osm_way).length}/${stops.length}`);
