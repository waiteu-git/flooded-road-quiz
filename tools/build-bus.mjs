#!/usr/bin/env node
// 都営バスの GTFS（公共交通オープンデータセンター・CC BY 4.0）から、区の中の停留所と路線を取り出して site/data/bus.json を作る。
// 使い方: node tools/build-bus.mjs --gtfs <展開したフォルダ> --fetched 2026-12-24 [--day 20270112]
// 便の数は --day（既定は平日の火曜）に動く便で数える
import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { parseCsv, activeServices, insideRings, rangesOn, bridgeTest } from '../lib/bus.mjs';

const { values: v } = parseArgs({ options: { gtfs: { type: 'string' }, fetched: { type: 'string' }, day: { type: 'string', default: '20270112' }, roads: { type: 'string', default: 'site/data/roads.json' }, aux: { type: 'string', default: 'site/data/road-aux.json' }, out: { type: 'string', default: 'site/data/bus.json' } } });
if (!v.gtfs || !v.fetched) { console.error('使い方: --gtfs <フォルダ> --fetched <取得日>'); process.exit(2); }
const T = (n) => parseCsv(readFileSync(`${v.gtfs}/${n}.txt`, 'utf8'));
const D = JSON.parse(readFileSync(v.roads, 'utf8')), A = JSON.parse(readFileSync(v.aux, 'utf8'));
const inside = insideRings(D.border);

// 道の線と橋の印
const segs = [];
const addSeg = (pack, br) => { let a = 0, b = 0, p = null; for (let i = 0; i < pack.length; i += 2) { a += pack[i]; b += pack[i + 1]; const q = [D.origin[0] + a / D.scale, D.origin[1] + b / D.scale]; if (p) segs.push([...p, ...q, br]); p = q; } };
D.roads.forEach((r, i) => addSeg(r[5], A.bridge[i] === '1'));
for (const l of A.links ?? []) addSeg(l[2], l[4] === 1 || l[4] === '1');
const onBridge = bridgeTest(segs);

const kana = new Map(T('translations').filter((t) => t.table_name === 'stops' && t.field_name === 'stop_name' && t.language === 'ja-Hrkt').map((t) => [t.record_id, t.translation]));
const all = new Map(T('stops').map((s) => [s.stop_id, s]));
const on = activeServices(T('calendar'), T('calendar_dates'), v.day);
const routes = new Map(T('routes').map((r) => [r.route_id, r.route_short_name.normalize('NFKC')]));
const trips = new Map(T('trips').filter((t) => on.has(t.service_id)).map((t) => [t.trip_id, t]));
// 便ごとの停留所の並び
const seqs = new Map();
for (const l of readFileSync(`${v.gtfs}/stop_times.txt`, 'utf8').split('\n').slice(1)) { const c = l.split(','); if (!trips.has(c[0])) continue; (seqs.get(c[0]) ?? seqs.set(c[0], []).get(c[0])).push([Number(c[4]), c[3]]); }
const count = new Map(), pats = new Map();
for (const [id, q] of seqs) {
  q.sort((a, b) => a[0] - b[0]); const s = q.map((x) => x[1]), t = trips.get(id);
  for (const x of new Set(s)) count.set(x, (count.get(x) ?? 0) + 1);
  const k = `${t.route_id}|${t.direction_id}`, p = `${t.shape_id}|${s.join(',')}`, m = pats.get(k) ?? pats.set(k, new Map()).get(k), o = m.get(p) ?? m.set(p, { n: 0, s, shape: t.shape_id, to: t.trip_headsign, route: t.route_id }).get(p); o.n++;
}
// 停留所（名前でまとめ、のりばを並べる）
const stops = [], byId = new Map(), byName = new Map();
for (const s of all.values()) {
  if (s.location_type === '1' || !inside(+s.stop_lat, +s.stop_lon) || !count.get(s.stop_id)) continue;
  const key = s.parent_station || s.stop_name; let i = byName.get(key);
  if (i === undefined) { i = stops.length; byName.set(key, i); stops.push([s.stop_name, kana.get(s.stop_id) ?? '', []]); }
  byId.set(s.stop_id, [i, stops[i][2].length]);
  stops[i][2].push([s.stop_id, +(+s.stop_lat).toFixed(6), +(+s.stop_lon).toFixed(6), s.platform_code, count.get(s.stop_id)]);
}
const shp = new Map(); for (const p of T('shapes')) (shp.get(p.shape_id) ?? shp.set(p.shape_id, []).get(p.shape_id)).push([+p.shape_pt_sequence, +p.shape_pt_lat, +p.shape_pt_lon]);
const pack = (L) => { const o = []; let a = 0, b = 0; for (const [la, ln] of L) { const x = Math.round((la - D.origin[0]) * 1e5), y = Math.round((ln - D.origin[1]) * 1e5); o.push(x - a, y - b); a = x; b = y; } return o; };
const lines = [];
const covered = new Set();
const lineOf = (k, o, total) => {
  if (o.s.filter((x) => byId.has(x)).length < 2) return;
  // 線の形が無い路線は、停留所を順に結ぶ
  const L = shp.get(o.shape)?.sort((a, b) => a[0] - b[0]).map(([, a, b]) => [a, b]) ?? o.s.map((x) => [+all.get(x).stop_lat, +all.get(x).stop_lon]);
  for (const x of o.s) covered.add(x);
  lines.push({ n: routes.get(o.route), id: o.route, dir: k.split('|')[1], to: o.to, trips: total, seq: o.s.map((x) => byId.get(x) ?? all.get(x).stop_name), line: pack(L), in: rangesOn(L, inside), bridge: rangesOn(L, (a, b) => inside(a, b) && onBridge(a, b)) });
};
const rest = [];
for (const [k, m] of pats) { const P = [...m.values()].sort((a, b) => b.n - a.n); lineOf(k, P[0], P.reduce((s, o) => s + o.n, 0)); rest.push(...P.slice(1).map((o) => [k, o])); }
// 一番多い経路だけでは出てこないのりばがあれば、そこを通る経路を、便の多い順に足す
rest.sort((a, b) => b[1].n - a[1].n);
for (const id of byId.keys()) if (!covered.has(id)) { const r = rest.find(([, o]) => o.s.includes(id)); if (r) lineOf(r[0], r[1], r[1].n); }
const alone = [...byId.keys()].filter((x) => !covered.has(x)); if (alone.length) console.error(`路線の付かないのりば: ${alone.map((x) => all.get(x).stop_name).join('・')}`);
lines.sort((a, b) => a.n.localeCompare(b.n, 'ja') || a.dir.localeCompare(b.dir) || b.trips - a.trips);
const feed = T('feed_info')[0];
writeFileSync(v.out, JSON.stringify({ version: 1, attribution: '東京都交通局・公共交通オープンデータ協議会「東京都交通局 バス関連情報」（CC BY 4.0）を加工して作成', source: 'https://ckan.odpt.org/dataset/b_bus_gtfs_jp-toei', fetched: v.fetched, feed: feed.feed_version, day: v.day, origin: D.origin, scale: 1e5, stops, lines }));
const poles = stops.reduce((s, x) => s + x[2].length, 0);
console.log(`停留所 ${stops.length}・のりば ${poles}・路線 ${new Set(lines.map((l) => l.n)).size}（向き ${lines.length}）→ ${v.out}`);
