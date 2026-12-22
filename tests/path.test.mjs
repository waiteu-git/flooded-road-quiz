import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { addLinks, buildCarGraph, nearest, carPath, depthGrid, samplePath, kindAt, rangeOf, summarize, byRoad, pointAt, stepAt, searchPlaces, distText } from '../site/path.mjs';
import { readGray } from '../lib/readpng.mjs';
import { onewayOf, isBridge, auxOf, linksOf } from '../lib/aux.mjs';

const D0 = JSON.parse(readFileSync(new URL('../site/data/roads.json', import.meta.url)));
const A0 = JSON.parse(readFileSync(new URL('../site/data/road-aux.json', import.meta.url)));
const B = JSON.parse(readFileSync(new URL('../site/data/base.json', import.meta.url)));
const px = (f) => readGray(readFileSync(new URL(`../site/data/${f}`, import.meta.url)));
const rain = px('rain10.png'), flood = px('flood10.png'), depthAt = depthGrid(B.rain10, rain.at, flood.at);
const [D, A] = addLinks(D0, A0), g = buildCarGraph(D, A);
const st = (n) => { const s = D.stations.find((x) => x[0] === n); return nearest(g, s[1], s[2]).node; };

test('一方通行と橋のタグ', () => {
  assert.equal(onewayOf({ oneway: 'yes' }), 1); assert.equal(onewayOf({ oneway: '-1' }), 2); assert.equal(onewayOf({ junction: 'roundabout' }), 1);
  assert.equal(onewayOf({ oneway: 'no', junction: 'roundabout' }), 0); assert.equal(onewayOf({}), 0);
  assert.equal(isBridge({ bridge: 'yes' }), true); assert.equal(isBridge({ bridge: 'no' }), false);
});
test('印は区間の数と同じ長さ', () => { assert.equal(A.oneway.length, D.roads.length); assert.equal(A.bridge.length, D.roads.length); });
test('水の上で落ちた橋をつなぎ直す（つながない橋は足さない・元の道は変えない）', () => {
  const D2 = { origin: [35, 139], scale: 1e5, names: [''], roads: [[0, 3, 0, 0, 0, [0, 0, 100, 0], 0], [0, 3, 0, 0, 0, [300, 0, 100, 0], 0]] };
  const osm = { elements: [...[0, 100, 300, 400, 900].map((x, i) => ({ type: 'node', id: i, lat: 35 + x / 1e5, lon: 139 })), { type: 'way', nodes: [1, 2], tags: { highway: 'tertiary', bridge: 'yes', oneway: 'yes', name: '橋' } }, { type: 'way', nodes: [3, 4], tags: { highway: 'tertiary', bridge: 'yes' } }] };
  const links = linksOf(D2, osm, () => 2); assert.deepEqual(links, [['橋', 2, [100, 0, 200, 0], 1, 1]]);
  const [D3, A3] = addLinks(D2, { oneway: '00', bridge: '00', links }); assert.equal(D2.roads.length, 2); assert.deepEqual([D3.roads.length, D3.names[D3.roads[2][0]], A3.oneway, A3.bridge], [3, '橋', '001', '001']);
});
test('どの駅も、近くの道から出発できる', () => { for (const [n, la, ln] of D.stations) assert.ok(nearest(g, la, ln).dist < 200, `${n} ${Math.round(nearest(g, la, ln).dist)}m`); });
test('印は点の並びの向きで付く', () => {
  const D2 = { origin: [35, 139], scale: 1e5, roads: [[0, 3, 0, 0, 0, [0, 0, 100, 0], 0]] };
  const osm = { elements: [{ type: 'node', id: 1, lat: 35, lon: 139 }, { type: 'node', id: 2, lat: 35.001, lon: 139 }, { type: 'way', nodes: [1, 2], tags: { highway: 'residential', oneway: 'yes', bridge: 'yes' } }] };
  assert.deepEqual(auxOf(D2, osm), { oneway: '1', bridge: '1', missing: 0 });
});
test('駅から駅へつながり、道のりが直線より長く、足し算が合う', () => {
  for (const [a, b] of [['東陽町駅', '亀戸駅'], ['門前仲町駅', '大島駅'], ['豊洲駅', '新木場駅']]) {
    const p = carPath(g, D, [st(a), st(b)]); assert.ok(p, `${a}→${b}`);
    const [q, r] = [p.steps[0].from, p.steps.at(-1).to], straight = Math.hypot((q[0] - r[0]) * 110540, (q[1] - r[1]) * 111320 * g.K);
    assert.ok(p.len >= straight * 0.999 && p.len < straight * 2.2, `${a}→${b} ${Math.round(p.len)} / ${Math.round(straight)}`);
    const S = samplePath(p, D, A, depthAt);
    for (const sc of ['fld', 'htd', 'rain']) { const s = summarize(S, sc); assert.ok(Math.abs(s.hard + s.wet + s.under + s.none + s.bridge + s.out - p.len) < 1); }
    for (let i = 1; i < p.steps.length; i++) assert.deepEqual(p.steps[i].from, p.steps[i - 1].to);
  }
});
test('一方通行を守る（守れる時は逆に走らない）', () => {
  const p = carPath(g, D, [st('東陽町駅'), st('亀戸駅')]); assert.equal(p.relaxed, false);
  for (const s of p.steps) { const u = g.xy.indexOf(s.from), e = g.adj[u].find(([v, , ri]) => ri === s.ri && g.xy[v] === s.to); assert.equal(e[3], true); }
});
test('通る所を足すと、そこを通る', () => {
  const v = st('住吉駅'), p = carPath(g, D, [st('東陽町駅'), v, st('亀戸駅')]);
  assert.ok(p.steps.some((s) => Math.hypot((s.to[0] - g.xy[v][0]) * 110540, (s.to[1] - g.xy[v][1]) * 111320 * g.K) <= 40));
});
test('大通りの反対の車線に付いて、すぐ戻る経路にならない', () => {
  const p = carPath(g, D, [st('清澄白河駅'), st('豊洲駅')]), a = p.steps[0].from, d = (q) => Math.hypot((q[0] - a[0]) * 110540, (q[1] - a[1]) * 111320 * g.K);
  assert.ok(d(pointAt(p, 400)) > 250, String(d(pointAt(p, 400))));
});
test('同じ場所どうしは道のりなし', () => { const a = st('東陽町駅'); assert.equal(carPath(g, D, [a, a]), null); });
test('升目の深さは、区間ごとの一番深い値を超えない（区間の値は通る升目を全部含む）', () => {
  let n = 0, over = 0;
  for (const [a, b] of [['東陽町駅', '亀戸駅'], ['豊洲駅', '新木場駅'], ['木場駅', '東大島駅']]) for (const x of samplePath(carPath(g, D, [st(a), st(b)]), D, A, depthAt).list) {
    n++; const r = D.roads[x.ri]; if (x.v.rain > (r[6] ?? -1) || x.v.fld > r[3] || x.v.htd > r[4]) over++;
  }
  assert.ok(n > 1000 && over / n < 0.03, `${over}/${n}`);
});
test('通りごとのまとめ: 30cm 以上の長さの合計が合い、最初の所は一番手前', () => {
  const S = samplePath(carPath(g, D, [st('東陽町駅'), st('亀戸駅')]), D, A, depthAt), s = summarize(S, 'rain'), Z = byRoad(S, 'rain', 0);
  assert.ok(Math.abs(Z.reduce((a, z) => a + z.hard, 0) - s.hard) < 1); assert.equal(new Set(Z.map((z) => z.name)).size, Z.length);
  assert.ok(s.first && kindAt(s.first, 'rain') === 'hard'); assert.ok(s.wetFirst.m <= s.first.m); assert.ok(S.list.every((x) => x.m >= s.first.m || kindAt(x, 'rain') !== 'hard'));
});
test('位置', () => { const p = carPath(g, D, [st('東陽町駅'), st('亀戸駅')]); assert.deepEqual(pointAt(p, 0), p.steps[0].from); assert.equal(stepAt(p, p.len), p.steps.at(-1)); });
test('深さの分け方: 50cm未満の幅は「30cm以上」に数えない・橋の上は分ける', () => {
  const x = (v, o = {}) => ({ v, bridge: false, under: false, ...o });
  assert.equal(kindAt(x({ fld: 1 }), 'fld'), 'wet'); assert.equal(kindAt(x({ fld: 2 }), 'fld'), 'hard'); assert.equal(kindAt(x({ fld: 0 }), 'fld'), 'none');
  assert.equal(kindAt(x({ rain: 2 }), 'rain'), 'hard'); assert.equal(kindAt(x({ rain: 1 }), 'rain'), 'wet'); assert.equal(kindAt(x({ rain: 0 }), 'rain'), 'none');
  assert.equal(kindAt(x({ rain: 0 }, { under: true }), 'rain'), 'under'); assert.equal(kindAt(x({ rain: -1 }), 'rain'), 'out'); assert.equal(kindAt(x({ rain: 4 }, { bridge: true }), 'rain'), 'bridge');
  assert.equal(rangeOf(3, 'htd').label, '3〜5m');
});
test('升目の値の読み方（大雨・川の氾濫・高潮・範囲の外）', () => {
  const at = depthGrid({ north: 1, west: 0, dLat: 1, dLng: 1, w: 2, h: 1 }, (i) => [3, 0][i], (i) => [1 + 2 + 8 * 4, 0][i]);
  assert.deepEqual([at('rain', 0.5, 0.5), at('fld', 0.5, 0.5), at('htd', 0.5, 0.5), at('rain', 0.5, 1.5), at('fld', 0.5, 1.5), at('fld', 5, 5)], [2, 2, 4, -1, -1, -1]);
});
test('名前で探す', () => {
  const L = [{ name: '東陽町駅', kind: 0 }, { name: '東陽四丁目', kind: 1 }, { name: '永代通り', kind: 2 }];
  assert.equal(searchPlaces(L, '東陽町')[0].name, '東陽町駅'); assert.equal(searchPlaces(L, ' 東陽 ').length, 2); assert.equal(searchPlaces(L, '').length, 0);
});
test('長さの言い方', () => { assert.equal(distText(4), '約10m'); assert.equal(distText(320), '約300m'); assert.equal(distText(2345), '約2.3km'); });
