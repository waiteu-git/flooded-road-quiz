import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseCsv, activeServices, rangesOn, insideRings, bridgeTest } from '../lib/bus.mjs';
import { openLine, stopMarks, findStops, waterMean, summarizeLine, deeperNear, sampleLine } from '../site/bus.mjs';
import { rangeOf } from '../site/path.mjs';
const U = JSON.parse(readFileSync(new URL('../site/data/bus.json', import.meta.url), 'utf8'));

test('CSV: 引用符・カンマ・BOM', () => { assert.deepEqual(parseCsv('\uFEFFa,b\r\n"x, ""y""",2\r\n'), [{ a: 'x, "y"', b: '2' }]); });
test('運行日: 曜日と例外の日', () => {
  const c = [{ service_id: 'w', tuesday: '1', start_date: '20261224', end_date: '20291223' }, { service_id: 's', tuesday: '0', start_date: '20261224', end_date: '20291223' }];
  assert.deepEqual([...activeServices(c, [], '20270112')], ['w']);
  assert.deepEqual([...activeServices(c, [{ date: '20270112', service_id: 'w', exception_type: '2' }, { date: '20270112', service_id: 's', exception_type: '1' }], '20270112')], ['s']);
});
test('線の範囲と橋', () => {
  const L = [[35.67, 139.80], [35.68, 139.80]];
  const r = rangesOn(L, (la) => la > 35.675); assert.equal(r.length, 1); assert.ok(Math.abs(r[0][0] - 553) < 15 && Math.abs(r[0][1] - 1105) < 15);
  const b = bridgeTest([[35.67, 139.8, 35.68, 139.8, true]]); assert.equal(b(35.675, 139.80005), true); assert.equal(b(35.675, 139.801), false);
  assert.equal(insideRings([[[0, 0], [0, 2], [2, 2], [2, 0]]])(1, 1), true);
});
test('停留所は路線の順番どおりに並び、線から離れすぎない', () => {
  let far = 0, n = 0;
  for (const l of U.lines) { const M = stopMarks(l, openLine(l, U), U); assert.equal(M.length, l.seq.filter(Array.isArray).length); for (let i = 1; i < M.length; i++) assert.ok(M[i].m >= M[i - 1].m, l.n); for (const m of M) { n++; if (m.d > 60) far++; } }
  assert.ok(far / n < 0.01, `${far}/${n}`);
});
test('全部の路線が、区の中の線を持つ', () => { for (const l of U.lines) { const S = sampleLine({ ...l, L: openLine(l, U) }, () => 0, () => 1); assert.ok(S.length > 5, l.n); } });
test('名前とひらがな・カタカナで探せる', () => {
  const name = (q) => findStops(U.stops, q).map((i) => U.stops[i][0]);
  assert.ok(name('東陽町').includes('東陽町駅前')); assert.ok(name('とうようちょう').includes('東陽町駅前')); assert.ok(name('カメイド').some((n) => n.startsWith('亀戸'))); assert.deepEqual(name(''), []); assert.deepEqual(name('ありえない名前'), []);
});
test('深さの言葉: 50cm から歩くのが難しい・安全とは言わない', () => {
  assert.match(waterMean(rangeOf(3, 'rain')), /歩くのが難しい/); assert.doesNotMatch(waterMean(rangeOf(2, 'rain')), /難しい/);
  for (const [v, sc] of [[0, 'rain'], [0, 'fld'], [1, 'fld'], [2, 'fld'], [5, 'rain']]) assert.doesNotMatch(waterMean(rangeOf(v, sc)), /安全|大丈夫|通れる/);
});
test('まとめと隣のマス', () => {
  assert.deepEqual(summarizeLine([{ ref: 3 }, { ref: 1 }, { ref: -1 }, { ref: 0 }], (v) => rangeOf(v, 'rain')), { hard: 1, wet: 1, out: 1 });
  const R = { dLat: 1, dLng: 1 }; assert.equal(deeperNear((sc, a) => (a > 0 ? 3 : 1), 'rain', [0, 0, 0], R), 3); assert.equal(deeperNear(() => 2, 'rain', [0, 0, 0], R), 0);
});
test('どののりばにも、通る路線がある', () => { const on = new Set(U.lines.flatMap((l) => l.seq.filter(Array.isArray).map(String))); U.stops.forEach((s, i) => s[2].forEach((p, k) => assert.ok(on.has(`${i},${k}`), `${s[0]} ${p[0]}`))); });
