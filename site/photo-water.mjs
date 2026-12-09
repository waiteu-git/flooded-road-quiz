// 実際の道の写真に、水位を重ねて描く（tools/overlay-water.py の render をブラウザへ移したもの）。
// 写真と形の数値（地平線の行 yh・焦点距離 f・道の消える点 vx・ボンネットの行 yhood・写った車や人の枠・170cm の人の位置）は
// overlay-water.py --web が書き出す。水位 h（m）を変えるたびに描き直す。道は平らとみなし、精度は粗い（「腰まで」が伝われば目的を果たす）。
const MURKY = [104, 92, 72], SKY = [150, 160, 165], DEEP = 'rgba(58,54,42,0.72)';
const PUDDLE_H = 0.2; // ここまでは路面の低い所から水たまりができて広がる（全部が一度に水にならないように）

// ぼかした写し（縮めて広げる＝どのブラウザでも同じに動く）。buf＝使い回す2枚 [縮めた物, 広げた物]
const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
function blurred(src, W, H, k, buf = [canvas(Math.max(1, Math.round(W / k)), Math.max(1, Math.round(H / k))), canvas(W, H)]) {
  const [s, o] = buf, sx = s.getContext('2d'), ox = o.getContext('2d');
  sx.imageSmoothingQuality = 'high'; sx.drawImage(src, 0, 0, s.width, s.height);
  ox.imageSmoothingQuality = 'high'; ox.clearRect(0, 0, W, H); ox.drawImage(s, 0, 0, W, H);
  return o;
}
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// 水位に依らない物を一度だけ作る: 水の色（濁った茶灰色＋遠くほど景色の映り込み）・水たまりの模様・さざ波の位置
export function prepare(img, g) {
  const W = Math.round(g.W), H = Math.round(g.H);
  const base = canvas(W, H);
  base.getContext('2d').drawImage(img, 0, 0, W, H);
  const bl = blurred(base, W, H, 8).getContext('2d').getImageData(0, 0, W, H).data;
  const yhi = Math.max(0, Math.min(H - 1, Math.floor(g.yh)));
  const rgb = new Uint8ClampedArray(W * H * 3), aY = new Float32Array(H);
  for (let y = 0; y < H; y++) {
    const u = Math.min(1, Math.max(0, (y - g.yh) / Math.max(1, g.yhood - g.yh)));
    const mix = 0.5 - 0.38 * Math.min(1, u * 2.5); // 映り込みの割合（遠くほど強い）
    aY[y] = 0.8 + 0.15 * Math.min(1, u * 2);
    const sy = 2 * yhi - 1 - y; // 地平線で上下に返した行
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3, s = (sy * W + x) * 4, ok = y >= yhi && sy >= 0;
      for (let c = 0; c < 3; c++) rgb[o + c] = (ok ? bl[s + c] : SKY[c]) * mix + MURKY[c] * (1 - mix);
    }
  }
  // 水たまりの模様: 路面の上の座標（横 X・前 Z）で作る＝遠くほど小さく見える
  const r = rng(11), waves = Array.from({ length: 5 }, () => [r() * Math.PI, 2.5 + 4.5 * r(), r() * 6.3]);
  const nz = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    const Z = (g.f * g.hc) / Math.max(y - g.yh, 1);
    for (let x = 0; x < W; x++) {
      const X = ((x - W / 2) * Z) / g.f; let s = 0;
      for (const [t, L, p] of waves) s += Math.sin(((X * Math.cos(t) + Z * Math.sin(t)) * 2 * Math.PI) / L + p);
      nz[y * W + x] = (s + 5) / 10;
    }
  }
  const r2 = rng(7), rip = Array.from({ length: Math.round(W * 0.5) }, () => [r2(), r2()]);
  const layer = canvas(W, H), deepBuf = [canvas(Math.round(W / 12), Math.round(H / 12)), canvas(W, H)];
  return { g, W, H, base, rgb, aY, nz, rip, layer, deepBuf, lx: layer.getContext('2d'), img: new ImageData(W, H) };
}

function person(ctx, x, yb, ph) {
  const hr = ph * 0.075, bw = ph * 0.13, lw = ph * 0.055;
  ctx.beginPath();
  ctx.ellipse(x, yb - ph + hr, hr, hr, 0, 0, Math.PI * 2);
  ctx.roundRect(x - bw, yb - ph + 2.2 * hr, 2 * bw, ph * 0.53 - 2.2 * hr, bw * 0.5);
  for (const s of [-1, 1]) ctx.roundRect(x + s * bw * 0.45 - lw, yb - ph * 0.5, 2 * lw, ph * 0.5, lw);
}

// 水位 h（m）で描く。phase＝さざ波を流す秒（止めた絵なら 0 のまま）
export function paint(ctx, P, h, phase = 0) {
  const { g, W, H, rgb, aY, nz } = P, k = (g.hc - h) / g.wall, lw = W / 960;
  const fade0 = Math.min(1, h / 0.25), pud = h < PUDDLE_H, thr = 1 - h / PUDDLE_H;
  const fade = pud ? Math.max(fade0, 0.6 + (0.3 * h) / PUDDLE_H) : fade0;
  // 写っている車・人と、170cm の人: 下端から水位の高さまでは水（その上は乾いた所）
  const dry = [];
  const sinks = g.objs.map(([x0, y0, x1, y1]) => { const yw = y1 - (h / g.hc) * (y1 - g.yh); if (yw > y0) dry.push([x0, y0, x1, yw]); return [x0, x1, Math.max(y0, yw), yw > y0]; });
  const pyw = g.pyb - (h / 1.7) * g.ph;
  if (pyw > g.pyb - g.ph) dry.push([g.px - g.ph * 0.2, g.pyb - g.ph - 2, g.px + g.ph * 0.2, pyw]);
  // 水の範囲: 道の消える点を通る両側の壁（道の真ん中から wall m）の水位の線より下。ボンネットより上
  const d = P.img.data;
  for (let y = 0; y < H; y++) {
    const hood = Math.min(1, Math.max(0, g.yhood - y));
    for (let x = 0; x < W; x++) {
      const i = y * W + x, o = i * 4;
      let a = Math.min(1, Math.max(0, y - (g.yh + k * Math.abs(x - g.vx)) + 0.5)) * hood;
      if (a > 0 && pud) a *= Math.min(1, Math.max(0, (nz[i] - thr) / 0.06));
      if (a > 0) for (const [x0, y0, x1, y1] of dry) if (x >= x0 && x <= x1 && y >= y0 && y <= y1) { a = 0; break; }
      d[o] = rgb[i * 3]; d[o + 1] = rgb[i * 3 + 1]; d[o + 2] = rgb[i * 3 + 2]; d[o + 3] = 255 * a * aY[y] * fade;
    }
  }
  const lx = P.lx;
  lx.putImageData(P.img, 0, 0);
  // さざ波: 細い明るい横線（手前ほど長く太い）。水のある所だけ
  lx.globalCompositeOperation = 'source-atop';
  const top = Math.min(g.yh + k * g.vx, g.yh + k * (W - g.vx), g.yh);
  for (const [rx, ry] of P.rip) {
    const y = top + ry * (g.yhood - top), uu = Math.max(0, (y - g.yh) / Math.max(1, g.yhood - g.yh));
    const x = (rx * W + phase * (8 + 40 * uu)) % W;
    lx.strokeStyle = `rgba(225,230,228,${(40 + 50 * uu) / 255})`; lx.lineWidth = (1 + 2 * uu) * lw;
    lx.beginPath(); lx.moveTo(x, y); lx.lineTo(x + (6 + 70 * uu) * lw, y); lx.stroke();
  }
  lx.globalCompositeOperation = 'source-over';
  ctx.drawImage(P.base, 0, 0);
  ctx.drawImage(P.layer, 0, 0);
  // 壁の水位の線と、物の所の浸かる線
  ctx.strokeStyle = `rgba(245,248,250,${0.59 * fade})`; ctx.lineWidth = 2 * lw;
  ctx.beginPath(); ctx.moveTo(0, g.yh + k * g.vx); ctx.lineTo(g.vx, g.yh); ctx.lineTo(W, g.yh + k * (W - g.vx)); ctx.stroke();
  ctx.strokeStyle = 'rgba(245,248,250,0.92)'; ctx.lineWidth = 3 * lw;
  for (const [x0, x1, yw, partial] of sinks) if (partial && h > 0.02) { ctx.beginPath(); ctx.moveTo(x0 + 2, yw); ctx.lineTo(x1 - 2, yw); ctx.stroke(); }
  // 車のガラスの外まで水が来た時: ガラスの上の高さ z の行 = yh + f (hc − z) / glass。水より下は濁った水の中の景色
  const yg = g.yh + (g.f * (g.hc - h)) / g.glass;
  if (yg < g.yhood) {
    const wav = (x) => yg + 5 * lw * Math.sin(x / (41 * lw) + phase * 2.2) + 3 * lw * Math.sin(x / (17 * lw) - phase * 3.1);
    const deep = blurred(ctx.canvas, W, H, 12, P.deepBuf), dx = deep.getContext('2d');
    dx.fillStyle = DEEP; dx.fillRect(0, 0, W, H);
    ctx.save(); ctx.beginPath(); ctx.moveTo(0, g.yhood);
    for (let x = 0; x <= W; x += 8) ctx.lineTo(x, wav(x));
    ctx.lineTo(W, g.yhood); ctx.closePath(); ctx.clip(); ctx.drawImage(deep, 0, 0); ctx.restore();
    if (yg > 0) {
      ctx.strokeStyle = 'rgba(210,220,215,0.67)'; ctx.lineWidth = 4 * lw;
      ctx.beginPath(); for (let x = 0; x <= W; x += 8) ctx[x ? 'lineTo' : 'moveTo'](x, wav(x)); ctx.stroke();
    }
  }
  // 170cm の人: 水より上は白く塗り、水の中は輪郭だけ（どこまで沈むかが分かるように）
  const { px, pyb, ph } = g;
  ctx.save(); ctx.beginPath(); ctx.rect(0, pyw, W, H); ctx.clip();
  person(ctx, px, pyb, ph); ctx.fillStyle = 'rgba(255,255,255,0.16)'; ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 3 * lw; ctx.stroke();
  ctx.restore(); ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, Math.max(0, pyw)); ctx.clip();
  person(ctx, px, pyb, ph); ctx.fillStyle = 'rgba(255,255,255,0.88)'; ctx.fill(); ctx.strokeStyle = 'rgba(30,30,30,0.9)'; ctx.lineWidth = 2 * lw; ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = '#ffd65a'; ctx.lineWidth = 4 * lw;
  ctx.beginPath(); ctx.moveTo(px - ph * 0.34, pyw); ctx.lineTo(px + ph * 0.34, pyw); ctx.stroke();
  if (pyw < pyb - ph) { ctx.setLineDash([7 * lw, 7 * lw]); ctx.lineWidth = 3 * lw; ctx.beginPath(); ctx.moveTo(px, pyb - ph - 6); ctx.lineTo(px, pyw); ctx.stroke(); ctx.setLineDash([]); }
  ctx.font = `700 ${Math.round(22 * lw)}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.lineJoin = 'round';
  ctx.lineWidth = 4 * lw; ctx.strokeStyle = 'rgba(0,0,0,0.85)'; ctx.fillStyle = '#fff';
  const ty = Math.min(g.yhood - 8 * lw, pyb + 26 * lw);
  ctx.strokeText('170cm', px, ty); ctx.fillText('170cm', px, ty);
}
