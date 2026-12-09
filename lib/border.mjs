// 区の境界（線の集まり）を、つないで閉じた輪にする（純関数）。端点は 1e-7 度で丸めて突き合わせる
export function chainRings(lines) {
  const key = ([x, y]) => `${x.toFixed(7)},${y.toFixed(7)}`;
  const pool = lines.map((l) => l.slice());
  const rings = [];
  while (pool.length) {
    let ring = pool.pop();
    let grown = true;
    while (grown && key(ring[0]) !== key(ring[ring.length - 1])) {
      grown = false;
      const end = key(ring[ring.length - 1]);
      for (let i = 0; i < pool.length; i++) {
        const l = pool[i];
        if (key(l[0]) === end) { ring = ring.concat(l.slice(1)); }
        else if (key(l[l.length - 1]) === end) { ring = ring.concat(l.slice().reverse().slice(1)); }
        else continue;
        pool.splice(i, 1); grown = true; break;
      }
    }
    rings.push({ ring, closed: key(ring[0]) === key(ring[ring.length - 1]) });
  }
  return rings;
}
// 点（lng, lat）が輪のどれかの内側か（偶奇）
export function insideAny(rings, lng, lat) {
  let ins = false;
  for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i], [xj, yj] = r[j];
    if ((yi > lat) !== (yj > lat) && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) ins = !ins;
  }
  return ins;
}
