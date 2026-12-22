// OSM の道のタグから、区間ごとの一方通行と橋の印を作る（純関数）
export function onewayOf(t = {}) {
  if (t.oneway === '-1' || t.oneway === 'reverse') return 2;
  if (['yes', 'true', '1'].includes(t.oneway) || (t.oneway === undefined && ['roundabout', 'circular'].includes(t.junction))) return 1;
  return 0;
}
export const isBridge = (t = {}) => !!t.bridge && t.bridge !== 'no';
export function auxOf(D, osm) {
  const pos = new Map();
  for (const e of osm.elements ?? []) if (e.type === 'node') pos.set(e.id, [Math.round((e.lat - D.origin[0]) * D.scale), Math.round(((e.lon ?? e.lng) - D.origin[1]) * D.scale)]);
  const edge = new Map(), k = (p, q) => `${p[0]},${p[1]},${q[0]},${q[1]}`;
  for (const w of osm.elements ?? []) {
    if (w.type !== 'way' || !w.tags?.highway || !Array.isArray(w.nodes)) continue;
    const p = w.nodes.map((n) => pos.get(n)).filter(Boolean), o = onewayOf(w.tags), b = isBridge(w.tags) ? 1 : 0;
    for (let i = 0; i + 1 < p.length; i++) { const key = k(p[i], p[i + 1]); if (!edge.has(key)) edge.set(key, [o, b]); }
  }
  let oneway = '', bridge = '', missing = 0;
  for (const r of D.roads) {
    const g = r[5], a = [g[0], g[1]], e = edge.get(k(a, [a[0] + g[2], a[1] + g[3]]));
    if (!e) missing++;
    oneway += e?.[0] ?? 0; bridge += e?.[1] ?? 0;
  }
  return { oneway, bridge, missing };
}

// 区の境界は水の上を含まないので、島どうしをつなぐ橋と海底トンネルが roads.json から落ちている。そのうち、離れた道どうしをつなぐ物だけを拾う
// 返す物: [[名前, 道の種別, 座標の差分の並び, 一方通行(0/1/2), 橋(0/1)], …]。roads.json は変えず、経路のページだけが足して使う
export function linksOf(D, osm, classOf) {
  const key = (p) => `${p[0]},${p[1]}`, up = new Map();
  const find = (x) => { while (up.get(x) !== x) { up.set(x, up.get(up.get(x))); x = up.get(x); } return x; };
  const join = (a, b) => { for (const x of [a, b]) if (!up.has(x)) up.set(x, x); up.set(find(a), find(b)); };
  const have = new Set();
  for (const r of D.roads) { let a = 0, b = 0, prev = null; for (let i = 0; i < r[5].length; i += 2) { a += r[5][i]; b += r[5][i + 1]; const k = `${a},${b}`; if (prev) { have.add(`${prev}|${k}`); join(prev, k); } prev = k; } }
  const main = new Map([...up.keys()].map((k) => [k, find(k)])), pos = new Map();
  for (const e of osm.elements ?? []) if (e.type === 'node') pos.set(e.id, [Math.round((e.lat - D.origin[0]) * D.scale), Math.round(((e.lon ?? e.lng) - D.origin[1]) * D.scale)]);
  // 落ちた橋・トンネルの辺を、続いている物どうしにまとめる
  const runs = []; up.clear();
  for (const w of osm.elements ?? []) {
    const t = w.tags; if (w.type !== 'way' || !t?.highway || !Array.isArray(w.nodes) || !(isBridge(t) || (t.tunnel && t.tunnel !== 'no'))) continue;
    const p = w.nodes.map((n) => pos.get(n)).filter(Boolean); let run = null;
    for (let i = 0; i + 1 < p.length; i++) {
      const [a, b] = [key(p[i]), key(p[i + 1])];
      if (a === b) continue;
      if (have.has(`${a}|${b}`)) { run = null; continue; }
      if (!run) runs.push(run = { t, p: [p[i]] }); run.p.push(p[i + 1]); join(a, b);
    }
  }
  const ends = new Map(); for (const k of up.keys()) if (main.has(k)) { const r = find(k); (ends.get(r) ?? ends.set(r, new Set()).get(r)).add(main.get(k)); }
  return runs.filter((r) => (ends.get(find(key(r.p[0])))?.size ?? 0) > 1).map(({ t, p }) => {
    const flat = []; let a = 0, b = 0; for (const [x, y] of p) { flat.push(x - a, y - b); a = x; b = y; }
    return [t.name ?? t.ref ?? '', classOf(t.highway), flat, onewayOf(t), isBridge(t) ? 1 : 0];
  });
}
