// 都営バスの GTFS から、区の中の停留所と路線を取り出す（純関数）
export function parseCsv(text) {
  const rows = []; let row = [], cell = '', q = false;
  const t = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [h, ...b] = rows;
  return b.filter((r) => r.length > 1).map((r) => Object.fromEntries(h.map((k, i) => [k, r[i] ?? ''])));
}
// その日（YYYYMMDD）に動く便の service_id
export function activeServices(calendar, dates, day) {
  const dow = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'][new Date(Date.UTC(+day.slice(0, 4), +day.slice(4, 6) - 1, +day.slice(6))).getUTCDay()];
  const on = new Set(calendar.filter((c) => c[dow] === '1' && c.start_date <= day && day <= c.end_date).map((c) => c.service_id));
  for (const d of dates) if (d.date === day) { if (d.exception_type === '1') on.add(d.service_id); else on.delete(d.service_id); }
  return on;
}
export function insideRings(rings) {
  return (la, ln) => {
    let c = false;
    for (const ring of rings) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [a, b] = ring[i], [p, q] = ring[j];
      if ((a > la) !== (p > la) && ln < ((q - b) * (la - a)) / (p - a) + b) c = !c;
    }
    return c;
  };
}
// 路線の線を step m おきに見て、test が真の範囲を [始まり, 終わり]（m）で返す
export function rangesOn(line, test, step = 10) {
  const K = Math.cos((line[0][0] * Math.PI) / 180), out = []; let at = 0;
  for (let i = 1; i < line.length; i++) {
    const [a, b] = line[i - 1], [c, d] = line[i], L = Math.hypot((c - a) * 110540, (d - b) * 111320 * K), n = Math.max(1, Math.round(L / step));
    for (let k = 0; k < n; k++) {
      const f = (k + 0.5) / n, m0 = at + (L * k) / n, m1 = at + (L * (k + 1)) / n;
      if (!test(a + (c - a) * f, b + (d - b) * f)) continue;
      const l = out.at(-1); if (l && m0 - l[1] < 0.5) l[1] = m1; else out.push([m0, m1]);
    }
    at += L;
  }
  return out.map(([a, b]) => [Math.round(a), Math.round(b)]);
}
// 橋の判定: 一番近い道が橋で、20m 以内なら橋の上とみなす
export function bridgeTest(segs, reach = 20) {
  const C = 0.001, grid = new Map(), K = Math.cos((35.67 * Math.PI) / 180);
  segs.forEach((s) => { for (let i = Math.floor(Math.min(s[0], s[2]) / C); i <= Math.floor(Math.max(s[0], s[2]) / C); i++) for (let j = Math.floor(Math.min(s[1], s[3]) / C); j <= Math.floor(Math.max(s[1], s[3]) / C); j++) { const k = `${i},${j}`; (grid.get(k) ?? grid.set(k, []).get(k)).push(s); } });
  return (la, ln) => {
    let best = reach, hit = false; const ci = Math.floor(la / C), cj = Math.floor(ln / C);
    for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) for (const [a, b, c, d, br] of grid.get(`${i},${j}`) ?? []) {
      const x1 = (b - ln) * 111320 * K, y1 = (a - la) * 110540, x2 = (d - ln) * 111320 * K, y2 = (c - la) * 110540, dx = x2 - x1, dy = y2 - y1, t = Math.max(0, Math.min(1, -(x1 * dx + y1 * dy) / (dx * dx + dy * dy || 1))), D = Math.hypot(x1 + dx * t, y1 + dy * t);
      if (D < best) { best = D; hit = br; }
    }
    return hit;
  };
}
