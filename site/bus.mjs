// バス停と路線の計算（純関数）
import { rangeOf } from './path.mjs';
export function openLine(l, U) {
  const L = [], K = Math.cos((U.origin[0] * Math.PI) / 180); let a = 0, b = 0, m = 0;
  for (let i = 0; i < l.line.length; i += 2) { a += l.line[i]; b += l.line[i + 1]; const p = [U.origin[0] + a / U.scale, U.origin[1] + b / U.scale], q = L.at(-1); if (q) m += Math.hypot((p[0] - q[0]) * 110540, (p[1] - q[1]) * 111320 * K); L.push([...p, m]); }
  return L;
}
// 区の中の停留所が、線の上のどこにあるか。停留所の順番を守ったうえで、離れの合計が一番小さくなる付け方を選ぶ（同じ道を行って戻る路線や、一回りする路線があるため）
export function stopMarks(l, L, U) {
  const end = L.at(-1)[2], at = []; let i = 1;
  for (let m = 0; m <= end; m += 10) { while (i < L.length - 1 && L[i][2] < m) i++; const [a, b, s] = L[i - 1], [c, d, e] = L[i], f = e > s ? (m - s) / (e - s) : 0; at.push([a + (c - a) * f, b + (d - b) * f]); }
  const refs = l.seq.filter(Array.isArray), n = at.length, K = Math.cos((U.origin[0] * Math.PI) / 180), back = []; let cost = new Float64Array(n);
  refs.forEach((r, k) => {
    const p = U.stops[r[0]][2][r[1]], next = new Float64Array(n), from = new Int32Array(n); let best = Infinity, bi = 0;
    for (let j = 0; j < n; j++) { const pr = k ? cost[j] : 0; if (pr < best) { best = pr; bi = j; } from[j] = bi; next[j] = best + Math.min(500, Math.hypot((at[j][0] - p[1]) * 110540, (at[j][1] - p[2]) * 111320 * K)); }
    back.push(from); cost = next;
  });
  let j = 0; for (let q = 1; q < n; q++) if (cost[q] < cost[j]) j = q;
  const out = []; for (let k = refs.length - 1; k >= 0; k--) { const p = U.stops[refs[k][0]][2][refs[k][1]]; out.unshift({ ref: refs[k], m: j * 10, d: Math.hypot((at[j][0] - p[1]) * 110540, (at[j][1] - p[2]) * 111320 * K) }); j = back[k][j]; }
  return out;
}
const inR = (rs, m) => rs.some(([a, b]) => m >= a && m <= b);
export function sampleLine(line, depthAt, groundAt, step = 20) {
  const L = line.L, end = L.at(-1)[2], n = Math.max(2, Math.round(end / step)), out = []; let i = 1;
  for (let k = 0; k < n; k++) {
    const m = (end * (k + 0.5)) / n; while (i < L.length - 1 && L[i][2] < m) i++;
    if (!inR(line.in, m)) continue;
    const [a, b, s] = L[i - 1], [c, d, e] = L[i], f = e > s ? (m - s) / (e - s) : 0, p = [a + (c - a) * f, b + (d - b) * f];
    out.push({ m, w: end / n, p, bridge: inR(line.bridge, m), g: groundAt?.(...p) ?? null, v: { rain: depthAt('rain', ...p), fld: depthAt('fld', ...p), htd: depthAt('htd', ...p) } });
  }
  return out;
}
export function summarizeLine(marks, dep) { const r = { hard: 0, wet: 0, out: 0 }; for (const q of marks) { const d = dep(q.ref); if (!d) r.out++; else if (d.lo >= 0.3) r.hard++; else if (d.hi > 0.1) r.wet++; } return r; }
// 上下左右のマスのほうが深ければ、その区分の番号を返す
export function deeperNear(depthAt, sc, p, R) {
  const v = depthAt(sc, p[1], p[2]); if (v < 0) return 0;
  const w = Math.max(...[[1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, b]) => depthAt(sc, p[1] + a * R.dLat, p[2] + b * R.dLng)));
  return w > v && rangeOf(w, sc).hi > 0.1 ? w : 0;
}
// 深さの意味。50cm の根拠は国交省の手引き（大人でも歩行が困難）
export function waterMean(d) {
  if (d.hi === 0) return '想定にない所でも、冠水することはあります。';
  if (d.lo >= 3) return '2階まで水が来る深さです。';
  if (d.lo >= 0.5) return '50cm以上の水の中は、大人でも歩くのが難しいとされています。';
  if (d.lo >= 0.3) return '大人のひざの下まで水が来る深さです。';
  if (d.hi > 0.3) return '深さの幅が広く、足元だけか、ひざの近くまで来るかは分かりません。';
  if (d.hi > 0.1) return '足首より上まで水が来るおそれがあります。';
  return '足元がぬれるくらいの深さです。';
}
// 路線の上で一番深い所（橋の上は、橋の下の深さなので除く）
export function deepest(line, sc) {
  let b = null; for (const x of line.S) { const d = x.bridge ? null : rangeOf(x.v[sc], sc); if (d && d.hi > 0.1 && (!b || d.hi > b.d.hi)) b = { x, d }; }
  return b?.x ?? null;
}
const norm = (s) => s.normalize('NFKC').replace(/[\s　]/g, '').toLowerCase().replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 96));
export function findStops(stops, q, n = 8) {
  const k = norm(q); if (!k) return [];
  const rank = ([a, b]) => Math.min(...[a, b].map((t) => { t = norm(t); return t === k ? 0 : t.startsWith(k) ? 1 : t.includes(k) ? 2 : 9; }));
  return stops.map((s, i) => [rank(s), s[0].length, i]).filter((x) => x[0] < 9).sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, n).map((x) => x[2]);
}
