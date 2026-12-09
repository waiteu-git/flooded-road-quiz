// 避難所への道（純関数）: 区間の頂点をつないだ道路網で、浸水の想定が深い道ほど重くした最短の道を探す
// 交差点は OSM の同じ節点＝同じ整数座標なので、整数座標を頂点の鍵にすればつながる
export const PENALTY = [1, 4, 40, 80, 80, 80, 80]; // 区分ごとの重さ（長さに掛ける・既定）

export function buildGraph(D) {
  const id = new Map(), xy = [], adj = [];
  const key = (a, b) => { const k = a * 1e6 + b; let v = id.get(k); if (v === undefined) { v = xy.length; id.set(k, v); xy.push([D.origin[0] + a / D.scale, D.origin[1] + b / D.scale]); adj.push([]); } return v; };
  const K = Math.cos((D.origin[0] * Math.PI) / 180);
  D.roads.forEach((r, ri) => {
    let a = 0, b = 0, prev = -1;
    for (let i = 0; i < r[5].length; i += 2) {
      a += r[5][i]; b += r[5][i + 1];
      const v = key(a, b);
      if (prev >= 0 && prev !== v) {
        const [p, q] = [xy[prev], xy[v]];
        const len = Math.hypot((p[0] - q[0]) * 110540, (p[1] - q[1]) * 111320 * K);
        adj[prev].push([v, len, ri]); adj[v].push([prev, len, ri]);
      }
      prev = v;
    }
  });
  return { xy, adj, K };
}

export function nearestNode(g, lat, lng) {
  let best = -1, bd = Infinity;
  g.xy.forEach(([la, ln], i) => { if (!g.adj[i].length) return; const d = (la - lat) ** 2 + ((ln - lng) * g.K) ** 2; if (d < bd) { bd = d; best = i; } });
  return best;
}

// 出発の頂点から、目的の頂点のどれか一番軽い所までの道。cost(r)=区間の重さ（長さに掛ける）・deep(r)=深い道か
// 数で k を渡すと、その番目の区分で PENALTY を使う（洪水 3・高潮 4）
export function safestPath(g, D, src, targets, k, cost, deep) {
  if (typeof k === 'number') { cost ??= (r) => PENALTY[r[k]] ?? 1; deep ??= (r) => r[k] >= 2; }
  const n = g.xy.length, dist = new Float64Array(n).fill(Infinity), prev = new Int32Array(n).fill(-1), done = new Uint8Array(n);
  const tset = new Set(targets);
  dist[src] = 0;
  const heap = [[0, src]];
  const push = (x) => { heap.push(x); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
  while (heap.length) {
    const [d, u] = pop();
    if (done[u]) continue;
    done[u] = 1;
    if (tset.has(u)) {
      const path = [], ranks = [];
      for (let x = u; x >= 0; x = prev[x]) path.push(x);
      path.reverse();
      let len = 0, deepLen = 0, maxRank = 0;
      for (let i = 0; i + 1 < path.length; i++) {
        const e = g.adj[path[i]].find(([v]) => v === path[i + 1]);
        const rr = D.roads[e[2]], rk = typeof k === 'number' ? rr[k] : 0;
        len += e[1]; if (deep(rr)) deepLen += e[1]; if (rk > maxRank) maxRank = rk; ranks.push(rk);
      }
      return { target: u, path, len, deepLen, maxRank, ranks };
    }
    for (const [v, len, ri] of g.adj[u]) {
      const nd = d + len * cost(D.roads[ri]);
      if (nd < dist[v]) { dist[v] = nd; prev[v] = u; push([nd, v]); }
    }
  }
  return null;
}
