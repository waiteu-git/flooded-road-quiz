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
