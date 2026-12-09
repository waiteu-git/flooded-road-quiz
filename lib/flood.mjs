// 由来: 作者の別の非公開プロジェクトから parseFloodGml と floodIndex を写した（作者は同じ）。
// 大雨・高潮に備えるルートの材料（純関数）: 道路網の辺ごとに、PLATEAU の浸水想定の深さの区分と、アンダーパス（地下を通る道）の印を付ける。
// 深さの区分（uro:rank）: 1＝0.5m 未満・2＝0.5〜3m・3＝3〜5m・4＝5〜10m・5＝10〜20m・6＝20m 以上（洪水 fld は想定最大規模・高潮 htd は東京都の想定）。
// 出典: 国土交通省 PLATEAU（公共データ利用規約 第1.0版・CC BY 4.0 互換）を加工。アンダーパスは OpenStreetMap（ODbL）の tunnel・layer。

// CityGML（fld/htd）の文字列 → [{ rank, rings: [[[lat, lng], …]] }]（外周だけ・高さは捨てる）
export function parseFloodGml(text) {
  const out = [];
  const parts = text.split(/<wtr:WaterBody\b/).slice(1);
  for (const p of parts) {
    const rk = p.match(/<uro:rank\b[^>]*>(\d+)<\/uro:rank>/);
    if (!rk) continue;
    const rank = Number(rk[1]);
    const rings = [];
    const re = /<gml:exterior>[\s\S]*?<gml:posList[^>]*>([^<]+)<\/gml:posList>/g;
    let m;
    while ((m = re.exec(p))) {
      const v = m[1].trim().split(/\s+/).map(Number);
      const ring = [];
      for (let i = 0; i + 2 < v.length; i += 3) ring.push([v[i], v[i + 1]]);
      if (ring.length >= 3) rings.push(ring);
    }
    if (rings.length) out.push({ rank, rings });
  }
  return out;
}

// 多角形の索引（約 100m の升目）。点の深さの区分の最大を返す関数を作る
export function floodIndex(features, cell = 0.001) {
  const grid = new Map();
  const polys = [];
  for (const f of features) for (const ring of f.rings) {
    let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
    for (const [la, ln] of ring) { if (la < a) a = la; if (ln < b) b = ln; if (la > c) c = la; if (ln > d) d = ln; }
    const id = polys.length;
    polys.push({ rank: f.rank, ring, box: [a, b, c, d] });
    for (let i = Math.floor(a / cell); i <= Math.floor(c / cell); i++) for (let j = Math.floor(b / cell); j <= Math.floor(d / cell); j++) {
      const k = `${i},${j}`;
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(id);
    }
  }
  const inside = (ring, la, ln) => {
    let ins = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [ai, bi] = ring[i], [aj, bj] = ring[j];
      if ((bi > ln) !== (bj > ln) && la < ((aj - ai) * (ln - bi)) / (bj - bi) + ai) ins = !ins;
    }
    return ins;
  };
  return (lat, lng) => {
    let best = 0;
    for (const id of grid.get(`${Math.floor(lat / cell)},${Math.floor(lng / cell)}`) ?? []) {
      const p = polys[id];
      if (p.rank <= best) continue;
      const [a, b, c, d] = p.box;
      if (lat < a || lat > c || lng < b || lng > d) continue;
      if (inside(p.ring, lat, lng)) best = p.rank;
    }
    return best;
  };
}

