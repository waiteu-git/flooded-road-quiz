// 道路の区間づくり（純関数）。OSM の道を、洪水・高潮の深さの区分が変わる所で切って区間にする。
// 座標は 1e-5 度（約 1m）の整数で、原点からの差分を並べて小さくする。

export const CLASSES = ['primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'link'];
export const classOf = (hw) => (hw?.endsWith('_link') ? 5 : Math.max(0, CLASSES.indexOf(hw === 'trunk' ? 'primary' : hw)));
export const isUnder = (t = {}) => t.tunnel === 'yes' || t.tunnel === 'building_passage' || Number(t.layer) < 0;

// 区間 = [名前の番号, 道の種別, アンダーパス(0/1), 洪水の区分, 高潮の区分, 座標の差分の並び, 大雨の区分(-1=範囲外)]
// rainAt(lat, lng) は深さ(m) か undefined。辺の上を約5m おきに見て最大を取る
import { rainBin } from './rain.mjs';
function rainOnEdge(rainAt, p, r) {
  const n = Math.max(1, Math.ceil(Math.hypot((p[0] - r[0]) * 110540, (p[1] - r[1]) * 90000) / 5));
  let best;
  for (let t = 0; t <= n; t++) { const d = rainAt(p[0] + ((r[0] - p[0]) * t) / n, p[1] + ((r[1] - p[1]) * t) / n); if (d !== undefined && (best === undefined || d > best)) best = d; }
  return best === undefined ? -1 : rainBin(best);
}
export function buildRoads(osm, fldAt, htdAt, inside = () => true, rainAt = () => undefined) {
  const pos = new Map();
  for (const e of osm.elements ?? []) if (e.type === 'node') pos.set(e.id, [e.lat, e.lon ?? e.lng]);
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const [la, ln] of pos.values()) { if (la < a) a = la; if (ln < b) b = ln; if (la > c) c = la; if (ln > d) d = ln; }
  const lat0 = Math.floor(a * 1000) / 1000, lng0 = Math.floor(b * 1000) / 1000;
  const q = (la, ln) => [Math.round((la - lat0) * 1e5), Math.round((ln - lng0) * 1e5)];
  const names = [''], nameId = new Map([['', 0]]);
  const roads = [];
  for (const w of osm.elements ?? []) {
    if (w.type !== 'way' || !w.tags?.highway || !Array.isArray(w.nodes)) continue;
    const pts = w.nodes.map((n) => pos.get(n)).filter(Boolean);
    if (pts.length < 2) continue;
    const nm = w.tags.name ?? w.tags.ref ?? '';
    if (!nameId.has(nm)) { nameId.set(nm, names.length); names.push(nm); }
    const meta = [nameId.get(nm), classOf(w.tags.highway), isUnder(w.tags) ? 1 : 0];
    // 辺ごとの区分（中点と両端の最大）
    const seg = [];
    for (let i = 0; i + 1 < pts.length; i++) {
      const [p, r] = [pts[i], pts[i + 1]];
      const m = [(p[0] + r[0]) / 2, (p[1] + r[1]) / 2];
      // 区の外の辺は null（データの範囲外＝「想定なし」と区別するため描かない）
      seg.push(inside(...m) ? [Math.max(fldAt(...m), fldAt(...p), fldAt(...r)), Math.max(htdAt(...m), htdAt(...p), htdAt(...r)), rainOnEdge(rainAt, p, r)] : null);
    }
    const same = (x, y) => (x === null || y === null ? x === y : x[0] === y[0] && x[1] === y[1] && x[2] === y[2]);
    let start = 0;
    for (let i = 1; i <= seg.length; i++) {
      if (i < seg.length && same(seg[i], seg[start])) continue;
      if (seg[start] === null) { start = i; continue; }
      const part = pts.slice(start, i + 1).map(([la, ln]) => q(la, ln));
      const flat = [];
      let pa = 0, pb = 0;
      for (const [x, y] of part) { flat.push(x - pa, y - pb); pa = x; pb = y; }
      roads.push([...meta, seg[start][0], seg[start][1], flat, seg[start][2]]);
      start = i;
    }
  }
  return { origin: [lat0, lng0], scale: 1e5, bbox: [a, b, c, d], names, classes: CLASSES, roads };
}

// 面の塗り（背景）: 升目ごとの区分。1 文字 = 1 升の区分（0〜6）を 洪水・高潮で別の文字列にし、連長で縮める
export function buildGrid([a, b, c, d], fldAt, htdAt, inside = () => true, rainAt = () => undefined, dLat = 0.00025, dLng = 0.0003) {
  const ny = Math.ceil((c - a) / dLat), nx = Math.ceil((d - b) / dLng);
  const rows = { fld: [], htd: [], rain: [] };
  const rainG = (la, ln) => { const d = rainAt(la, ln); return d === undefined ? 0 : rainBin(d); };
  for (const [k, at] of [['fld', fldAt], ['htd', htdAt], ['rain', rainG]]) {
    for (let j = 0; j < ny; j++) {
      let s = '';
      const la = c - (j + 0.5) * dLat;
      for (let i = 0; i < nx; i++) { const ln = b + (i + 0.5) * dLng; s += inside(la, ln) ? at(la, ln) : 0; }
      rows[k].push(rle(s));
    }
  }
  return { north: c, west: b, dLat, dLng, nx, ny, ...rows };
}

// "0000111" → "0x4,1x3" の代わりに短く: 値と回数を交互に並べた配列
export function rle(s) {
  const out = [];
  for (let i = 0; i < s.length;) { let j = i; while (j < s.length && s[j] === s[i]) j++; out.push(Number(s[i]), j - i); i = j; }
  return out;
}
