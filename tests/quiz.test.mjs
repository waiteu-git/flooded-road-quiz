import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { judge, judgeRoad, classify, pickQuiz, pickSpots, QUIZ_N, carSvg, RANK_LABELS } from '../site/quiz.mjs';
import { rle, buildRoads } from '../lib/roads.mjs';

test('判定: 深い・浅い・アンダーパスは通らない、想定なしは通れる', () => {
  const r = (fld, under = 0, rain = -1) => [1, 1, under, fld, 0, [], rain];
  assert.equal(judgeRoad(r(3), 'fld').pass, false);
  assert.equal(judgeRoad(r(2), 'fld').pass, false);
  assert.equal(judgeRoad(r(1), 'fld').pass, false);
  assert.equal(judgeRoad(r(0, 1), 'fld').pass, false);
  assert.equal(judgeRoad(r(0), 'fld').pass, true);
  // 大雨（cm の区分）: 10cm 未満は通れる・10〜30cm は通らない・30〜50cm と 50cm 以上は通れない・範囲外は判定しない
  assert.equal(judgeRoad(r(0, 0, 0), 'rain').pass, true);
  assert.equal(judgeRoad(r(0, 0, 1), 'rain').head, '通らない');
  assert.equal(judgeRoad(r(0, 0, 2), 'rain').pass, false);
  assert.equal(judgeRoad(r(0, 0, 3), 'rain').pass, false);
  assert.equal(judgeRoad(r(0, 0, -1), 'rain'), null);
  assert.equal(classify(r(0, 0, -1), 'rain'), null);
  assert.equal(judge(0.3, 0.5, false, '30〜50cm').src, 'tebiki');
});

test('出題: 10問・重複なし・区分がばらける', () => {
  const roads = [];
  for (let i = 0; i < 200; i++) roads.push([1, 2, i % 17 === 0 ? 1 : 0, i % 4, (i + 1) % 5, [0, 0, 1, 1, 2, 2]]);
  let s = 1; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const q = pickQuiz(roads, 'fld', rnd);
  assert.equal(q.length, 10);
  assert.equal(new Set(q).size, 10);
  const ranks = q.map((i) => roads[i][3]);
  assert.ok(ranks.some((r) => r >= 2) && ranks.some((r) => r === 1) && ranks.some((r) => r === 0));
  assert.ok(q.some((i) => roads[i][2] === 1 && roads[i][3] === 0), 'アンダーパスが1問入る');
});

test('出題: 名前のない道は選ばない', () => {
  const roads = Array.from({ length: 30 }, (_, i) => [i % 2, 1, 0, i % 3, 0, [0, 0, 1, 1, 2, 2]]);
  for (const i of pickQuiz(roads, 'fld')) assert.ok(roads[i][0] > 0);
});

test('車の絵: 全区分で SVG を返し、区分の名前が入る', () => {
  assert.match(carSvg(0, 0, '想定なし'), /^<svg/); assert.ok(carSvg(0.5, 3, '0.5〜3m').includes('0.5〜3m'));
});

test('連長: 値と回数を交互に', () => { assert.deepEqual(rle('0001120'), [0, 3, 1, 2, 2, 1, 0, 1]); });

test('区間: 区分が変わる所で切る', () => {
  const osm = { elements: [
    { type: 'node', id: 1, lat: 35.6, lon: 139.8 }, { type: 'node', id: 2, lat: 35.6, lon: 139.801 }, { type: 'node', id: 3, lat: 35.6, lon: 139.802 },
    { type: 'way', id: 9, nodes: [1, 2, 3], tags: { highway: 'residential', name: 'テスト通り' } }] };
  const fld = (la, ln) => (ln > 139.8012 ? 2 : 0), htd = () => 1;
  const r = buildRoads(osm, fld, htd);
  assert.equal(r.roads.length, 2);
  assert.deepEqual(r.roads.map((x) => x[3]), [0, 2]);
  assert.equal(r.names[r.roads[0][0]], 'テスト通り');
});

test('公開データ: 帰属と区間がそろっている', () => {
  const d = JSON.parse(readFileSync(new URL('../site/data/roads.json', import.meta.url)));
  assert.ok(d.attribution.some((a) => a.includes('OpenStreetMap')) && d.attribution.some((a) => a.includes('PLATEAU')));
  assert.ok(d.roads.length > 4000);
  assert.equal(d.grid.fld.length, d.grid.ny);
  const q = pickQuiz(d.roads, 'htd');
  assert.equal(q.length, 10);
});

import { chainRings, insideAny } from '../lib/border.mjs';
test('境界: 2本の線をつないで閉じた輪にし、内外を判定する', () => {
  const r = chainRings([[[0, 0], [1, 0], [1, 1]], [[0, 0], [0, 1], [1, 1]]]);
  assert.equal(r.length, 1); assert.ok(r[0].closed);
  assert.ok(insideAny([r[0].ring], 0.5, 0.5)); assert.ok(!insideAny([r[0].ring], 1.5, 0.5));
});
test('区間: 区の外の辺は出さない', () => {
  const osm = { elements: [
    { type: 'node', id: 1, lat: 35.6, lon: 139.8 }, { type: 'node', id: 2, lat: 35.6, lon: 139.801 }, { type: 'node', id: 3, lat: 35.6, lon: 139.802 },
    { type: 'way', id: 9, nodes: [1, 2, 3], tags: { highway: 'residential' } }] };
  const r = buildRoads(osm, () => 1, () => 0, (la, ln) => ln < 139.801);
  assert.equal(r.roads.length, 1);
  assert.equal(r.roads[0][5].length, 4);
});

import { buildGraph, safestPath, nearestNode } from '../site/route.mjs';
test('避難の道: 深い道を避けて遠回りする', () => {
  // 正方形の2経路: 上の道（深い・短い）と下の回り道（浅い・長い）
  const D = { origin: [35, 139], scale: 1e5, roads: [
    [1, 2, 0, 3, 0, [0, 0, 0, 100]],          // A→B 直行（区分3）
    [1, 2, 0, 0, 0, [0, 0, -60, 0, 0, 100, 60, 0]], // A→下→下右→B（想定なし）
  ] };
  const g = buildGraph(D);
  const s = nearestNode(g, 35, 139), t = nearestNode(g, 35, 139.001);
  const p = safestPath(g, D, s, [t], 3);
  const p2 = safestPath(g, D, s, [t], null, (r) => (r[3] >= 2 ? 40 : 1), (r) => r[3] >= 2);
  assert.equal(p2.deepLen, 0);
  assert.equal(p.maxRank, 0);
  assert.equal(p.path.length, 4);
});

import { chooseSpots } from '../lib/spots.mjs';
test('10か所: 実データで洪水・高潮とも10か所・互いに離れる', () => {
  const d = JSON.parse(readFileSync(new URL('../site/data/roads.json', import.meta.url)));
  for (const sc of ['fld', 'htd', 'rain']) { const s = chooseSpots(d, { sc }); assert.equal(s.length, 10); assert.equal(new Set(s).size, 10); }
});
test('spots.json: 各地点に道と避難所がある', () => {
  const s = JSON.parse(readFileSync(new URL('../site/data/spots.json', import.meta.url)));
  for (const sc of ['fld', 'htd', 'rain']) assert.ok(s.spots.filter((p) => p.sc === sc).length >= 8, sc);
  for (const p of s.spots) { assert.ok(p.roadLocal.length >= 2); assert.equal(p.shelters.length, 3); }
  assert.ok(s.shelters.length > 100);
  assert.equal(s.shelterSource, 'gsi');
  assert.ok(s.attribution.some((a) => a.includes('国土地理院')));
});

test('街の写真: 向きの変換（東=90°・北=0°）とキーがリポに無い', async () => {
  const src = readFileSync(new URL('../site/street.js', import.meta.url), 'utf8');
  assert.ok(src.includes("const KEY = '__EMBED_KEY__';"), 'site にはキーの差し込み口だけ');
  assert.ok(!/AIza[0-9A-Za-z_-]{20,}/.test(src));
  const toHeading = (rad) => (((90 - (rad * 180) / Math.PI) % 360) + 360) % 360;
  assert.equal(toHeading(0), 90); assert.equal(toHeading(Math.PI / 2), 0); assert.equal(Math.round(toHeading(Math.PI)), 270);
  const dirName = (deg) => ['北', '北東', '東', '南東', '南', '南西', '西', '北西'][Math.round(deg / 45) % 8];
  assert.deepEqual([0, 44, 90, 350].map(dirName), ['北', '北東', '東', '北']);
});
test('街の写真の画面に PLATEAU の絵・自前の地図を置かない', () => {
  const html = readFileSync(new URL('../site/street.html', import.meta.url), 'utf8');
  const js = readFileSync(new URL('../site/street.js', import.meta.url), 'utf8');
  // 手がかりの計算に道や地盤のデータは読むが、画面に絵・自前の地図は描かない（canvas を置かない・3D や車の絵の部品を使わない）
  assert.ok(!/<canvas|view3d|carSvg|getContext|Path2D/.test(html + js));
  // 出題の道の名前を出す（消えたことがある）
  assert.ok(js.includes("$('#name').textContent = p.name"));
  // 並べる地図は Google の埋め込みだけ
  assert.ok(js.includes("'https://www.google.com/maps/embed/v1/place'"));
  assert.equal((js.match(/maps\/embed\/v1\/\w+/g) ?? []).filter((u) => !/streetview|place/.test(u)).length, 0);
});

import { parseRainCsv, rainIndex, rainBin } from '../lib/rain.mjs';
test('大雨: 2つの流域の CSV を重ねると深い方を残し、区分は 10cm/30cm/50cm/1m/2m', () => {
  let g = parseRainCsv('﻿図郭No,浸水深,地盤高,緯度,経度\n1,0.2,-0.4,35.721375,139.8171875\n');
  g = parseRainCsv('図郭No,浸水深,地盤高,緯度,経度\n1,0.6,1,35.721375,139.8171875\n2,0.05,1,35.6,139.8\n', g);
  const at = rainIndex(g);
  assert.equal(at(35.721375, 139.8171875), 0.6);
  assert.equal(at(35.0, 139.0), undefined);
  assert.deepEqual([0, 0.1, 0.29, 0.3, 0.5, 1, 2.5].map(rainBin), [0, 1, 1, 2, 3, 4, 5]);
});

import { rightChoices, isRightGo, isRightDepth, textOn, CHOICES, questionText } from '../site/quiz.mjs';
test('2段の問い: ①通る／通らないは手引きの基準・②深さは想定の幅と重なる選択肢', () => {
  assert.deepEqual(rightChoices(0, 0), [0]);
  assert.deepEqual(rightChoices(0, 0.5), [0, 1, 2]);
  assert.deepEqual(rightChoices(0.5, 3), [3]);
  assert.deepEqual(rightChoices(0.1, 0.3), [1]);
  const r = (rain, under = 0) => [1, 1, under, 0, 0, [], rain];
  assert.equal(isRightGo(r(0), 'rain', 0), true);   // 10cm 未満＝通る
  assert.equal(isRightGo(r(1), 'rain', 0), false);  // 10〜30cm で通る＝×
  assert.equal(isRightGo(r(0, 1), 'rain', 1), true); // 浸水しないアンダーパス＝通らない
  assert.equal(isRightGo(r(-1), 'rain', 1), false); // 範囲外は判定しない
  assert.equal(isRightGo(r(0), 'rain', 1), true);   // 浸水しない道で通らない＝慎重な判断で正解に数える
  assert.equal(isRightDepth(r(3), 'rain', 3), true);
  assert.equal(isRightDepth(r(3), 'rain', 0), false);
  assert.equal(CHOICES.length, 4);
  assert.equal(questionText('rain'), '大雨の時、あなたならこの道を通りますか？');
});
test('深さの札: 濃い色には白い文字', () => { assert.equal(textOn('#1d3f9e'), '#ffffff'); assert.equal(textOn('#f7f5a9'), '#1d2330'); });
test('10か所: 同じ名前の道は1回の中で2回出ない', () => {
  const s = JSON.parse(readFileSync(new URL('../site/data/spots.json', import.meta.url)));
  for (const sc of ['fld', 'htd', 'rain']) { const names = s.spots.filter((p) => p.sc === sc).map((p) => p.name); assert.equal(new Set(names).size, names.length, sc); }
});

import { sampler, hintsFor, waterDistFn } from '../site/hints.mjs';
test('手がかり: 周りより低い・区の中の順位・川までの距離・アンダーパス', () => {
  // 3×3 升の小さな地盤: 真ん中だけ 1m 低い
  const R = { north: 35.001, west: 139.0, dLat: 1 / 12000, dLng: 1 / 8000, w: 41, h: 41 };
  const G = { min: -7, step: 0.06, pct: Array.from({ length: 101 }, (_, k) => -1 + k * 0.02) };
  const enc = (m) => Math.round((m + 7) / 0.06) + 1;
  const px = (i, j) => (i === 20 && j === 20 ? enc(-0.5) : enc(0.5));
  const g = sampler(R, G, px);
  const lat = R.north - 20.5 * R.dLat, lng = R.west + 20.5 * R.dLng;
  const h = hintsFor([[lat, lng]], { ground: g, waterDist: () => 25, under: false });
  assert.deepEqual(h.map((x) => x.k), ['lower', 'pct', 'water']);
  // アンダーパスは地表の高さを道の高さと取り違えないよう、地面の手がかりを出さない
  assert.deepEqual(hintsFor([[lat, lng]], { ground: g, waterDist: () => 25, under: true }).map((x) => x.k), ['under', 'water']);
  assert.match(h[0].text, /周りより約1\.0m低い/);
  assert.match(h[1].text, /低い方から/);
  assert.equal(h[2].text, '川・運河のすぐそば');
  const wd = waterDistFn([[[35, 139], [35, 139.001], [35.001, 139.001], [35, 139]]]);
  assert.ok(wd(35, 139.0005) < 1);
});

import { passesNear, parseGpsCsv, roadBearing } from '../lib/frames.mjs';
test('切り出し: 地点に近づく区間ごとに一番近い時刻と手前の秒を返し、道と違う向きの通過は除く', () => {
  const spot = { lat: 35.68, lng: 139.8, heading: Math.PI / 2 }; // 道は南北（北向き＝0°）
  assert.equal(roadBearing(spot.heading), 0);
  const north = Array.from({ length: 21 }, (_, k) => ({ video_s: 100 + k, lat: 35.679 + k * 0.0001, lng: 139.8, speed: 10, heading: 0 }));
  const east = Array.from({ length: 21 }, (_, k) => ({ video_s: 300 + k, lat: 35.68, lng: 139.799 + k * 0.0001, speed: 10, heading: 90 }));
  const south = Array.from({ length: 21 }, (_, k) => ({ video_s: 500 + k, lat: 35.681 - k * 0.0001, lng: 139.8, speed: 10, heading: 180 }));
  const p = passesNear([...north, ...east, ...south], spot);
  assert.equal(p.length, 2); // 東向きの通過（交差する道）は除く
  assert.equal(p[0].video_s, 110);
  assert.deepEqual(p[0].times, [107, 108, 109, 110]);
  assert.equal(p[1].video_s, 510);
  const g = parseGpsCsv('t_ms,video_s,lat,lng,speed_ms,heading_deg,acc_m\n1,0.5,35.1,139.1,3.2,45.0,5\n2,1.5,35.2,139.2,,,5\n');
  assert.equal(g.length, 2); assert.equal(g[0].heading, 45); assert.ok(Number.isNaN(g[1].heading));
});

test('出題（5問）: 写真の地点が1問目・写真は全部入る・区分がばらける', () => {
  const cands = [10, 11, 12, 13, 14, 15, 16, 17, 18, 19];
  const photo = new Set([13, 17, 19]);
  const kl = (i) => (i < 16 ? 'deep' : i < 18 ? 'shallow' : 'none');
  for (let seed = 1; seed < 40; seed++) {
    let s = seed; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const q = pickSpots(cands, (i) => photo.has(i), kl, rnd);
    assert.equal(q.length, QUIZ_N);
    assert.equal(new Set(q).size, QUIZ_N);
    assert.ok(photo.has(q[0]), '1問目は写真の地点');
    for (const p of photo) assert.ok(q.includes(p), '写真の地点は全部入る');
    assert.ok(new Set(q.map(kl)).size >= 2, '区分が2つ以上');
  }
});

test('出題: 全部「深い」の写真でも、最後の1問は別の区分に替える', () => {
  const cands = [1, 2, 3, 4, 5, 6, 7];
  const q = pickSpots(cands, (i) => i <= 5, (i) => (i <= 6 ? 'deep' : 'none'));
  assert.ok(q.includes(7));
  assert.equal(q.length, 5);
});

import { CHOICES_DEEP, choicesFor, depthWords } from '../site/quiz.mjs';
test('川の氾濫・高潮の深さの4択はデータの区切りに合わせる', () => {
  assert.equal(choicesFor('rain'), CHOICES);
  assert.equal(choicesFor('fld'), CHOICES_DEEP);
  assert.equal(choicesFor('htd'), CHOICES_DEEP);
  assert.deepEqual(rightChoices(0, 0, 'fld'), [0]);     // 想定なし＝50cm未満
  assert.deepEqual(rightChoices(0, 0.5, 'fld'), [0]);   // 0.5m未満
  assert.deepEqual(rightChoices(0.5, 3, 'fld'), [1]);   // 0.5〜3m＝1階まで
  assert.deepEqual(rightChoices(3, 5, 'htd'), [2]);
  assert.deepEqual(rightChoices(5, 10, 'htd'), [3]);
  assert.deepEqual(rightChoices(20, 20, 'htd'), [3]);
  const r = (v) => { const a = [1, 1, 0, -1, -1, [], -1]; a[3] = v; return a; }; // 川の氾濫は区分が r[3]
  assert.equal(isRightDepth(r(2), 'fld', 1), true);   // 0.5〜3m で「50cm〜3m」
  assert.equal(isRightDepth(r(2), 'fld', 3), false);
  assert.equal(depthWords(0.5, 3, 'fld'), '1階まで');
  assert.equal(depthWords(0, 0.5, 'fld'), '');
  assert.equal(depthWords(0.5, 1, 'rain'), '車が浮くほど');
});
