// バス停を横から見た図。人・停留所の標柱・バス・家・水を、全部同じ縮尺（1m = u ピクセル）で描く
const PAL = {
  light: { sky: '#e8ebec', house: '#d9dddf', win: '#c5cbce', wall: '#cdd2d5', joint: '#bdc3c7', body: '#3f464b', road: '#4a4e52', walk: '#8b9094', mark: '#fff', ink: '#171717', halo: 'rgba(255,255,255,.9)', bus: '#f7f7f5', edge: '#737a7f', glass: '#22303a', pole: '#5b6165', board: '#fff' },
  dark: { sky: '#2b3034', house: '#363c41', win: '#474e54', wall: '#40474c', joint: '#4d555b', body: '#d4d8da', road: '#121416', walk: '#2f3438', mark: '#8b9094', ink: '#fafafa', halo: 'rgba(20,20,20,.85)', bus: '#b9bdc0', edge: '#5d6468', glass: '#14191d', pole: '#a5abaf', board: '#d9dddf' },
};
export const groundH = (H) => Math.round(H * 0.15);
// バスの屋根（3m）まで入る大きさを基本にして、深い時だけ引く
export const stopScale = (H, hi) => (H - groundH(H) - 8) / (Math.max(3.1, Math.min(10, hi)) + 0.25);

// at: 路線の上の位置（m・背景の流れ）、bus: バスの前の端が止まる位置からの距離（m・0＝停車中・負＝手前）
export function drawStop(c, W, H, { at = 0, bus = 0, lo, hi, u, dark, font, sign = [] }) {
  const p = PAL[dark ? 'dark' : 'light'], G = H - groundH(H), Y = (v) => G - v * u, shift = at * 0.05;
  const box = (x, a, w, b, col) => { c.fillStyle = col; c.fillRect(x * u, Y(b), w * u, (b - a) * u); };
  c.fillStyle = p.sky; c.fillRect(0, 0, W, H);
  const T = 11, from = Math.floor(shift / T) - 1, to = Math.ceil((W / u + shift) / T);
  for (let i = from; i <= to; i++) {
    const x = i * T - shift + 3, w = i % 2 ? 8 : 6.8;
    box(x, 0, w, 5.8, p.house);
    c.beginPath(); c.moveTo((x - 0.5) * u, Y(5.8)); c.lineTo((x + w / 2) * u, Y(i % 2 ? 7.4 : 7.8)); c.lineTo((x + w + 0.5) * u, Y(5.8)); c.closePath(); c.fillStyle = p.win; c.fill();
    for (const [a, b] of [[0.9, 2.1], [3.7, 4.9]]) for (const wx of [x + 1, x + w - 2.6]) { box(wx, a, 1.7, b, p.win); box(wx + 0.82, a, 0.06, b, p.house); }
    box(x - 0.05, 2.85, w + 0.1, 2.95, p.joint);
  }
  box(0, 0, W / u, 1.1, p.wall); c.strokeStyle = p.joint; c.lineWidth = 1; c.beginPath(); c.moveTo(0, Y(1.1)); c.lineTo(W, Y(1.1)); c.stroke();
  // 量水標（10cm ごとの白黒。引いた時は 50cm・1m ごと）
  const step = u > 34 ? 0.1 : u > 14 ? 0.5 : 1, gw = 16, gx = 14, top = (G - 4) / u;
  for (let i = 0; i * step < top; i++) { c.fillStyle = i % 2 ? '#fff' : '#171717'; const b = Math.min(top, (i + 1) * step); c.fillRect(gx, Y(b), gw, (b - i * step) * u); }
  // バス（右から前の端だけ見える）。人と標柱の右に止まる
  const px = Math.max(92, Math.min(1.9 * u, W * 0.3)), stopX = px + 1.75 * u;
  busFront(c, stopX + bus * u, u, Y, p, W, sign, font);
  // 標柱（高さ 2.4m）
  const sx = px + 0.95 * u;
  c.fillStyle = p.pole; c.fillRect(sx - 0.035 * u, Y(2.3), 0.07 * u, 2.3 * u); c.fillRect(sx - 0.2 * u, Y(0.1), 0.4 * u, 0.1 * u);
  c.beginPath(); c.arc(sx, Y(2.2), 0.24 * u, 0, 7); c.fillStyle = p.board; c.fill(); c.lineWidth = Math.max(1.5, 0.045 * u); c.strokeStyle = p.pole; c.stroke();
  c.fillStyle = p.board; c.fillRect(sx - 0.2 * u, Y(1.72), 0.4 * u, 0.62 * u); c.lineWidth = Math.max(1, 0.025 * u); c.strokeRect(sx - 0.2 * u, Y(1.72), 0.4 * u, 0.62 * u);
  if (u > 30) { c.fillStyle = p.joint; for (let k = 0; k < 5; k++) c.fillRect(sx - 0.14 * u, Y(1.62 - k * 0.1), 0.28 * u, 0.03 * u); }
  // 人（背の高さ 1.6m）
  c.fillStyle = p.body;
  c.beginPath(); c.arc(px, Y(1.48), 0.12 * u, 0, 7); c.fill();
  c.beginPath(); c.roundRect(px - 0.2 * u, Y(1.33), 0.4 * u, 0.62 * u, 0.1 * u); c.fill();
  c.fillRect(px - 0.15 * u, Y(0.76), 0.13 * u, 0.76 * u); c.fillRect(px + 0.02 * u, Y(0.76), 0.13 * u, 0.76 * u);
  // 地面
  c.fillStyle = p.walk; c.fillRect(0, G, W, H - G); c.fillStyle = p.road; c.fillRect(0, G + (H - G) * 0.3, W, H);
  c.fillStyle = p.mark; const dash = 1.9 * u, d0 = (at * 0.05 * u) % dash; for (let x = -d0; x < W; x += dash) c.fillRect(x, G + (H - G) * 0.68, dash * 0.58, 3);
  // 濁った水。濃い所＝浅い方の深さまで、薄い所＝深い方の深さまで
  if (hi > 0.005) {
    c.fillStyle = 'rgba(134,115,82,.46)'; c.fillRect(0, Y(hi), W, (hi - lo) * u);
    c.fillStyle = 'rgba(116,97,66,.84)'; c.fillRect(0, Y(lo), W, lo * u);
    c.fillStyle = dark ? '#c9b48f' : '#5f4c2e'; c.fillRect(0, Y(hi), W, 1.5); if (lo > 0.005) c.fillRect(0, Y(lo), W, 1.5);
  }
  // 目盛りの字。想定の深さの両端は必ず書き、ほかの目盛りは重ならない所だけ
  c.font = `700 14px ${font}`; c.textAlign = 'left'; c.lineJoin = 'round'; const put = [], cm = (v) => (v < 1 ? `${Math.round(v * 100)}cm` : `${v}m`);
  for (const [v, must] of [[hi, 1], [lo, 1], [1, 0], [2, 0], [3, 0], [5, 0], [10, 0]]) {
    const y = Math.max(12, Y(v)); if (v < 0.05 || Y(v) < -2 || put.some((q) => Math.abs(q - y) < (must ? 13 : 20))) continue; put.push(y);
    c.lineWidth = 4; c.strokeStyle = p.halo; c.strokeText(cm(v), gx + gw + 5, y + 5); c.fillStyle = p.ink; c.fillText(cm(v), gx + gw + 5, y + 5);
  }
}
// バス（高さ 3m・長さ 10.5m）。左が前
function busFront(c, x, u, Y, p, W, [no = '', to = ''], font) {
  if (x > W) return;
  const X = (v) => x + v * u, L = 10.5;
  c.beginPath(); c.moveTo(X(0.12), Y(0.28)); c.lineTo(X(0), Y(0.9)); c.lineTo(X(0.1), Y(2.75)); c.quadraticCurveTo(X(0.14), Y(3), X(0.45), Y(3)); c.lineTo(X(L), Y(3)); c.lineTo(X(L), Y(0.28)); c.closePath();
  c.fillStyle = p.bus; c.fill(); c.lineWidth = 1.5; c.strokeStyle = p.edge; c.stroke();
  c.fillStyle = p.glass;
  c.beginPath(); c.moveTo(X(0.05), Y(1.3)); c.lineTo(X(0.13), Y(2.5)); c.lineTo(X(0.4), Y(2.5)); c.lineTo(X(0.4), Y(1.3)); c.closePath(); c.fill();
  c.fillRect(X(0.55), Y(2.35), 0.95 * u, 2 * u);                        // 前の扉
  c.strokeStyle = p.bus; c.lineWidth = Math.max(1, 0.05 * u); c.beginPath(); c.moveTo(X(1.025), Y(2.35)); c.lineTo(X(1.025), Y(0.35)); c.stroke();
  c.fillStyle = p.glass; for (let k = 0; k < 5; k++) c.fillRect(X(3.35 + k * 1.45), Y(2.35), 1.3 * u, 1 * u);
  c.fillRect(X(1.7), Y(2.35), 1.45 * u, 1 * u);
  // 行き先の表示: 選んだ路線の番号と行き先
  c.fillStyle = '#14191d'; c.fillRect(X(0.55), Y(2.88), 2.6 * u, 0.4 * u);
  if (u > 26) { c.fillStyle = '#ffd98a'; c.textAlign = 'left'; const t = `${no} ${to}`; let z = 0.27 * u; c.font = `700 ${z}px ${font}`; const wd = c.measureText(t).width, mx = 2.42 * u; if (wd > mx) { z *= mx / wd; c.font = `700 ${z}px ${font}`; } c.fillText(t, X(0.64), Y(2.68) + z * 0.36); }
  for (const w of [2.45, 8.2]) { c.fillStyle = '#1b1d1f'; c.beginPath(); c.arc(X(w), Y(0.48), 0.48 * u, 0, 7); c.fill(); c.fillStyle = '#b9bdc0'; c.beginPath(); c.arc(X(w), Y(0.48), 0.25 * u, 0, 7); c.fill(); }
}
