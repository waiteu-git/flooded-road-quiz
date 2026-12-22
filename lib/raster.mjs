// 浸水想定の多角形を升目に塗る（純関数）。R＝{ north, west, dLat, dLng, w, h }・升目の中心の点が内側なら rank（深い方を残す）
export function fillRing(px, R, ring, rank) {
  let a = Infinity, c = -Infinity;
  for (const [la] of ring) { if (la < a) a = la; if (la > c) c = la; }
  const y0 = Math.max(0, Math.ceil((R.north - c) / R.dLat - 0.5)), y1 = Math.min(R.h - 1, Math.floor((R.north - a) / R.dLat - 0.5));
  for (let y = y0; y <= y1; y++) {
    const la = R.north - (y + 0.5) * R.dLat, xs = [];
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [ai, bi] = ring[i], [aj, bj] = ring[j];
      if ((ai > la) !== (aj > la)) xs.push(((bj - bi) * (la - ai)) / (aj - ai) + bi);
    }
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const x0 = Math.max(0, Math.ceil((xs[k] - R.west) / R.dLng - 0.5)), x1 = Math.min(R.w - 1, Math.floor((xs[k + 1] - R.west) / R.dLng - 0.5));
      for (let x = x0; x <= x1; x++) if (px[y * R.w + x] < rank) px[y * R.w + x] = rank;
    }
  }
}
// CityGML のバイト列を区切って読み、面（外周だけ）ごとに onRing(rank, [[lat, lng], …]) を呼ぶ。rank は面より後ろに書かれていてもよい
export function scanGml(buf, onRing, step = 1 << 25) {
  let rest = '', rank = 0, held = [], ext = false;
  const flush = () => { if (rank) for (const r of held) onRing(rank, r); held = []; rank = 0; };
  for (let o = 0; o < buf.length; o += step) {
    let s = rest + buf.toString('latin1', o, Math.min(buf.length, o + step));
    // 途中で切れた座標の並びを次へ回す
    const last = o + step >= buf.length ? s.length : Math.max(s.lastIndexOf('</gml:posList>') + 14, 0);
    if (last < 14) { rest = s; continue; }
    rest = s.slice(last); s = s.slice(0, last);
    const re = /<wtr:WaterBody\b|<uro:rank\b[^>]*>(\d+)<|<gml:(exterior|interior)>|<gml:posList[^>]*>([^<]+)</g;
    let m;
    while ((m = re.exec(s))) {
      if (m[1]) { rank = Number(m[1]); }
      else if (m[2]) ext = m[2] === 'exterior';
      else if (m[3]) {
        if (!ext) continue;
        const t = m[3].trim().split(/\s+/), ring = [];
        for (let i = 0; i + 2 < t.length; i += 3) ring.push([+t[i], +t[i + 1]]);
        if (ring.length >= 3) { if (rank) onRing(rank, ring); else held.push(ring); }
      } else flush();
      if (m[1] && held.length) { for (const r of held) onRing(rank, r); held = []; }
    }
  }
  flush();
}
