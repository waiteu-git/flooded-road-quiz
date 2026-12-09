// 折れ線・輪の間引き（Douglas–Peucker・許容 tol m）と、1e-5 度の差分の並びへの詰め込み
const K = Math.cos((35.65 * Math.PI) / 180);
const dm = ([a, b], [c, d]) => Math.hypot((a - c) * 110540, (b - d) * 111320 * K);
function segDist(p, a, b) {
  const ax = a[1] * 111320 * K, ay = a[0] * 110540, bx = b[1] * 111320 * K, by = b[0] * 110540, px = p[1] * 111320 * K, py = p[0] * 110540;
  const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L)) : 0;
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}
export function simplify(pts, tol = 2) {
  if (pts.length <= 2) return pts.slice();
  let idx = -1, md = 0;
  for (let i = 1; i < pts.length - 1; i++) { const d = segDist(pts[i], pts[0], pts[pts.length - 1]); if (d > md) { md = d; idx = i; } }
  if (md <= tol) return [pts[0], pts[pts.length - 1]];
  return simplify(pts.slice(0, idx + 1), tol).slice(0, -1).concat(simplify(pts.slice(idx), tol));
}
export function pack(pts, origin, scale = 1e5) {
  const out = []; let pa = 0, pb = 0;
  for (const [la, ln] of pts) { const x = Math.round((la - origin[0]) * scale), y = Math.round((ln - origin[1]) * scale); out.push(x - pa, y - pb); pa = x; pb = y; }
  return out;
}
export const areaM2 = (ring) => { let s = 0; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) s += (ring[j][1] - ring[i][1]) * 111320 * K * (ring[j][0] + ring[i][0]) * 110540; return Math.abs(s / 2); };
export { dm };
