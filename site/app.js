import { SCENARIOS, SOURCES, CHOICES, GO, choiceText, choicesFor, depthChoicesHtml, questionText, depthQuestion, valueOf, judgeRoad, depthOf, goResult, isRightGo, isRightDepth, rightOf, classify, pickQuiz, pickSpots, QUIZ_N, carSvg, carMini, textOn, statusAt, riseAt, depthWords } from './quiz.mjs';
import { loadGround, hintsFor, waterDistFn, unpackLatLng } from './hints.mjs';
import { render } from './view3d.mjs';
import { prepare as preparePhoto, paint as paintPhoto } from './photo-water.mjs';
import { buildGraph, nearestNode, safestPath } from './route.mjs';

const $ = (s) => document.querySelector(s);
const cv = $('#cv'), ctx = cv.getContext('2d');
// 避難の道のボタン: 今は出さない（避難の道具として打ち出さない）。戻す時は true にし、about.html の避難所の出典も戻す
const SHOW_EVAC = false;
const state = { sc: 'rain', data: null, segs: [], scale: 1, tx: 0, ty: 0, sel: -1, quiz: null, route: null };
const WIDTH = [5, 4, 3, 2, 1.4, 2];

// ---------- データ ----------
const res = await fetch('data/roads.json');
const D = await res.json();
state.data = D;
// 10か所の 3D 用データ（無くても地図とクイズは動く）
const S = await fetch('data/spots.json').then((r) => (r.ok ? r.json() : null)).catch(() => null);
// 実際の道の写真と形の数値（撮れた地点だけ・無ければ出さない）。media/ は配布の時に --media を付けた時だけ入る
const M = await fetch('media/index.json').then((r) => (r.ok ? r.json() : [])).catch(() => []);
// 解説の地図の下地（水面・緑地・町丁目・鉄道）と大雨の 10m の深さ（無くても動く）
const B = await fetch('data/base.json').then((r) => (r.ok ? r.json() : null)).catch(() => null);
let graph = null;
const [lat0, lng0] = D.origin;
const K = Math.cos(((D.bbox[0] + D.bbox[2]) / 2) * Math.PI / 180);
// 世界座標（m・x=東・y=南）
const toW = (la, ln) => [(ln - lng0) * 111320 * K, -(la - lat0) * 110540];
for (const r of D.roads) {
  const pts = [];
  let a = 0, b = 0;
  for (let i = 0; i < r[5].length; i += 2) { a += r[5][i]; b += r[5][i + 1]; pts.push(toW(lat0 + a / D.scale, lng0 + b / D.scale)); }
  state.segs.push(pts);
}
const W0 = toW(D.bbox[2], D.bbox[1]), W1 = toW(D.bbox[0], D.bbox[3]);

// 面の塗りを画像にする（1升=1画素）
function gridImage(key, COLORS) {
  const g = D.grid, c = document.createElement('canvas');
  c.width = g.nx; c.height = g.ny;
  const x = c.getContext('2d'), img = x.createImageData(g.nx, g.ny);
  const rgb = COLORS.map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)));
  g[key].forEach((row, j) => {
    let i = 0;
    for (let t = 0; t < row.length; t += 2) {
      const v = row[t], n = row[t + 1];
      if (v > 0) for (let q = 0; q < n; q++) { const o = (j * g.nx + i + q) * 4; img.data.set([...rgb[v], 255], o); }
      i += n;
    }
  });
  x.putImageData(img, 0, 0);
  return c;
}
const grids = Object.fromEntries(Object.keys(SCENARIOS).filter((k) => D.grid[k]).map((k) => [k, gridImage(k, SCENARIOS[k].colors)]));
const gW0 = toW(D.grid.north, D.grid.west), gW1 = toW(D.grid.north - D.grid.ny * D.grid.dLat, D.grid.west + D.grid.nx * D.grid.dLng);
const gridBox = { fld: [gW0, gW1], htd: [gW0, gW1], rain: [gW0, gW1] };
// 大雨は 10m の画像（値＝区分+1）を色に直して使う。起動は待たせず、届いたら描き直す（裏のタブでも止まらないよう onload で）
if (B?.rain10) {
  const img = new Image();
  img.onload = () => {
    try {
      const R = B.rain10, c = document.createElement('canvas'); c.width = R.w; c.height = R.h;
      const x = c.getContext('2d'); x.drawImage(img, 0, 0);
      const id = x.getImageData(0, 0, R.w, R.h), rgb = SCENARIOS.rain.colors.map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)));
      for (let p = 0; p < id.data.length; p += 4) { const v = id.data[p] - 1; if (v >= 1) { id.data.set(rgb[v], p); id.data[p + 3] = 255; } else id.data[p + 3] = 0; }
      x.putImageData(id, 0, 0);
      grids.rain = c; gridBox.rain = [toW(R.north, R.west), toW(R.north - R.h * R.dLat, R.west + R.w * R.dLng)];
      requestDraw();
    } catch {}
  };
  img.src = `data/${B.rain10.file}`;
}
// 下地の線と面を、世界座標の Path2D にしておく
const unpack = (arr, o = B.origin, sc = B.scale) => { const out = []; let a = 0, b = 0; for (let i = 0; i < arr.length; i += 2) { a += arr[i]; b += arr[i + 1]; out.push(toW(o[0] + a / sc, o[1] + b / sc)); } return out; };
const path2 = (list, close) => { const p = new Path2D(); for (const arr of list) { unpack(arr).forEach(([x, y], j) => (j ? p.lineTo(x, y) : p.moveTo(x, y))); if (close) p.closePath(); } return p; };
const base = B ? { water: path2(B.areas.water, true), green: path2(B.areas.green, true), rail: path2(B.rail, false) } : null;
// 予想の手がかり（地盤高は後から届く）
let ground = null;
loadGround(B).then((g) => { ground = g; const el = document.getElementById('hintsBox'); if (el) el.outerHTML = hintsHtml(Number(el.dataset.i)); });
const waterDist = B ? waterDistFn(B.areas.water.map((a) => unpackLatLng(a, B.origin, B.scale))) : null;
const roadLatLng = (r) => { const out = []; let a = 0, b = 0; for (let i = 0; i < r[5].length; i += 2) { a += r[5][i]; b += r[5][i + 1]; out.push([lat0 + a / D.scale, lng0 + b / D.scale]); } return out; };
function hintsHtml(i) {
  const r = D.roads[i], h = hintsFor(roadLatLng(r), { ground, waterDist, under: !!r[2] });
  // 札の値がどのデータから出たかを1行添える。出ている札の分だけ書く
  const from = [h.some((x) => x.k === 'lower' || x.k === 'pct') && '地面の高さは東京都の地盤高データ', h.some((x) => x.k === 'water') && '川・運河までの距離は PLATEAU の水面データ'].filter(Boolean);
  return `<div id="hintsBox" data-i="${i}"${h.length ? '' : ' hidden'}><ul class="hints" aria-label="この道の地面と川のデータ">${h.map((x) => `<li>${x.text}</li>`).join('')}</ul>${from.length ? `<p class="src hints-from">${from.join('、')}から計算</p>` : ''}</div>`;
}
// 道の名前を置く場所（名前ごとに一番長い区間の真ん中・主な道だけ）
const roadLabels = (() => {
  const best = new Map();
  D.roads.forEach((r, i) => { if (!r[0] || r[1] > 2) return; const p = state.segs[i]; let L = 0; for (let j = 1; j < p.length; j++) L += Math.hypot(p[j][0] - p[j - 1][0], p[j][1] - p[j - 1][1]); const o = best.get(r[0]); if (!o || o.L < L) best.set(r[0], { L, p }); });
  return [...best].map(([n, { p }]) => { const m = Math.floor(p.length / 2), a = p[Math.max(0, m - 1)], b = p[Math.min(p.length - 1, m + 1)]; let ang = Math.atan2(b[1] - a[1], b[0] - a[0]); if (ang > Math.PI / 2) ang -= Math.PI; if (ang < -Math.PI / 2) ang += Math.PI; return { name: D.names[n], at: p[m], ang }; });
})();

// ---------- 描画 ----------
function resize() {
  const r = cv.getBoundingClientRect(), dpr = devicePixelRatio || 1;
  cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr);
  draw();
}
function fit() {
  const r = cv.getBoundingClientRect();
  state.scale = Math.min(r.width / (W1[0] - W0[0]), r.height / (W1[1] - W0[1])) * 0.95;
  state.tx = r.width / 2 - ((W0[0] + W1[0]) / 2) * state.scale;
  state.ty = r.height / 2 - ((W0[1] + W1[1]) / 2) * state.scale;
}
const hidden = () => state.quiz && !state.quiz.answered;
function draw() {
  const dpr = devicePixelRatio || 1, s = state.scale;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, cv.width, cv.height);
  ctx.setTransform(dpr * s, 0, 0, dpr * s, dpr * state.tx, dpr * state.ty);
  const SC = SCENARIOS[state.sc], css = getComputedStyle(document.body);
  // 下地: 水面（川・運河・海）・緑地・鉄道
  if (base) {
    ctx.fillStyle = css.getPropertyValue('--water-bg'); ctx.fill(base.water);
    ctx.fillStyle = css.getPropertyValue('--green-bg'); ctx.fill(base.green);
  }
  if (!hidden() && grids[state.sc]) {
    const [g0, g1] = gridBox[state.sc];
    ctx.globalAlpha = 0.62;
    ctx.imageSmoothingEnabled = state.sc === 'rain';
    ctx.drawImage(grids[state.sc], g0[0], g0[1], g1[0] - g0[0], g1[1] - g0[1]);
    ctx.globalAlpha = 1;
  }
  if (base) { ctx.strokeStyle = css.getPropertyValue('--rail'); ctx.lineWidth = 2.2 / s; ctx.setLineDash([7 / s, 5 / s]); ctx.stroke(base.rail); ctx.setLineDash([]); }
  // 区の境界
  ctx.beginPath();
  for (const ring of D.border ?? []) { ring.forEach(([la, ln], j) => { const [x, y] = toW(la, ln); j ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.closePath(); }
  ctx.strokeStyle = css.getPropertyValue('--muted'); ctx.lineWidth = 1.2 / s; ctx.setLineDash([6 / s, 4 / s]); ctx.stroke(); ctx.setLineDash([]);
  // 道: 細い道から順に・区分ごとにまとめて描く
  const zoomW = Math.max(1, Math.min(2.2, s * 6));
  for (let cls = 4; cls >= 0; cls--) {
    const byRank = new Map();
    D.roads.forEach((r, i) => { if (r[1] === cls || (cls === 2 && r[1] === 5)) { const key = hidden() ? 0 : Math.max(0, valueOf(r, state.sc)); (byRank.get(key) ?? byRank.set(key, []).get(key)).push(i); } });
    for (const [rank, list] of [...byRank].sort((a, b) => a[0] - b[0])) {
      ctx.beginPath();
      for (const i of list) { const p = state.segs[i]; ctx.moveTo(p[0][0], p[0][1]); for (let j = 1; j < p.length; j++) ctx.lineTo(p[j][0], p[j][1]); }
      ctx.strokeStyle = rank === 0 ? css.getPropertyValue('--road') : SC.colors[rank];
      ctx.lineWidth = (WIDTH[cls] * zoomW) / s;
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.stroke();
      // 薄い色（浅いけれど危ない道）も背景から見分けられるよう縁取る
      if (rank > 0) { ctx.strokeStyle = 'rgba(0,0,0,.45)'; ctx.lineWidth = 1 / s; ctx.stroke(); }
    }
  }
  if (state.sel >= 0) {
    // 選んだ道: 白い縁＋濃い桃色（浸水の色・川の青と紛れない色）
    const p = state.segs[state.sel];
    ctx.beginPath(); ctx.moveTo(p[0][0], p[0][1]); for (let j = 1; j < p.length; j++) ctx.lineTo(p[j][0], p[j][1]);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = '#111'; ctx.lineWidth = 12 / s; ctx.stroke();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 9 / s; ctx.stroke();
    ctx.strokeStyle = '#d6336c'; ctx.lineWidth = 4.5 / s; ctx.stroke();
    const m = p[Math.floor(p.length / 2)];
    ctx.beginPath(); ctx.arc(m[0], m[1], 10 / s, 0, Math.PI * 2); ctx.fillStyle = '#d6336c'; ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5 / s; ctx.stroke();
    ctx.beginPath(); ctx.arc(m[0], m[1], 3.5 / s, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill();
  }
  if (state.route && !hidden()) {
    const { line, shelter } = state.route;
    ctx.beginPath(); line.forEach(([la, ln], j) => { const [x, y] = toW(la, ln); j ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 8 / s; ctx.stroke();
    // 赤と緑の組で状態を分けない（見た目の規則）＝深い所を通る時だけ赤・それ以外は文字の色。どちらも下の文で言い添える
    const rc = (state.route.deep ? css.getPropertyValue('--ng') : css.getPropertyValue('--fg')).trim();
    ctx.strokeStyle = rc; ctx.lineWidth = 4.5 / s; ctx.setLineDash([10 / s, 5 / s]); ctx.stroke(); ctx.setLineDash([]);
    const [x, y] = toW(shelter[1], shelter[2]);
    ctx.beginPath(); ctx.moveTo(x, y - 18 / s); ctx.lineTo(x - 9 / s, y); ctx.lineTo(x + 9 / s, y); ctx.closePath(); ctx.fillStyle = rc; ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2 / s; ctx.stroke();
  }
  // 選んだ地点の建物（10か所だけ・近づいた時）
  const sp = state.sel >= 0 ? spotOf(state.sel) : null;
  if (sp && s > 0.9) {
    const [ox, oy] = toW(sp.lat, sp.lng);
    ctx.beginPath();
    for (const [, ring] of sp.bldg) ring.forEach(([x, y], j) => (j ? ctx.lineTo(ox + x, oy - y) : ctx.moveTo(ox + x, oy - y)));
    ctx.fillStyle = css.getPropertyValue('--bldg'); ctx.fill(); ctx.strokeStyle = css.getPropertyValue('--line'); ctx.lineWidth = 0.6 / s; ctx.stroke();
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const fg = css.getPropertyValue('--fg'), mu = css.getPropertyValue('--muted'), bgc = css.getPropertyValue('--card');
  const scr = ([wx, wy]) => [wx * s + state.tx, wy * s + state.ty];
  // 町丁目の名前（近づいた時）
  if (B && s > 0.22) {
    ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.lineWidth = 3; ctx.strokeStyle = bgc; ctx.fillStyle = mu;
    for (const [name, la, ln] of B.towns) { const [x, y] = scr(toW(la, ln)); if (x < -50 || y < -20 || x > cv.width / dpr + 50 || y > cv.height / dpr + 20) continue; ctx.strokeText(name, x, y); ctx.fillText(name, x, y); }
  }
  // 道の名前（もっと近づいた時・道に沿わせる）
  if (s > 0.45) {
    ctx.font = '600 11px system-ui, sans-serif'; ctx.textAlign = 'center';
    for (const { name, at, ang } of roadLabels) {
      const [x, y] = scr(at); if (x < -80 || y < -20 || x > cv.width / dpr + 80 || y > cv.height / dpr + 20) continue;
      ctx.save(); ctx.translate(x, y); ctx.rotate(ang); ctx.lineWidth = 3.5; ctx.strokeStyle = bgc; ctx.strokeText(name, 0, -6); ctx.fillStyle = fg; ctx.fillText(name, 0, -6); ctx.restore();
    }
  }
  // 駅の名前（目印・ある程度近づいた時だけ）
  if (s > 0.12) {
    ctx.font = '600 12px system-ui, sans-serif'; ctx.textAlign = 'center';
    const bg = bgc;
    for (const [name, la, ln] of D.stations ?? []) {
      const [wx, wy] = toW(la, ln), x = wx * s + state.tx, y = wy * s + state.ty;
      ctx.fillStyle = fg; ctx.beginPath(); ctx.arc(x, y, 3.5, 0, Math.PI * 2); ctx.fill();
      ctx.lineWidth = 3; ctx.strokeStyle = bg; ctx.strokeText(name, x, y - 7); ctx.fillText(name, x, y - 7);
    }
  }
  // 聞いている道の名前（地図だけではどの道か分からない）＝選んだ道の真ん中の印の横に札を出す
  if (state.sel >= 0 && state.segs[state.sel]) {
    const p = state.segs[state.sel], [x, y] = scr(p[Math.floor(p.length / 2)]), name = roadName(D.roads[state.sel]);
    ctx.font = '700 14px system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    const w = ctx.measureText(name).width + 16, W = cv.width / dpr, bx = Math.min(Math.max(x + 16, 4), W - w - 4), by = y - 14;
    ctx.fillStyle = bgc; ctx.strokeStyle = '#d6336c'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect ? ctx.roundRect(bx, by, w, 28, 8) : ctx.rect(bx, by, w, 28); ctx.fill(); ctx.stroke();
    ctx.fillStyle = fg; ctx.fillText(name, bx + 8, by + 14); ctx.textBaseline = 'alphabetic';
  }
  drawLegend();
}
function drawLegend() {
  const el = $('#legend');
  if (hidden()) { el.innerHTML = '答えるまで色を隠しています'; return; }
  const SC = SCENARIOS[state.sc];
  el.innerHTML = `<b>${SC.label}の想定の深さ</b>` + SC.labels.map((t, i) => (i === 0 ? '' : `<div class="row"><i style="background:${SC.colors[i]}"></i><span>${t}</span><small>${SC.means?.[i] ?? ''}</small></div>`)).join('') +
    (state.sc === 'rain' ? `<div class="row"><i style="background:transparent"></i><span>色なし</span><small>10cm未満</small></div>` : '') +
    `<div class="row"><i style="background:var(--water-bg)"></i><span>川・運河・海</span></div>` +
    // 江東区で荒川が出てこないと「データの欠け」に見える＝川の氾濫の時だけ凡例に書く
    (state.sc === 'fld' ? '<p class="lg-note">荒川など国が管理する川の氾濫は入っていません</p>' : '');
}

// ---------- 操作（ドラッグ・ホイール・ピンチ） ----------
const pts = new Map();
let moved = 0, last = null;
cv.addEventListener('pointerdown', (e) => { cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.offsetX, e.offsetY]); moved = 0; last = null; });
cv.addEventListener('pointermove', (e) => {
  if (!pts.has(e.pointerId)) return;
  const prev = pts.get(e.pointerId);
  pts.set(e.pointerId, [e.offsetX, e.offsetY]);
  if (pts.size === 1) { state.tx += e.offsetX - prev[0]; state.ty += e.offsetY - prev[1]; moved += Math.abs(e.offsetX - prev[0]) + Math.abs(e.offsetY - prev[1]); }
  else if (pts.size === 2) {
    const [a, b] = [...pts.values()];
    const d = Math.hypot(a[0] - b[0], a[1] - b[1]), c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    if (last) { zoomAt(c[0], c[1], d / last.d); state.tx += c[0] - last.c[0]; state.ty += c[1] - last.c[1]; }
    last = { d, c }; moved = 99;
  }
  requestDraw();
});
const up = (e) => { if (pts.size === 1 && moved < 6) pick(e.offsetX, e.offsetY); pts.delete(e.pointerId); if (pts.size < 2) last = null; };
cv.addEventListener('pointerup', up);
cv.addEventListener('pointercancel', (e) => { pts.delete(e.pointerId); last = null; });
// ホイール・トラックパッド: ピンチ（ctrlKey つきで小さな量が続けて来る）は大きめの倍率、行単位の量は画素に直す
export function wheelFactor(e) {
  const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
  return Math.exp(-dy * (e.ctrlKey ? 0.012 : 0.0022));
}
cv.addEventListener('wheel', (e) => { e.preventDefault(); zoomAt(e.offsetX, e.offsetY, wheelFactor(e)); requestDraw(); }, { passive: false });
// Safari のトラックパッドのピンチ（gesture イベント）
let gs = 1;
cv.addEventListener('gesturestart', (e) => { e.preventDefault(); gs = 1; });
cv.addEventListener('gesturechange', (e) => { e.preventDefault(); const r = cv.getBoundingClientRect(); zoomAt(e.clientX - r.left, e.clientY - r.top, e.scale / gs); gs = e.scale; requestDraw(); });
function zoomAt(x, y, f) {
  const ns = Math.max(0.01, Math.min(20, state.scale * f));
  f = ns / state.scale;
  state.tx = x - (x - state.tx) * f; state.ty = y - (y - state.ty) * f; state.scale = ns;
}
let raf = 0;
function requestDraw() { if (!raf) raf = requestAnimationFrame(() => { raf = 0; draw(); }); }
$('#zin').onclick = () => { const r = cv.getBoundingClientRect(); zoomAt(r.width / 2, r.height / 2, 1.6); draw(); };
$('#zout').onclick = () => { const r = cv.getBoundingClientRect(); zoomAt(r.width / 2, r.height / 2, 1 / 1.6); draw(); };

// 押した所に一番近い道（画面で 14px 以内）
function pick(x, y) {
  // クイズの途中は地図を押しても道を選ばない（途中経過を消さないため）
  if (state.quiz && (state.quiz.list || !state.quiz.answered)) return;
  const wx = (x - state.tx) / state.scale, wy = (y - state.ty) / state.scale, lim = 14 / state.scale;
  let best = -1, bd = lim;
  state.segs.forEach((p, i) => {
    for (let j = 0; j + 1 < p.length; j++) {
      const d = distSeg(wx, wy, p[j], p[j + 1]);
      if (d < bd) { bd = d; best = i; }
    }
  });
  if (best < 0) return;
  if (state.quiz) state.quiz = null;
  state.sel = best; state.route = null; draw(); showRoad(best);
}
function distSeg(x, y, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy;
  const t = L ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / L)) : 0;
  return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy);
}
function centerOn(i, minScale = 0.5) {
  const p = state.segs[i], m = p[Math.floor(p.length / 2)], r = cv.getBoundingClientRect();
  state.scale = Math.max(state.scale, minScale);
  const narrow = innerWidth <= 760;
  state.tx = r.width / 2 - m[0] * state.scale;
  state.ty = (narrow ? r.height * 0.16 : r.height / 2) - m[1] * state.scale;
}

// ---------- パネル ----------
const panel = $('#panel'), body = $('#pbody');
body.setAttribute('aria-live', 'polite');
function closePanel() { panel.hidden = true; document.body.classList.remove('open', 'asking'); state.sel = -1; state.quiz = null; state.route = null; lockSc(false); draw(); requestAnimationFrame(resize); }
$('#close').onclick = closePanel;
addEventListener('keydown', (e) => { if (e.key === 'Escape' && !panel.hidden) closePanel(); });
function openPanel(html) {
  body.innerHTML = html; const was = panel.hidden; panel.hidden = false; $('#hint').hidden = true; document.body.classList.add('open');
  if (was) requestAnimationFrame(resize);
  panel.scrollTop = 0;
  body.querySelector('h2')?.focus({ preventScroll: true });
}
// 下の欄の高さを指で変える（スマホだけ）。決めた高さは次の問題でも保つ
const grab = $('#grab'); let userH = null;
const mainH = () => panel.parentElement.getBoundingClientRect().height;
// 一番小さくしても、問いと「通る／通らない」（下に固定の欄）は隠さない
const clampH = (h) => Math.max(Math.max(120, (panel.querySelector('.askdock, .dock')?.offsetHeight || 0) + 40), Math.min(mainH() - 56, h));
function applyH() { panel.style.maxHeight = innerWidth <= 760 && userH ? `${userH}px` : ''; }
{
  let y0 = 0, h0 = 0, moved = false, dragging = false;
  grab.addEventListener('pointerdown', (e) => { dragging = true; moved = false; y0 = e.clientY; h0 = panel.getBoundingClientRect().height; grab.setPointerCapture(e.pointerId); });
  grab.addEventListener('pointermove', (e) => {
    if (!dragging) return; const dy = y0 - e.clientY;
    if (Math.abs(dy) > 4) moved = true;
    if (moved) { userH = clampH(h0 + dy); applyH(); }
  });
  const end = () => {
    if (!dragging) return; dragging = false;
    // 動かさずに押した時は「小さく」と「大きく」を切り替える
    if (!moved) { const big = panel.getBoundingClientRect().height > mainH() * 0.6; userH = clampH(mainH() * (big ? 0.34 : 0.86)); applyH(); }
  };
  grab.addEventListener('pointerup', end); grab.addEventListener('pointercancel', end);
  grab.addEventListener('keydown', (e) => {
    const d = e.key === 'ArrowUp' ? 48 : e.key === 'ArrowDown' ? -48 : 0; if (!d) return;
    e.preventDefault(); userH = clampH(panel.getBoundingClientRect().height + d); applyH();
  });
  addEventListener('resize', applyH);
}
const roadName = (r) => D.names[r[0]] || '名前のない道';
const kindOf = (r) => ['国道・主要道路', '都道など', '区の主な道', '区道', '住宅地の道', 'つなぎの道'][r[1]] + (r[2] ? '・アンダーパス' : '');
function srcHtml(key) { const s = SOURCES[key]; return `<p class="src">「${s.quote}」<br>— <a href="${s.url}" target="_blank" rel="noopener">${s.title}</a>${s.page ? ` ${s.page}` : ''}</p>`; }
// 想定の注記の出典（書名と頁）
const noteSrcHtml = (n) => (n ? `<br><span class="src">— <a href="${n.url}" target="_blank" rel="noopener">${n.title}</a> ${n.page}</span>` : '');
// 見出しの（）の中は小さく次の行へ（「通れる（この想定では浸水しない）」が表の中で3行に折れた）
const headHtml = (h) => h.replace(/（(.+)）$/, '<br><small class="hsub">$1</small>');
const badge = (d) => `<span class="depth" style="background:${d.color};color:${textOn(d.color)}">${d.label}</span>`;

// ①通る／通らない（手がかりつき）。②の時も①のボタンを残し、選んだ方を押された状態で見せる（「あなたの判断」と書かない）
function goButtons(go = null) {
  // ②の間も押せる（「通る」を選んだ後に「通らない」へ変えられるように）＝深さを選ぶまでは選び直せる
  return `<div class="choices go">${GO.map((g, k) => `<button data-g="${k}"${go === null ? '' : ` aria-pressed="${go === k}"`}>${g}</button>`).join('')}</div>`;
}
// 写真のある地点は、問いの画面に水のない写真を小さく出す（実際の道を見て考える）
function qPhotoHtml(i) {
  const m = mediaOf(i);
  return m ? `<img class="qphoto" src="media/${m.photo}" width="${Math.round(m.W)}" height="${Math.round(m.H)}" alt="ふだんのこの道の写真（水なし）">` : '';
}
function questionHtml(i, head = '') {
  const r = D.roads[i];
  return `${head}<h2 tabindex="-1">${roadName(r)}</h2><p class="sub">${kindOf(r)}</p>
  ${qPhotoHtml(i)}
  ${hintsHtml(i)}
  <div class="askdock"><p class="q">${questionText(state.sc)}</p>
  ${goButtons()}</div>`;
}
// ②水はどこまで来る？
function depthHtml(i, go, head = '') {
  const r = D.roads[i];
  return `${head}<h2 tabindex="-1">${roadName(r)}</h2><p class="sub">${kindOf(r)}</p>
  ${qPhotoHtml(i)}
  ${hintsHtml(i)}
  <p class="q">${questionText(state.sc)}</p>
  ${goButtons(go)}
  <p class="q q2">${depthQuestion}</p>
  <div class="choices four">${depthChoicesHtml(state.sc)}</div>`;
}
// ①→②の順に答えさせて、onDone(go, depth) を呼ぶ
function ask(i, head, onDone) {
  document.body.classList.add('asking');
  openPanel(questionHtml(i, head));
  let go = null;
  const bindGo = () => body.querySelectorAll('.choices.go button').forEach((b) => (b.onclick = () => {
    const g = Number(b.dataset.g);
    if (go !== null) {
      // ②の途中で①を選び直す＝描き直さず、押された方だけ替える（深さの選択肢はそのまま）
      go = g;
      body.querySelectorAll('.choices.go button').forEach((x) => x.setAttribute('aria-pressed', String(Number(x.dataset.g) === g)));
      return;
    }
    go = g;
    openPanel(depthHtml(i, go, head));
    // 深さの問いと4つの選択肢が両方見えるように、選択肢の下端まで送る（問いの写真で欄が長くなった）
    body.querySelector('.choices.four')?.scrollIntoView({ block: 'nearest' });
    bindGo();
    body.querySelectorAll('.choices.four button').forEach((c) => (c.onclick = () => { document.body.classList.remove('asking'); onDone(go, Number(c.dataset.c)); }));
  }));
  bindGo();
}
// 同じ道の、3つの想定での深さ（並べて比べる）
function compareHtml(r) {
  return `<div class="cmp">${Object.entries(SCENARIOS).map(([k, S]) => { const d = depthOf(r, k); return `<div class="${k === state.sc ? 'on' : ''}"><small>${S.label}</small>${d ? badge(d) : '<span class="depth out">範囲外</span>'}</div>`; }).join('')}</div>`;
}
function answerHtml(i, go, depth, nextBtn = '') {
  const r = D.roads[i], SC = SCENARIOS[state.sc], d = depthOf(r, state.sc), j = judgeRoad(r, state.sc);
  if (!d) return `<h2 tabindex="-1">${roadName(r)}</h2><p class="sub">${kindOf(r)}</p><p>この想定の範囲外です。ほかの想定を選んでください。</p>`;
  const asked = go !== null && go !== undefined;
  const gr = asked ? goResult(r, state.sc, go) : null, okD = asked && isRightDepth(r, state.sc, depth);
  const mark = (ok) => `<b class="${ok ? 'okc' : 'ngc'}">${ok ? '○' : '×'}</b>`;
  const gmark = gr === 'safe' ? '<b class="okc">△</b>' : mark(gr === 'ok');
  const words = depthWords(d.lo, d.hi, state.sc);
  // あなた／答えの2列の表（判断と深さ）。見出しの列が意味を伝えるので「あなた：」「答え：」と書かない
  return `<h2 tabindex="-1">${roadName(r)}</h2><p class="sub">${kindOf(r)}</p>
  ${asked ? `<table class="marks"><thead><tr><th></th><th>あなた</th><th>答え</th></tr></thead><tbody>
    <tr><th>${gmark}判断</th><td>${GO[go]}</td><td><b>${headHtml(j.head)}</b></td></tr>
    <tr><th>${mark(okD)}深さ</th><td>${choicesFor(state.sc)[depth].label}</td><td>${words ? `<b>${words}</b> ` : ''}${badge(d)}</td></tr></tbody></table>
    ${gr === 'safe' ? '<p class="safe">慎重な判断です。この想定では浸水しませんが、冠水していたら入らないのが基本です。</p>' : ''}`
    : `<p class="q lesson"><b>${headHtml(j.head)}</b> ${badge(d)}</p>`}
  ${levelHtml(i, d, SC.when)}
  ${carSvg(d.lo, d.hi, d.label)}
  ${j.why.map((t) => `<p>${t}</p>`).join('')}
  <h3 class="h3">ほかの想定</h3>${compareHtml(r)}
  ${SHOW_EVAC && S?.shelters ? `<div class="next"><button class="ghost" id="evac">歩いて避難する参考の道</button></div><p class="src evac-pre">浸水が始まる前に、車を置いて歩いて向かう場合の参考です</p><div id="evacMsg"></div>` : ''}
  ${!state.quiz?.list && spotOf(i) ? `<p><a href="street.html?sc=${state.sc}&road=${i}">ストリートビューで見る</a></p>` : ''}
  <p class="note">${SC.note}${noteSrcHtml(SC.noteSrc)}</p>
  ${srcHtml(j.src)}
  ${nextBtn ? `<div class="dock">${nextBtn}</div>` : ''}`;
}
const mediaOf = (i) => M.find((x) => x.road === i && x.sc === state.sc) ?? null;
// 実際の道の写真（あれば）と 3D の絵に、同じ水位を重ねる。スライダーは1本で、触りながら絵が見えるように絵の上に置く。上限は 5m で止め、最初は想定の幅の中ほど
function levelHtml(i, d, when) {
  const m = mediaOf(i), v3 = !!spotOf(i) && d.hi > 0.1;
  if (!m && !v3) return '';
  const top = Math.min(d.hi, 5), min = d.lo === 0 ? 0.05 : d.lo, start = Math.round(((min + top) / 2) * 20) / 20;
  return `<h3 class="h3">${m ? `${when}、この道は` : `${when}のこの場所`}</h3>
  <p class="status" id="st"></p>
  <label class="slider">水位 <b id="hv">0.00m</b>
  <input id="hs" type="range" min="0" max="${top}" step="0.05" value="${start}">
  <span class="ends"><span>ふだん</span><span id="hsTip" class="tip" hidden>動かして比べる</span><span>最大 ${top >= 5 ? '5m以上' : top.toFixed(1) + 'm'}</span></span></label>
  ${m ? `<canvas id="pw" class="real" width="${Math.round(m.W)}" height="${Math.round(m.H)}" role="img" aria-label="実際にこの道を走った時の写真に、想定の水位を重ねた絵"></canvas>` : ''}
  ${m ? '<p class="src">実際に走った時の写真に、想定の深さの水を描き足した参考の絵です（位置と高さは粗い）。顔と車のナンバーはぼかしています。</p>' : ''}
  ${v3 ? `${m ? '<details class="more3d"><summary>3Dの絵でも見る</summary>' : ''}<canvas id="v3" class="real" width="960" height="580" role="img" aria-label="この地点の建物と車に水位を重ねた3Dの絵"></canvas>
  <p class="src">車は高さ1.45m、人は1.7mです。建物はPLATEAUの高さで描いています。</p>${m ? '</details>' : ''}` : ''}`;
}
const spotOf = (i) => S?.spots.find((p) => p.road === i && p.sc === state.sc) ?? null;
function bindAnswer(i) {
  // 写真と 3D を1本のスライダーで同じ水位に描く。開いた時は、ふだん（水なし）から想定の深さまで上がる（動きを減らす設定の人には最後の絵だけ）。触ったら止める
  const hs = document.getElementById('hs');
  if (hs) {
    const hv = document.getElementById('hv'), st = document.getElementById('st'), painters = [];
    const show = (h, phase = 0) => { hv.textContent = `${h.toFixed(2)}m`; st.textContent = statusAt(h); st.dataset.lv = h < 0.3 ? 0 : h < 0.5 ? 1 : 2; for (const f of painters) f(h, phase); };
    const goal = Number(hs.value), still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let moving = !still;
    if (moving) hs.value = 0; // 上がり始めるまで（絵が見えるまで）つまみも「ふだん」に置く＝表示の 0.00m と揃える
    // 上がり始めるまで状態の文は伏せる（スマホで写真が画面の外だと、「通れない」の直下に「ほとんど水が来ない」が出て食い違って見えた）
    const reveal = () => { st.style.visibility = ''; };
    if (moving) st.style.visibility = 'hidden';
    // 上がり切ったら「動かして比べる」を出す・触ったら消す
    const tip = document.getElementById('hsTip'), showTip = () => { if (tip) tip.hidden = false; };
    if (!moving) showTip();
    hs.oninput = () => { moving = false; reveal(); if (tip) tip.hidden = true; show(Number(hs.value)); };
    const sp = spotOf(i), cv3 = document.getElementById('v3');
    if (sp && cv3) {
      const x = cv3.getContext('2d'), spot = { road: sp.roadLocal, heading: sp.heading, bldg: sp.bldg };
      painters.push((h) => render(x, cv3.width, cv3.height, spot, h));
    }
    const m = mediaOf(i), pw = document.getElementById('pw');
    // 絵が半分見えてから上げ始める＝表を読んでから下へ送った人も、上がる所を見られる
    const run = () => {
      const el = pw ?? cv3 ?? hs;
      if (!moving || !('IntersectionObserver' in window)) return rise();
      const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); rise(); } }, { threshold: 0.5 });
      io.observe(el);
    };
    const rise = () => {
      reveal();
      if (!moving) { show(Number(hs.value)); return; }
      // 少し待ってから上げ始め、状態の文が変わる水位ごとに止まる（riseAt）
      const t0 = performance.now(), wait = 0.6;
      const step = (t) => {
        if (!moving || !document.body.contains(hs)) return;
        const s = (t - t0) / 1000, r = riseAt(goal, s - wait);
        hs.value = r.h; show(r.h, s);
        if (!r.done) requestAnimationFrame(step); else { moving = false; hs.value = goal; showTip(); }
      };
      requestAnimationFrame(step);
    };
    if (m && pw) {
      const px = pw.getContext('2d');
      // decode() は画面に出ていない間に止まることがある＝onload で待つ
      const im = new Image();
      im.onload = () => {
        if (!document.body.contains(pw)) return;
        const P = preparePhoto(im, m);
        painters.push((h, phase) => paintPhoto(px, P, h, phase));
        show(moving ? 0 : Number(hs.value)); // 動きが止められる場面（画面の外など）でも、まず写真を出す
        run();
      };
      im.onerror = () => { pw.replaceWith(Object.assign(document.createElement('p'), { className: 'src', textContent: '写真を読み込めませんでした。' })); run(); };
      im.src = `media/${m.photo}`;
      show(0);
    } else run();
  }
  const ev = document.getElementById('evac');
  if (ev) ev.onclick = () => showEvac(i);
}
function showEvac(i) {
  const msg = document.getElementById('evacMsg');
  msg.innerHTML = '<p class="src">道を探しています…</p>';
  setTimeout(() => {
    graph ??= buildGraph(D);
    const sc = state.sc, r = D.roads[i];
    let a = 0, b = 0; const m = Math.floor(r[5].length / 4) * 2;
    for (let j = 0; j <= m; j += 2) { a += r[5][j]; b += r[5][j + 1]; }
    const src = nearestNode(graph, lat0 + a / D.scale, lng0 + b / D.scale);
    const near = S.shelters.map((s) => [s, (s[1] - (lat0 + a / D.scale)) ** 2 + ((s[2] - (lng0 + b / D.scale)) * K) ** 2]).sort((x, y) => x[1] - y[1]).slice(0, 4).map(([s]) => s);
    const tnodes = near.map((s) => nearestNode(graph, s[1], s[2]));
    const W = { none: 1, under: 1.5, shallow: 4, deep: 40 };
    const res = safestPath(graph, D, src, tnodes, null, (x) => W[classify(x, sc)] ?? 1, (x) => classify(x, sc) === 'deep');
    if (!res) { msg.innerHTML = '<p class="src">道が見つかりませんでした。</p>'; return; }
    const shelter = near[tnodes.indexOf(res.target)];
    const deep = res.deepLen >= 10;
    state.route = { line: res.path.map((v) => graph.xy[v]), shelter, deep };
    draw();
    msg.innerHTML = `<p class="note">${deep ? `<b class="warn">この道も50cm以上浸水する所を約${Math.round(res.deepLen / 10) * 10}m通ります。浸水が始まってからは歩かないでください。</b><br>` : ''}
    ${shelter[0]}まで歩いて約${Math.round(res.len / 10) * 10}m。浸水が始まる前に動くための参考の道です。膝上まで浸水してから歩くのは危険です。<br>
    ${shelter[0]}は指定避難所です。急いで逃げる「指定緊急避難場所」とは区分が異なります。水害時に使えるかは区のハザードマップで確かめてください。</p>`;
  }, 30);
}
function showRoad(i) {
  state.quiz = { single: i, answered: false };
  draw();
  ask(i, '', (go, dep) => { state.quiz.answered = true; draw(); openPanel(answerHtml(i, go, dep)); bindAnswer(i); });
}

// ---------- クイズ（QUIZ_N 問） ----------
$('#quizBtn').onclick = () => (state.quiz?.list ? closePanel() : startQuiz());
// クイズの途中は想定を切り替えられない（途中経過を消さないため）
function lockSc(on) {
  document.querySelectorAll('.seg button').forEach((b) => { b.disabled = on; });
  // クイズ中は「クイズ 5問」を「やめる」に変える（最初からやり直すボタンに見えないように）
  const qb = $('#quizBtn'); qb.textContent = on ? 'クイズをやめる' : `クイズ ${QUIZ_N}問`; qb.className = on ? 'ghost' : 'primary';
  document.body.classList.toggle('quiz', on);
  // クイズ中は想定のボタンをやめて「想定：大雨」と文字で出す（押せそうに見えるボタンを残さない）
  const sn = $('#scNow'); if (sn) { sn.textContent = `想定：${SCENARIOS[state.sc].label}`; sn.hidden = !on; }
}
function startQuiz() {
  const fixed = (S?.spots ?? []).filter((p) => p.sc === state.sc).map((p) => p.road);
  // 1問目は実際の道の写真がある地点・写真のある地点は全部入れる・5問
  const list = fixed.length >= QUIZ_N ? pickSpots(fixed, (i) => !!mediaOf(i), (i) => classify(D.roads[i], state.sc)) : pickQuiz(D.roads, state.sc).slice(0, QUIZ_N);
  state.quiz = { list, n: 0, okG: 0, okD: 0, answered: false, log: [] };
  lockSc(true);
  askQuiz();
}
function askQuiz() {
  const q = state.quiz, i = q.list[q.n];
  q.answered = false; state.sel = i; state.route = null;
  requestAnimationFrame(() => requestAnimationFrame(() => { centerOn(i, 0.6); draw(); }));
  ask(i, `<p class="score"><span>${q.n + 1} / ${q.list.length}</span></p>`, (go, dep) => {
    const r = D.roads[i], okG = isRightGo(r, state.sc, go), okD = isRightDepth(r, state.sc, dep), safe = goResult(r, state.sc, go) === 'safe';
    if (okG) q.okG++; if (okD) q.okD++;
    q.log.push({ i, go, dep, okG, okD, safe });
    q.answered = true; draw();
    const last = q.n + 1 >= q.list.length;
    const nx = `<div class="next"><button class="primary wide" id="nx">${last ? '結果を見る' : '次の問題'}</button></div>`;
    openPanel(`<p class="score"><span>${q.n + 1} / ${q.list.length}</span><span>判断 ${q.okG}/${q.n + 1}・深さ ${q.okD}/${q.n + 1}</span></p>` + answerHtml(i, go, dep, nx));
    bindAnswer(i);
    $('#nx').onclick = () => { if (last) result(); else { q.n++; askQuiz(); } };
  });
}
function result() {
  const q = state.quiz;
  state.quiz = null; state.sel = -1; lockSc(false); fit(); draw();
  const mk = (ok) => `<b class="${ok ? 'okc' : 'ngc'}">${ok ? '○' : '×'}</b>`;
  const rows = q.log.map(({ i, go, dep, okG, okD, safe }) => { const r = D.roads[i], d = depthOf(r, state.sc); return `<tr><th>${roadName(r)}</th><td>${safe ? '<b class="okc">△</b>' : mk(okG)}</td><td>${mk(okD)}</td><td>${badge(d)}</td></tr>`; }).join('');
  openPanel(`<h2 tabindex="-1">判断 ${q.okG} / ${q.list.length}　深さ ${q.okD} / ${q.list.length}</h2>
  <table class="review"><thead><tr><th></th><th>判断</th><th>深さ</th><th>想定</th></tr></thead><tbody>${rows}</tbody></table>
  ${q.log.some((x) => x.safe) ? '<p class="src">△＝浸水しない道で「通らない」。慎重な判断として正解に数えています</p>' : ''}
  <p>冠水した道には車で入らないのが基本です。30cm以上で車は走るのが難しくなり、50cm以上で浮きます。</p>
  ${srcHtml('tebiki')}
  <div class="next"><button class="primary" id="again">もう一度</button><button class="ghost" id="other">${SCENARIOS[nextSc()].label}で解く</button></div>
  <div class="next"><button class="ghost" id="toMap">地図でほかの道を調べる</button><button class="ghost" id="share">結果を共有</button><span class="src" id="shareMsg" role="status"></span></div>`);
  $('#again').onclick = startQuiz;
  // 地図で好きな道を押して調べられることを、終わった所で渡す
  $('#toMap').onclick = closePanel;
  // 共有: 端末の共有シートか、文と URL のコピーだけ。サーバーには何も送らない
  $('#share').onclick = async () => {
    const text = `この道、通れる？　${SCENARIOS[state.sc].when}の江東区の道、${q.list.length}問で 判断 ${q.okG}/${q.list.length}・深さ ${q.okD}/${q.list.length} でした。水深30cmで車は走れる？`;
    const url = location.origin + location.pathname, msg = $('#shareMsg');
    try {
      if (navigator.share) { await navigator.share({ title: 'この道、通れる？', text, url }); return; }
      await navigator.clipboard.writeText(`${text}\n${url}`); msg.textContent = 'コピーしました';
    } catch (e) {
      if (e?.name === 'AbortError') return;
      // クリップボードの許可が無いブラウザ向けの古い方法。それも駄目なら、選択した状態で見せて手でコピーしてもらう
      const ta = Object.assign(document.createElement('textarea'), { value: `${text}\n${url}`, readOnly: true, rows: 4, className: 'sharebox' });
      msg.replaceWith(ta); ta.select();
      let ok = false; try { ok = document.execCommand('copy'); } catch {}
      if (ok) ta.replaceWith(Object.assign(document.createElement('span'), { className: 'src', textContent: 'コピーしました' }));
    }
  };
  $('#other').onclick = () => { setSc(nextSc()); startQuiz(); };
}
function nextSc() { const ks = Object.keys(SCENARIOS); return ks[(ks.indexOf(state.sc) + 1) % ks.length]; }

// ---------- 想定の切り替え ----------
// 最初の画面の案内。想定を替えたら1行目だけ合わせる
const HINT_DAY = { rain: '大雨の日', fld: '川があふれた日', htd: '高潮の日' };
function setHint() { const h = $('#hint b'); if (h) h.textContent = `${HINT_DAY[state.sc] ?? '大雨の日'}、車でこの道を通れる？`; }
function setSc(sc) {
  state.sc = sc; setHint();
  document.querySelectorAll('.seg button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.sc === sc)));
  if (state.quiz?.single !== undefined && !state.quiz.answered) showRoad(state.quiz.single);
  else if (state.quiz?.single !== undefined) { openPanel(answerHtml(state.quiz.single, null, null)); bindAnswer(state.quiz.single); }
  draw();
}
document.querySelectorAll('.seg button').forEach((b) => (b.onclick = () => setSc(b.dataset.sc)));
// ボタンの強調を、起動時の想定に合わせる
document.querySelectorAll('.seg button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.sc === state.sc)));
setHint();

addEventListener('resize', resize);
fit(); resize();

// 街の写真の画面（street.html）から来た時: #a=想定-区間-通る(0)/通らない(1)-深さ(0〜3) で答えの画面を出す
const m = location.hash.match(/^#a=(fld|htd|rain)-(\d+)-([01])-([0-3])$/);
if (m && D.roads[Number(m[2])]) {
  const i = Number(m[2]);
  setSc(m[1]);
  state.sel = i; state.quiz = { single: i, answered: true };
  openPanel(`<p class="score">${SCENARIOS[m[1]].when}のさっきの道</p>` + answerHtml(i, Number(m[3]), Number(m[4]), `<div class="next"><a class="primary" style="text-decoration:none" href="street.html?sc=${m[1]}">ストリートビューで次の問題</a></div>`));
  bindAnswer(i);
  requestAnimationFrame(() => requestAnimationFrame(() => { centerOn(i, 0.6); draw(); }));
  history.replaceState(null, '', location.pathname);
} else {
  // 初めて開いた時は、説明を読ませる代わりに1問目から始める（同じタブでは1回だけ）
  let seen = false;
  try { seen = sessionStorage.getItem('fs-seen') === '1'; sessionStorage.setItem('fs-seen', '1'); } catch {}
  if (!seen && S) startQuiz();
}
