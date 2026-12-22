// 横から見た図。車・人・家・量水標・水を、全部同じ縮尺（1m = u ピクセル）で描く
const CAR = { x: 1.75, len: 3.7 };
const PAL = {
  light: { sky: '#e8ebec', house: '#d9dddf', win: '#c5cbce', wall: '#cdd2d5', joint: '#bdc3c7', body: '#5b6165', road: '#4a4e52', mark: '#fff', ink: '#171717', halo: 'rgba(255,255,255,.9)' },
  dark: { sky: '#2b3034', house: '#363c41', win: '#474e54', wall: '#40474c', joint: '#4d555b', body: '#a5abaf', road: '#121416', mark: '#8b9094', ink: '#fafafa', halo: 'rgba(20,20,20,.85)' },
};
// 深さに合わせた縮尺。2.6m までは同じ大きさで、それより深い時は引いて水面まで入れる
export const roadH = (H) => Math.round(H * 0.16);
export const scaleFor = (H, hi) => (H - roadH(H) - 12) / (Math.max(2.6, Math.min(10, hi)) + 0.25);

export function drawScene(c, W, H, { m, lo, hi, u, dark, font }) {
  const p = PAL[dark ? 'dark' : 'light'], G = H - roadH(H), Y = (v) => G - v * u, shift = m * 0.07;
  const box = (x, a, w, b, col) => { c.fillStyle = col; c.fillRect(x * u, Y(b), w * u, (b - a) * u); };
  c.fillStyle = p.sky; c.fillRect(0, 0, W, H);
  // 家（2階建て・軒の高さ 5.8m）と、高さ 1.2m の塀
  const T = 11, from = Math.floor(shift / T) - 1, to = Math.ceil((W / u + shift) / T);
  for (let i = from; i <= to; i++) {
    const x = i * T - shift + 5.5, w = i % 2 ? 8 : 6.8;
    box(x, 0, w, 5.8, p.house);
    c.beginPath(); c.moveTo((x - 0.5) * u, Y(5.8)); c.lineTo((x + w / 2) * u, Y(i % 2 ? 7.4 : 7.8)); c.lineTo((x + w + 0.5) * u, Y(5.8)); c.closePath(); c.fillStyle = p.win; c.fill();
    for (const [a, b] of [[0.9, 2.1], [3.7, 4.9]]) for (const wx of [x + 1, x + w - 2.6]) { box(wx, a, 1.7, b, p.win); box(wx + 0.82, a, 0.06, b, p.house); box(wx - 0.1, a - 0.08, 1.9, a, p.joint); }
    box(x + w / 2 - 0.45, 0, 0.9, 2, p.joint); box(x - 0.05, 2.85, w + 0.1, 2.95, p.joint);
  }
  box(0, 0, W / u, 1.2, p.wall);
  c.strokeStyle = p.joint; c.lineWidth = 1;
  if (u > 26) for (let r = 0; r < 6; r++) {
    const y = Math.round(Y(0.2 * (r + 1))) + 0.5; c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke();
    const off = (shift + (r % 2) * 0.2) % 0.4; c.beginPath(); for (let x = -off; x < W / u; x += 0.4) { c.moveTo(x * u, y); c.lineTo(x * u, y + 0.2 * u); } c.stroke();
  } else { c.beginPath(); c.moveTo(0, Y(1.2)); c.lineTo(W, Y(1.2)); c.stroke(); }
  // 量水標（10cm ごとの白黒。引いた時は 1m ごと）
  const step = u > 34 ? 0.1 : u > 14 ? 0.5 : 1, gw = 16, gx = 14, top = (G - 4) / u;
  for (let i = 0; i * step < top; i++) { c.fillStyle = i % 2 ? '#fff' : '#171717'; const b = Math.min(top, (i + 1) * step); c.fillRect(gx, Y(b), gw, (b - i * step) * u); }
  // 人（背の高さ 1.6m）
  const cx = Math.max(88, Math.min(CAR.x * u, W - (CAR.len + 1.02) * u)), hx = cx + (CAR.len + 0.75) * u; c.fillStyle = p.body;
  c.beginPath(); c.arc(hx, Y(1.48), 0.12 * u, 0, 7); c.fill();
  c.beginPath(); c.roundRect(hx - 0.2 * u, Y(1.33), 0.4 * u, 0.62 * u, 0.1 * u); c.fill();
  c.fillRect(hx - 0.15 * u, Y(0.76), 0.13 * u, 0.76 * u); c.fillRect(hx + 0.02 * u, Y(0.76), 0.13 * u, 0.76 * u);
  car(c, cx, u, Y, m);
  // 路面
  c.fillStyle = p.road; c.fillRect(0, G, W, H - G); c.fillStyle = p.mark;
  const dash = 1.9 * u, d0 = (m * 0.07 * u) % dash; for (let x = -d0; x < W; x += dash) c.fillRect(x, G + (H - G) * 0.5 - 2, dash * 0.58, 4);
  // 濁った水。濃い所＝浅い方の深さまで、薄い所＝深い方の深さまで
  if (hi > 0.005) {
    c.fillStyle = 'rgba(134,115,82,.46)'; c.fillRect(0, Y(hi), W, (hi - lo) * u);
    c.fillStyle = 'rgba(116,97,66,.84)'; c.fillRect(0, Y(lo), W, lo * u);
    c.fillStyle = dark ? '#c9b48f' : '#5f4c2e'; c.fillRect(0, Y(hi), W, 1.5); if (lo > 0.005) c.fillRect(0, Y(lo), W, 1.5);
  }
  // 高さの字
  c.font = `700 14px ${font}`; c.textAlign = 'left'; c.lineJoin = 'round'; let py = 1e9;
  for (const [v, t] of [[0.3, '30cm'], [1, '1m'], [2, '2m'], [3, '3m'], [5, '5m'], [10, '10m']]) {
    const y = Y(v); if (y < 12 || py - y < 20 || v * u < 14) continue; py = y;
    c.lineWidth = 4; c.strokeStyle = p.halo; c.strokeText(t, gx + gw + 5, y + 5); c.fillStyle = p.ink; c.fillText(t, gx + gw + 5, y + 5);
  }
}
function car(c, cx, u, Y, m) {
  const L = CAR.len * u, by = Y(0.2), X = (v) => cx + v * u;
  c.fillStyle = '#c8102e'; c.beginPath(); c.moveTo(cx, by); c.lineTo(cx, Y(0.82)); c.quadraticCurveTo(X(0.03), Y(0.95), X(0.25), Y(0.97)); c.lineTo(X(0.62), Y(1)); c.quadraticCurveTo(X(1), Y(1.5), X(1.35), Y(1.51)); c.lineTo(X(2.2), Y(1.51)); c.quadraticCurveTo(X(2.5), Y(1.5), X(2.9), Y(1)); c.lineTo(X(3.5), Y(0.88)); c.quadraticCurveTo(cx + L, Y(0.84), cx + L, Y(0.6)); c.lineTo(cx + L, by); c.closePath(); c.fill();
  c.fillStyle = '#22303a'; c.beginPath(); c.moveTo(X(0.82), Y(1)); c.quadraticCurveTo(X(1.1), Y(1.4), X(1.4), Y(1.41)); c.lineTo(X(1.72), Y(1.41)); c.lineTo(X(1.72), Y(1)); c.closePath(); c.fill();
  c.beginPath(); c.moveTo(X(1.8), Y(1)); c.lineTo(X(1.8), Y(1.41)); c.lineTo(X(2.18), Y(1.41)); c.quadraticCurveTo(X(2.4), Y(1.4), X(2.7), Y(1)); c.closePath(); c.fill();
  c.fillStyle = '#ffd9a0'; c.fillRect(X(3.55), Y(0.8), 0.13 * u, 0.12 * u);
  for (const w of [0.68, 2.95]) {
    c.fillStyle = '#1b1d1f'; c.beginPath(); c.arc(X(w), Y(0.3), 0.3 * u, 0, 7); c.fill(); c.fillStyle = '#b9bdc0'; c.beginPath(); c.arc(X(w), Y(0.3), 0.17 * u, 0, 7); c.fill();
    c.strokeStyle = '#6d7276'; c.lineWidth = Math.max(1, 0.035 * u); c.beginPath(); for (let k = 0; k < 3; k++) { const a = m * 0.23 + (k * Math.PI) / 3; c.moveTo(X(w) - Math.cos(a) * 0.16 * u, Y(0.3) - Math.sin(a) * 0.16 * u); c.lineTo(X(w) + Math.cos(a) * 0.16 * u, Y(0.3) + Math.sin(a) * 0.16 * u); } c.stroke();
  }
}
