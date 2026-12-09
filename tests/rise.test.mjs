import { test } from 'node:test';
import assert from 'node:assert/strict';
import { riseAt, statusAt, STATUS_STEPS } from '../site/quiz.mjs';

test('水位は 0 から始まり、想定の高さで終わる', () => {
  assert.equal(riseAt(1.75, 0).h, 0);
  const end = riseAt(1.75, 60);
  assert.deepEqual(end, { h: 1.75, done: true });
});
test('水位は下がらない（単調）', () => {
  let last = -1;
  for (let t = 0; t < 30; t += 0.05) { const { h } = riseAt(4, t); assert.ok(h >= last - 1e-9); last = h; }
});
test('状態の文が変わる水位ごとに止まり、その間は文が読める（1秒以上同じ文・上げ始める前の 0.6 秒の待ちを含む）', () => {
  for (const goal of [0.4, 1.75, 4]) {
    const seen = new Map();
    for (let t = -0.6; t < 40; t += 0.02) { const s = statusAt(riseAt(goal, t).h); seen.set(s, (seen.get(s) ?? 0) + 0.02); }
    for (const [s, sec] of seen) assert.ok(sec >= 1, `${goal}m: 「${s}」が ${sec.toFixed(2)} 秒しか出ない`);
    assert.equal(seen.size, STATUS_STEPS.filter((x) => x <= goal).length + 1);
  }
});
