// 3D の見え方（外部ライブラリなし・Canvas 2D）: PLATEAU の建物の箱と道に、水位 h(m) の水を重ねる。
// 考え方: 面を作る→透視投影→遠い順に塗る。水は「高さ h より下の面を水の色で塗る」ことで表し、壁には水位の線を引く
// 座標: 地点を原点とする m（x=東・y=北・z=上）

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
const ROAD_HALF = 4, WALK = 2.6, CURB = 0.15;

// 壁（a→b・高さ z0〜z1）の窓。階の高さ 3m・窓 1.2×1.4m・間隔 2.6m。壁から 3cm 外へ出す
function windowsOf(a, b, z0, z1, ht) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (ht < 4.5 || L < 3.5) return [];
  const ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L, nx = uy * 0.03, ny = -ux * 0.03, out = [];
  const n = Math.floor((L - 1) / 2.6), off = (L - n * 2.6) / 2 + 0.7;
  for (let f = 1.1; f + 1.4 < ht - 0.4; f += 3) {
    for (let k = 0; k < n; k++) {
      const s0 = off + k * 2.6, s1 = s0 + 1.2, lo = f, hi = f + 1.4;
      if (hi <= z0 || lo >= z1) continue;
      const p = (s, z) => [a[0] + ux * s + nx, a[1] + uy * s + ny, z];
      out.push([p(s0, Math.max(lo, z0)), p(s1, Math.max(lo, z0)), p(s1, Math.min(hi, z1)), p(s0, Math.min(hi, z1))]);
    }
  }
  return out;
}
const hash = (n) => { let x = Math.sin(n * 12.9898) * 43758.5453; return x - Math.floor(x); };

// 面の一覧を作る。spot = { road: [[x,y],…], heading(rad・道の向き), bldg: [[height, [[x,y],…]], …] }
export function buildScene(spot, h) {
  const faces = [];
  const G = 400;
  faces.push({ pts: [[-G, -G, 0], [G, -G, 0], [G, G, 0], [-G, G, 0]], kind: 'ground', flat: true, layer: 0 });
  // 道（アスファルト・白線・中央の破線）と歩道（段差つき）
  const R = spot.road;
  for (let i = 0; i + 1 < R.length; i++) {
    const [a, b] = [R[i], R[i + 1]];
    const d = unit([b[0] - a[0], b[1] - a[1], 0]), n = [-d[1], d[0]];
    const off = (p, o, z) => [p[0] + n[0] * o, p[1] + n[1] * o, z];
    faces.push({ pts: [off(a, ROAD_HALF, 0.01), off(b, ROAD_HALF, 0.01), off(b, -ROAD_HALF, 0.01), off(a, -ROAD_HALF, 0.01)], kind: 'road', flat: true, layer: 1 });
    for (const e of [ROAD_HALF - 0.3, -(ROAD_HALF - 0.3)]) faces.push({ pts: [off(a, e + 0.08, 0.02), off(b, e + 0.08, 0.02), off(b, e - 0.08, 0.02), off(a, e - 0.08, 0.02)], kind: 'line', flat: true, layer: 2 });
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (let s = 0; s + 3 <= L; s += 6) {
      const p0 = [a[0] + d[0] * s, a[1] + d[1] * s], p1 = [a[0] + d[0] * (s + 3), a[1] + d[1] * (s + 3)];
      faces.push({ pts: [off(p0, 0.08, 0.02), off(p1, 0.08, 0.02), off(p1, -0.08, 0.02), off(p0, -0.08, 0.02)], kind: 'line', flat: true, layer: 2 });
    }
    for (const sgn of [1, -1]) {
      const i0 = sgn * ROAD_HALF, i1 = sgn * (ROAD_HALF + WALK);
      if (h > 0) faces.push({ pts: [off(a, i0, 0), off(b, i0, 0), off(b, i0, Math.min(h, CURB)), off(a, i0, Math.min(h, CURB))], kind: 'curbWet', nrm: [n[0] * -sgn, n[1] * -sgn] });
      if (CURB > h) faces.push({ pts: [off(a, i0, Math.max(h, 0)), off(b, i0, Math.max(h, 0)), off(b, i0, CURB), off(a, i0, CURB)], kind: 'curb', nrm: [n[0] * -sgn, n[1] * -sgn] });
      faces.push({ pts: [off(a, i0, CURB), off(b, i0, CURB), off(b, i1, CURB), off(a, i1, CURB)], kind: h > CURB ? 'walkWet' : 'walk', flat: true, layer: 3 });
    }
  }
  // 建物: 壁を水位で上下に分け、窓と階を描く。色は建物ごとに少し変える
  spot.bldg.forEach(([ht, ring], bi) => {
    const tone = 0.85 + hash(bi + 1) * 0.3;
    for (let i = 0; i + 1 < ring.length; i++) {
      const [a, b] = [ring[i], ring[i + 1]], nrm = [b[1] - a[1], a[0] - b[0]];
      if (h > 0) faces.push({ pts: [[a[0], a[1], 0], [b[0], b[1], 0], [b[0], b[1], Math.min(h, ht)], [a[0], a[1], Math.min(h, ht)]], kind: 'wallWet', nrm, tone, waterline: h < ht, win: windowsOf(a, b, 0, Math.min(h, ht), ht) });
      if (ht > h) faces.push({ pts: [[a[0], a[1], Math.max(h, 0)], [b[0], b[1], Math.max(h, 0)], [b[0], b[1], ht], [a[0], a[1], ht]], kind: 'wall', nrm, tone, win: windowsOf(a, b, Math.max(h, 0), ht, ht) });
    }
    faces.push({ pts: ring.slice(0, -1).map(([x, y]) => [x, y, ht]), kind: ht > h ? 'roof' : 'roofWet', flat: true, tone });
  });
  // 箱（向き c,s・中心 cx,cy）を作る
  const box = (cx, cy, c, s, x0, x1, y0, y1, z0, z1, kind) => {
    const P = (x, y, z) => [cx + x * c - y * s, cy + x * s + y * c, z];
    const q = [P(x0, y0, 0), P(x1, y0, 0), P(x1, y1, 0), P(x0, y1, 0)];
    for (let i = 0; i < 4; i++) {
      const [a, b] = [q[i], q[(i + 1) % 4]], nrm = [b[1] - a[1], a[0] - b[0]];
      if (h > z0) faces.push({ pts: [[a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], Math.min(h, z1)], [a[0], a[1], Math.min(h, z1)]], kind: kind + 'Wet', nrm, waterline: h < z1 });
      if (z1 > h) faces.push({ pts: [[a[0], a[1], Math.max(h, z0)], [b[0], b[1], Math.max(h, z0)], [b[0], b[1], z1], [a[0], a[1], z1]], kind, nrm });
    }
    faces.push({ pts: q.map(([x, y]) => [x, y, z1]), kind: z1 > h ? kind : kind + 'Wet', flat: true });
  };
  const c = Math.cos(spot.heading), s = Math.sin(spot.heading);
  // 車（セダン: 車体・屋根・4つのタイヤ）・人（1.7m）
  box(0, 0, c, s, -2.3, 2.3, -0.88, 0.88, 0.32, 0.8, 'car');
  box(0, 0, c, s, -1.15, 1.05, -0.8, 0.8, 0.8, 1.45, 'cabin');
  for (const [wx, wy] of [[-1.45, -0.92], [1.45, -0.92], [-1.45, 0.78], [1.45, 0.78]]) box(0, 0, c, s, wx - 0.33, wx + 0.33, wy, wy + 0.14, 0, 0.64, 'tire');
  const side = (o) => [c * 0 - s * o, s * 0 + c * o];
  // 人はカメラ側（右）の歩道の少し先に立てる（大きさの目安が画面に入るように）
  const [px, py] = side(-(ROAD_HALF + 1.0));
  box(px + c * 4, py + s * 4, c, s, -0.22, 0.22, -0.16, 0.16, CURB, CURB + 1.7, 'person');
  // 電柱と街路樹（歩道の上に一定の間隔で）
  for (let k = -3; k <= 4; k++) {
    const along = k * 14 + 6;
    for (const sgn of [1, -1]) {
      const [ox, oy] = side(sgn * (ROAD_HALF + WALK - 0.5));
      const cx = ox + c * along, cy = oy + s * along;
      if ((k + (sgn > 0 ? 0 : 1)) % 2 === 0) box(cx, cy, c, s, -0.15, 0.15, -0.15, 0.15, 0, 8, 'pole');
      else { box(cx, cy, c, s, -0.15, 0.15, -0.15, 0.15, 0, 2.4, 'trunk'); box(cx, cy, c, s, -1.2, 1.2, -1.2, 1.2, 2.4, 4.6, 'leaf'); }
    }
  }
  return faces;
}

const COLORS = {
  ground: [170, 174, 162], road: [96, 100, 108], line: [236, 236, 230], walk: [196, 190, 178], curb: [176, 172, 164],
  wall: [214, 208, 196], roof: [178, 172, 162], car: [196, 48, 48], cabin: [150, 190, 230], tire: [30, 30, 32],
  person: [235, 190, 60], pole: [150, 150, 150], trunk: [110, 84, 60], leaf: [86, 140, 76],
};
const WATER = [58, 98, 138];
const mix = (a, b, t) => a.map((v, i) => Math.round(v * (1 - t) + b[i] * t));

// 透視投影して塗る。cam＝地点から道の向きの後ろへ back m・上へ up m・横へ side m
export function render(ctx, W, H, spot, h, cam = { back: 9, up: 2.2, side: -2.2 }) {
  const faces = buildScene(spot, h);
  const c = Math.cos(spot.heading), s = Math.sin(spot.heading);
  const eye = [-cam.back * c - cam.side * s, -cam.back * s + cam.side * c, cam.up];
  const tgt = [6 * c, 6 * s, 0.9];
  const fw = unit(sub(tgt, eye)), rt = unit(cross(fw, [0, 0, 1])), upv = cross(rt, fw);
  const f = W * 0.85;
  const proj = (p) => { const v = sub(p, eye); const z = dot(v, fw); return [W / 2 + (dot(v, rt) / z) * f, H / 2 - (dot(v, upv) / z) * f, z]; };
  const NEAR = 0.5;
  const clip = (pts) => {
    const cam3 = pts.map((p) => [p, dot(sub(p, eye), fw)]), kept = [];
    for (let i = 0; i < cam3.length; i++) {
      const [p, z] = cam3[i], [q, zq] = cam3[(i + 1) % cam3.length];
      if (z >= NEAR) kept.push(p);
      if ((z >= NEAR) !== (zq >= NEAR)) { const t = (NEAR - z) / (zq - z); kept.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t]); }
    }
    return kept;
  };
  const out = [];
  for (const fc of faces) {
    const kept = clip(fc.pts);
    if (kept.length < 3) continue;
    // 地面に貼り付く面（地面・道・白線・歩道）は層の順に一番奥へ。それ以外は遠い順
    const depth = fc.layer !== undefined ? 1e9 - fc.layer : kept.reduce((a, p) => a + Math.hypot(...sub(p, eye)), 0) / kept.length;
    out.push({ fc, pp: kept.map(proj), depth });
  }
  out.sort((a, b) => b.depth - a.depth);
  // 空（上ほど濃い）
  const sky = ctx.createLinearGradient(0, 0, 0, H * 0.6);
  // 雨の日の空（暗い灰青）。水の色と分かれるように
  sky.addColorStop(0, 'rgb(62,72,88)'); sky.addColorStop(1, 'rgb(132,142,156)');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
  const light = unit([0.5, -0.7, 0]);
  const poly = (pp) => { ctx.beginPath(); pp.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); };
  for (const { fc, pp } of out) {
    const kind = fc.kind.replace('Wet', ''), ground = fc.layer !== undefined;
    const wet = fc.kind.endsWith('Wet') || (ground && h > (kind === 'walk' ? CURB : 0));
    let col = COLORS[kind] ?? [200, 200, 200];
    if (fc.tone) col = col.map((v) => Math.max(0, Math.min(255, Math.round(v * fc.tone))));
    if (fc.nrm) { const n = unit([fc.nrm[0], fc.nrm[1], 0]); col = mix(col, [0, 0, 0], 0.25 - 0.2 * Math.max(-1, Math.min(1, dot(n, light)))); }
    if (wet) col = mix(col, WATER, ground ? 0.78 : 0.55);
    poly(pp); ctx.fillStyle = `rgb(${col})`; ctx.fill();
    if (!fc.flat || kind === 'roof') { ctx.strokeStyle = 'rgba(0,0,0,.16)'; ctx.lineWidth = 0.7; ctx.stroke(); }
    // 窓（壁を塗った直後に重ねる）
    if (fc.win?.length) {
      ctx.fillStyle = wet ? 'rgba(30,60,110,.55)' : 'rgba(60,80,100,.5)';
      for (const w of fc.win) { const k = clip(w); if (k.length < 3) continue; poly(k.map(proj)); ctx.fill(); }
    }
    // 水位の線（濡れた面の上の辺）
    if (fc.waterline) {
      const k = clip(fc.pts); if (k.length >= 3) {
        const top = k.filter((p) => Math.abs(p[2] - h) < 1e-6).map(proj);
        if (top.length >= 2) { ctx.beginPath(); ctx.moveTo(top[0][0], top[0][1]); for (const p of top.slice(1)) ctx.lineTo(p[0], p[1]); ctx.strokeStyle = 'rgba(235,245,255,.85)'; ctx.lineWidth = 1.6; ctx.stroke(); }
      }
    }
  }
  return out.length;
}

// 地点の近くの建物を局所座標(m)に直す（ビルド時に使う）
export function toLocal(lat0, lng0) {
  const kx = 111320 * Math.cos((lat0 * Math.PI) / 180), ky = 110540;
  return (lat, lng) => [Math.round((lng - lng0) * kx * 10) / 10, Math.round((lat - lat0) * ky * 10) / 10];
}
