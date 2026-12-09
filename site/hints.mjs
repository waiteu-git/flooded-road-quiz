// 予想の手がかり（答えは見せない）: 地面が周りよりどれだけ低いか・区の中での低さ・川や運河までの距離・アンダーパスか
// 地盤高は東京都の浸水予想区域図の CSV（約10m）。基準面は未確認なので、周りとの差と区の中の順位だけを出す

// ground10.png（値＝round((m-min)/step)+1・0＝なし）から地盤高を引く関数を作る。画像が読めなければ null
export function loadGround(B) {
  if (!B?.ground10 || !B?.rain10) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const R = B.rain10, G = B.ground10, c = document.createElement('canvas'); c.width = R.w; c.height = R.h;
        const x = c.getContext('2d'); x.drawImage(img, 0, 0);
        const d = x.getImageData(0, 0, R.w, R.h).data;
        resolve(sampler(R, G, (i, j) => d[(j * R.w + i) * 4]));
      } catch { resolve(null); }
    };
    img.onerror = () => resolve(null);
    img.src = `data/${B.ground10.file}`;
  });
}
// 純関数部分（テスト用に画素の読み方を差し替えられる）
export function sampler(R, G, px) {
  const at = (lat, lng) => {
    const i = Math.floor((lng - R.west) / R.dLng), j = Math.floor((R.north - lat) / R.dLat);
    if (i < 0 || j < 0 || i >= R.w || j >= R.h) return null;
    const v = px(i, j);
    return v ? G.min + (v - 1) * G.step : null;
  };
  // 半径 r m の中の地盤高の中央値（2升おき）
  const around = (lat, lng, r = 150) => {
    const vals = [], dj = Math.ceil(r / 9.2), di = Math.ceil(r / 11.3);
    for (let a = -dj; a <= dj; a += 2) for (let b = -di; b <= di; b += 2) {
      if ((a * 9.2) ** 2 + (b * 11.3) ** 2 > r * r) continue;
      const g = at(lat + a * R.dLat, lng + b * R.dLng); if (g !== null) vals.push(g);
    }
    vals.sort((p, q) => p - q);
    return vals.length ? vals[Math.floor(vals.length / 2)] : null;
  };
  const pct = (g) => { const P = G.pct; let k = 0; while (k < 100 && P[k + 1] <= g) k++; return k; };
  return { at, around, pct };
}

// 道の点の並び（[lat, lng]）から手がかりを作る。waterDist(lat, lng) は川・運河までの距離(m)
export function hintsFor(pts, { ground, waterDist, under }) {
  const out = [];
  if (under) out.push({ k: 'under', text: 'アンダーパス' });
  if (ground) {
    const mid = pts[Math.floor(pts.length / 2)];
    const gs = pts.map(([la, ln]) => ground.at(la, ln)).filter((g) => g !== null);
    // 道の地盤高は道の上の中央値（一番低い値だと、どの道も「周りより低い」に寄る）
    gs.sort((p, q) => p - q);
    const g = gs.length ? gs[Math.floor(gs.length / 2)] : null, ar = ground.around(mid[0], mid[1]);
    // アンダーパスは掘り下げた道の底の高さがデータに無い（地表の値）ので、周りとの差は出さない
    if (g !== null && ar !== null && !under) {
      const diff = Math.round((ar - g) * 10) / 10;
      const len = (m) => (m < 1 ? `約${Math.round(m * 10) * 10}cm` : `約${m.toFixed(1)}m`);
      out.push({ k: 'lower', text: diff >= 0.3 ? `地面が周りより${len(diff)}低い` : diff <= -0.3 ? `地面が周りより${len(-diff)}高い` : '地面は周りとほぼ同じ高さ' });
    }
    if (g !== null && !under) {
      const p = ground.pct(g);
      out.push({ k: 'pct', text: p <= 50 ? `区内でも低い土地（低い方から${Math.max(1, p)}%）` : `区内では高い土地（高い方から${Math.max(1, 100 - p)}%）` });
    }
  }
  if (waterDist) {
    const mid = pts[Math.floor(pts.length / 2)], d = waterDist(mid[0], mid[1]);
    if (Number.isFinite(d)) out.push({ k: 'water', text: d < 30 ? '川・運河のすぐそば' : `川・運河まで約${d < 1000 ? Math.round(d / 10) * 10 + 'm' : (d / 1000).toFixed(1) + 'km'}` });
  }
  return out;
}

// 水面の輪（[lat, lng] の並びの配列）までの距離を測る関数
export function waterDistFn(rings) {
  const K = Math.cos((35.65 * Math.PI) / 180);
  const P = rings.map((r) => r.map(([la, ln]) => [ln * 111320 * K, la * 110540]));
  return (lat, lng) => {
    const x = lng * 111320 * K, y = lat * 110540;
    let best = Infinity;
    for (const r of P) for (let i = 0; i + 1 < r.length; i++) {
      const [ax, ay] = r[i], [bx, by] = r[i + 1], dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
      const t = L ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L)) : 0;
      const d = Math.hypot(x - ax - t * dx, y - ay - t * dy); if (d < best) best = d;
    }
    return best;
  };
}
// base.json の詰めた輪を [lat, lng] に戻す
export function unpackLatLng(arr, origin, scale) {
  const out = []; let a = 0, b = 0;
  for (let i = 0; i < arr.length; i += 2) { a += arr[i]; b += arr[i + 1]; out.push([origin[0] + a / scale, origin[1] + b / scale]); }
  return out;
}
