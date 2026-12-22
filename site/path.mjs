// 「ふだんの道」の計算（純関数）: 出発から到着までの車の道をつなぎ、道のりに沿った想定の深さをまとめる。
// 避ける道は出さない（どの道が安全かを言う道具ではない）＝重さに浸水の深さは入れない。
import { SCENARIOS } from './quiz.mjs';

// 道の種別ごとの重さ（広い道ほど選びやすい）。0 国道・主要 1 都道など 2 区の主な道 3 区道 4 住宅地 5 つなぎ
export const CLASS_COST = [1, 1.05, 1.15, 1.4, 1.9, 1.1];

// 島どうしをつなぐ橋とトンネル（road-aux.json の links）を道に足す。浸水の区分は 0・大雨は範囲外(-1)で、深さは升目から引く
export function addLinks(D, A) {
  const names = [...D.names], id = (n) => { const i = names.indexOf(n); return i >= 0 ? i : names.push(n) - 1; }, L = A.links ?? [];
  const roads = D.roads.concat(L.map(([n, cls, g]) => [id(n), cls, 0, 0, 0, g, -1]));
  return [{ ...D, names, roads }, { ...A, oneway: A.oneway + L.map((l) => l[3]).join(''), bridge: A.bridge + L.map((l) => l[4]).join('') }];
}
export function buildCarGraph(D, aux) {
  const id = new Map(), xy = [], adj = [];
  const key = (a, b) => { const k = a * 1e6 + b; let v = id.get(k); if (v === undefined) { v = xy.length; id.set(k, v); xy.push([D.origin[0] + a / D.scale, D.origin[1] + b / D.scale]); adj.push([]); } return v; };
  const K = Math.cos((D.origin[0] * Math.PI) / 180);
  D.roads.forEach((r, ri) => {
    const one = Number(aux?.oneway?.[ri] ?? 0);
    let a = 0, b = 0, prev = -1;
    for (let i = 0; i < r[5].length; i += 2) {
      a += r[5][i]; b += r[5][i + 1];
      const v = key(a, b);
      if (prev >= 0 && prev !== v) {
        const p = xy[prev], q = xy[v], len = Math.hypot((p[0] - q[0]) * 110540, (p[1] - q[1]) * 111320 * K);
        // 長い線は 30m ごとに区切る（通りの途中からも出発・到着できるように）
        const n = Math.ceil(len / 30); let u = prev;
        for (let j = 1; j <= n; j++) {
          let w = v; if (j < n) { w = xy.length; xy.push([p[0] + ((q[0] - p[0]) * j) / n, p[1] + ((q[1] - p[1]) * j) / n]); adj.push([]); }
          adj[u].push([w, len / n, ri, one !== 2]); adj[w].push([u, len / n, ri, one !== 1]); u = w;
        }
      }
      prev = v;
    }
  });
  // 離れ小島の道を選ばないよう、一番大きなつながりだけを印にする
  const comp = new Int32Array(xy.length).fill(-1), size = [];
  for (let s = 0; s < xy.length; s++) {
    if (comp[s] >= 0) continue;
    const c = size.length, st = [s]; comp[s] = c; let n = 0;
    while (st.length) { const u = st.pop(); n++; for (const [v] of adj[u]) if (comp[v] < 0) { comp[v] = c; st.push(v); } }
    size.push(n);
  }
  const main = size.indexOf(Math.max(...size));
  return { xy, adj, K, ok: Uint8Array.from(comp, (c) => (c === main ? 1 : 0)) };
}

export function nearest(g, lat, lng) {
  let best = -1, bd = Infinity;
  for (let i = 0; i < g.xy.length; i++) { if (!g.ok[i]) continue; const [la, ln] = g.xy[i], d = (la - lat) ** 2 + ((ln - lng) * g.K) ** 2; if (d < bd) { bd = d; best = i; } }
  return { node: best, dist: Math.sqrt(bd) * 111000 };
}

// 中央分離帯のある通りは、上りと下りが別の線になっている。一番近い線だけに付けると、出発してすぐ反対へ走って戻る経路になる
// ＝近くの頂点も候補にして、離れている分だけ重さを足す
export function around(g, node, extra = 40) {
  const [la, ln] = g.xy[node], out = [];
  for (let i = 0; i < g.xy.length; i++) { if (!g.ok[i]) continue; const d = Math.hypot((g.xy[i][0] - la) * 110540, (g.xy[i][1] - ln) * 111320 * g.K); if (d <= extra) out.push([i, d * 2]); }
  return out;
}
// from・to＝[[頂点, 足す重さ], …]
function leg(g, D, from, to, strict) {
  const n = g.xy.length, dist = new Float64Array(n).fill(Infinity), prev = new Int32Array(n).fill(-1), via = new Int32Array(n).fill(-1), done = new Uint8Array(n);
  const h = [], goal = new Map(to); let best = Infinity, end = -1;
  const push = (x) => { h.push(x); let i = h.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (h[p][0] <= h[i][0]) break; [h[p], h[i]] = [h[i], h[p]]; i = p; } };
  const pop = () => { const top = h[0], last = h.pop(); if (h.length) { h[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < h.length && h[l][0] < h[m][0]) m = l; if (r < h.length && h[r][0] < h[m][0]) m = r; if (m === i) break; [h[m], h[i]] = [h[i], h[m]]; i = m; } } return top; };
  for (const [v, c] of from) { dist[v] = c; push([c, v]); }
  while (h.length) {
    const [d, u] = pop();
    if (d >= best) break;
    if (done[u]) continue;
    done[u] = 1;
    if (goal.has(u) && d + goal.get(u) < best) { best = d + goal.get(u); end = u; }
    for (const [v, len, ri, can] of g.adj[u]) {
      if (strict && !can) continue;
      const nd = d + len * CLASS_COST[D.roads[ri][1]];
      if (nd < dist[v]) { dist[v] = nd; prev[v] = u; via[v] = ri; push([nd, v]); }
    }
  }
  if (end < 0) return null;
  const out = [];
  for (let x = end; prev[x] >= 0; x = prev[x]) out.push([prev[x], x, via[x]]);
  return out.reverse();
}

// nodes＝出発・通る所…・到着の頂点。一方通行を守ってつながらない時だけ、守らずにつなぐ（relaxed）
export function carPath(g, D, nodes) {
  const edges = []; let relaxed = false, from = around(g, nodes[0]);
  for (let i = 0; i + 1 < nodes.length; i++) {
    if (nodes[i] === nodes[i + 1]) continue;
    const to = around(g, nodes[i + 1]);
    let e = leg(g, D, from, to, true);
    if (!e) { e = leg(g, D, from, to, false); relaxed = true; }
    if (!e) return null;
    if (e.length) from = [[e.at(-1)[1], 0]];
    edges.push(...e);
  }
  if (!edges.length) return null;
  let at = 0;
  const steps = edges.map(([u, v, ri]) => {
    const p = g.xy[u], q = g.xy[v], len = Math.hypot((p[0] - q[0]) * 110540, (p[1] - q[1]) * 111320 * g.K);
    const s = { from: p, to: q, ri, at, len }; at += len; return s;
  });
  return { steps, len: at, relaxed };
}

// 深さの升目（約10m・大雨は rain10、川の氾濫と高潮は flood10）。値は区分の番号・-1 は想定の範囲外
// rainPx・floodPx は (列, 行) → 画素の値
export function depthGrid(R, rainPx, floodPx) {
  return (sc, lat, lng) => {
    const i = Math.floor((lng - R.west) / R.dLng), j = Math.floor((R.north - lat) / R.dLat);
    if (i < 0 || j < 0 || i >= R.w || j >= R.h) return -1;
    if (sc === 'rain') return rainPx(i, j) - 1;
    const v = floodPx(i, j) - 1;
    return v < 0 ? -1 : sc === 'fld' ? v & 7 : v >> 3;
  };
}
export function rangeOf(v, sc) {
  const S = SCENARIOS[sc]; if (v < 0) return null;
  if (v === 0 && sc !== 'rain') return { v, lo: 0, hi: 0, label: '想定なし', color: S.colors[0] };
  return { v, lo: S.ranges[v][0], hi: S.ranges[v][1], label: S.labels[v], color: S.colors[v] };
}
// 道のりを step m おきに見る。橋の上は、下の地面や川の深さが出てしまうので分けて扱う
export function samplePath(path, D, aux, depthAt, groundAt, step = 10) {
  const n = Math.max(2, Math.round(path.len / step)), out = [];
  for (let i = 0; i < n; i++) {
    const m = (path.len * (i + 0.5)) / n, s = stepAt(path, m), p = pointAt(path, m), bridge = aux?.bridge?.[s.ri] === '1';
    out.push({ m, p, ri: s.ri, name: D.names[D.roads[s.ri][0]] || '', bridge, under: !!D.roads[s.ri][2], g: bridge ? null : groundAt?.(p[0], p[1]) ?? null,
      v: { rain: depthAt('rain', ...p), fld: depthAt('fld', ...p), htd: depthAt('htd', ...p) } });
  }
  return { list: out, step: path.len / n, len: path.len };
}
// 深さの分け方: hard＝30cm 以上（走るのが難しい）・wet＝10cm を超えて浸かるかもしれない・under＝浸水しないアンダーパス・none・bridge＝橋の上・out＝想定の範囲外
export function kindAt(x, sc) {
  if (x.bridge) return 'bridge';
  const d = rangeOf(x.v[sc], sc);
  if (!d) return 'out';
  if (d.lo >= 0.3) return 'hard';
  if (d.hi > 0.1) return 'wet';
  return x.under ? 'under' : 'none';
}
export function summarize(S, sc) {
  const m = { hard: 0, wet: 0, under: 0, none: 0, bridge: 0, out: 0 };
  let first = null, wetFirst = null, max = null; // first＝最初に 30cm 以上になる所・wetFirst＝最初に浸水する所
  for (const x of S.list) {
    const k = kindAt(x, sc); m[k] += S.step;
    if (k === 'hard' && !first) first = x;
    if ((k === 'hard' || k === 'wet') && !wetFirst) wetFirst = x;
    if ((k === 'hard' || k === 'wet') && (!max || x.v[sc] > max.v[sc])) max = x;
  }
  return { ...m, len: S.len, first, wetFirst, max };
}
// 浸かる所を、通りの名前ごとにまとめる（経路に出てくる順）。短い物（min m 未満）は出さない
export function byRoad(S, sc, min = 20) {
  const m = new Map();
  for (const x of S.list) {
    const k = kindAt(x, sc); if (k !== 'hard' && k !== 'wet') continue;
    const z = m.get(x.name) ?? m.set(x.name, { name: x.name, hard: 0, wet: 0, from: x.m, to: x.m, max: x }).get(x.name);
    z[k] += S.step; z.to = x.m; if (x.v[sc] > z.max.v[sc]) z.max = x;
  }
  return [...m.values()].filter((z) => z.hard + z.wet >= min);
}
export function stepAt(path, m) {
  let lo = 0, hi = path.steps.length - 1;
  while (lo < hi) { const c = (lo + hi + 1) >> 1; if (path.steps[c].at <= m) lo = c; else hi = c - 1; }
  return path.steps[lo];
}
export function pointAt(path, m) {
  const s = stepAt(path, m), t = s.len ? Math.max(0, Math.min(1, (m - s.at) / s.len)) : 0;
  return [s.from[0] + (s.to[0] - s.from[0]) * t, s.from[1] + (s.to[1] - s.from[1]) * t];
}
export const distText = (m) => (m < 95 ? `約${Math.max(10, Math.round(m / 10) * 10)}m` : m < 950 ? `約${Math.round(m / 50) * 50}m` : `約${(m / 1000).toFixed(1)}km`);

// 名前で探す（駅・町名・道の名前）。空白と「駅」の有無、全角半角の違いは気にしない
const norm = (s) => s.normalize('NFKC').replace(/[\s　]/g, '').toLowerCase();
export function searchPlaces(list, q, n = 8) {
  const k = norm(q); if (!k) return [];
  const rank = (x) => { const t = norm(x.name); return t === k || t === `${k}駅` ? 0 : t.startsWith(k) ? 1 : t.includes(k) ? 2 : 9; };
  return list.map((x) => [rank(x), x]).filter(([r]) => r < 9).sort((a, b) => a[0] - b[0] || a[1].kind - b[1].kind || a[1].name.length - b[1].name.length).slice(0, n).map(([, x]) => x);
}
