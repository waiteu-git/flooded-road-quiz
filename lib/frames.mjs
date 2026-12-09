// 車載映像からクイズ地点の静止画を選ぶ（純関数）。GPS の軌跡（録画の秒つき）から、地点に近づいていく途中で、
// 進む向きが道の向き（どちら向きでもよい）に合う時刻を探し、地点の少し手前（前方に地点が写る所）の秒を返す
// gps: [{ video_s, lat, lng, speed, heading }]（heading＝北から時計回りの度）。spot: { lat, lng, heading(東から反時計回りのラジアン) }

const K = Math.cos((35.67 * Math.PI) / 180);
export const distM = (a, b) => Math.hypot((a.lat - b.lat) * 110540, (a.lng - b.lng) * 111320 * K);
export const roadBearing = (rad) => (((90 - (rad * 180) / Math.PI) % 360) + 360) % 360;
const angDiff = (a, b) => { const d = Math.abs((((a - b) % 360) + 540) % 360 - 180); return d; };

// 地点への接近（地点から radius m 以内に入った区間）ごとに、一番近づいた時刻と、その手前 lead 秒の候補を返す
export function passesNear(gps, spot, { radius = 40, maxAngle = 35, leads = [3, 2, 1, 0] } = {}) {
  const want = roadBearing(spot.heading);
  const out = [];
  let cur = null;
  for (const g of gps) {
    const d = distM(g, spot);
    if (d <= radius) {
      if (!cur) cur = { best: null };
      if (!cur.best || d < cur.best.d) cur.best = { ...g, d };
    } else if (cur) { out.push(cur.best); cur = null; }
  }
  if (cur) out.push(cur.best);
  return out
    .filter((b) => Number.isFinite(b.heading) && Math.min(angDiff(b.heading, want), angDiff(b.heading, want + 180)) <= maxAngle && (b.speed ?? 0) >= 0)
    .map((b) => ({ ...b, times: leads.map((l) => Math.max(0, +(b.video_s - l).toFixed(2))) }));
}

// GPS の CSV（t_ms,video_s,lat,lng,speed_ms,heading_deg,…）を読む
export function parseGpsCsv(text) {
  const [head, ...lines] = text.trim().split(/\r?\n/);
  const h = head.split(','), ix = (n) => h.indexOf(n);
  const iv = ix('video_s'), ila = ix('lat'), iln = ix('lng'), isp = ix('speed_ms'), ihd = ix('heading_deg');
  if (iv < 0 || ila < 0 || iln < 0) throw new Error('GPS の CSV に video_s・lat・lng の列がありません');
  return lines.map((l) => l.split(',')).map((c) => ({ video_s: Number(c[iv]), lat: Number(c[ila]), lng: Number(c[iln]), speed: c[isp] === '' ? NaN : Number(c[isp]), heading: c[ihd] === '' ? NaN : Number(c[ihd]) }))
    .filter((g) => Number.isFinite(g.video_s) && Number.isFinite(g.lat) && Number.isFinite(g.lng));
}
