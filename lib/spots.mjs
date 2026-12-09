import { classify } from '../site/quiz.mjs';
// クイズ10か所の選び方（純関数）: 名前のある主な道の区間から、深さの区分がばらけ、互いに離れた地点を選ぶ
// roads は roads.json の形（座標は差分の並び）。返すのは区間の番号の配列
export function decode(r, origin, scale) {
  const pts = [];
  let a = 0, b = 0;
  for (let i = 0; i < r[5].length; i += 2) { a += r[5][i]; b += r[5][i + 1]; pts.push([origin[0] + a / scale, origin[1] + b / scale]); }
  return pts;
}
const distM = ([la1, ln1], [la2, ln2]) => Math.hypot((la1 - la2) * 110540, (ln1 - ln2) * 111320 * Math.cos((la1 * Math.PI) / 180));
const lenM = (pts) => pts.slice(1).reduce((s, p, i) => s + distM(pts[i], p), 0);
export const mid = (pts) => pts[Math.floor(pts.length / 2)];

// plan: 区分の並び（'none' | 'under' | 'shallow' | 'deep'）。k=3 が洪水・4 が高潮。決まった順で選ぶ（同じデータなら毎回同じ地点）
// prefer: 実際の道の写真がある所 { 区間の番号: [lat, lng] }。その区間は先に選び、地点をその位置に置く（実写を答えに使えるように）
export function chooseSpots(D, opt = {}) { return chooseSpotsAt(D, opt).map((c) => c.i); }
export function chooseSpotsAt(D, { sc = 'fld', minApart = 900, ok = () => true, prefer = {}, plan = ['deep', 'deep', 'deep', 'shallow', 'shallow', 'shallow', 'under', 'none', 'none', 'deep'] } = {}) {
  const cand = D.roads.map((r, i) => ({ r, i, pts: decode(r, D.origin, D.scale) }))
    .filter(({ r, pts }) => r[0] > 0 && (r[1] <= 3 || r[2]) && lenM(pts) >= (r[2] ? 40 : 80))
    .map((c) => ({ ...c, m: prefer[c.i] ?? mid(c.pts), len: lenM(c.pts), driven: c.i in prefer }))
    .sort((a, b) => b.driven - a.driven || b.len - a.len || a.i - b.i);
  // アンダーパスは深さを問わず1か所入れる（深いアンダーパスも良い出題）
  const test = { none: (r) => classify(r, sc) === 'none', under: (r) => r[2] === 1 && classify(r, sc) !== null, shallow: (r) => classify(r, sc) === 'shallow' && !r[2], deep: (r) => classify(r, sc) === 'deep' && !r[2] };
  const out = [];
  for (const key of plan) {
    const c = cand.find((c) => test[key](c.r) && (key === 'under' || ok(c.m)) && out.every((o) => distM(o.m, c.m) >= minApart && o.r[0] !== c.r[0]));
    if (c) out.push(c);
  }
  // 足りない分は区分を問わず、離れた地点で埋める
  for (const c of cand) {
    if (out.length >= plan.length) break;
    if (ok(c.m) && classify(c.r, sc) !== null && !out.includes(c) && out.every((o) => distM(o.m, c.m) >= minApart * 0.7 && o.r[0] !== c.r[0])) out.push(c);
  }
  return out.map(({ i, m, driven }) => ({ i, m, driven }));
}
