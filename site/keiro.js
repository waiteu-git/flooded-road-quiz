import { SCENARIOS, SOURCES } from './quiz.mjs';
import { loadGround } from './hints.mjs';
import { addLinks, buildCarGraph, nearest, carPath, depthGrid, samplePath, rangeOf, kindAt, summarize, byRoad, pointAt, distText as distRaw, searchPlaces } from './path.mjs';
import { drawScene, scaleFor } from './scene.mjs';
import { prepare, paint } from './photo-water.mjs';

const $ = (s) => document.querySelector(s);
const cv = $('#cv'), ctx = cv.getContext('2d');
const SC = ['rain', 'fld', 'htd'];
const [D0, B, A0] = await Promise.all([
  fetch('data/roads.json').then((r) => r.json()),
  fetch('data/base.json').then((r) => r.json()),
  fetch('data/road-aux.json').then((r) => r.json()),
]);
// 実際の道の写真。media/ は配布の時に入れた時だけある
const [PH5, SPOTS] = await Promise.all([fetch('media/index.json').then((r) => (r.ok ? r.json() : [])).catch(() => []), fetch('data/spots.json').then((r) => r.json()).then((x) => x.spots)]);
const [D, A] = addLinks(D0, A0), g = buildCarGraph(D, A);
const st = { from: null, to: null, via: [], path: null, S: null, sc: 'rain', shown: false, fresh: false, m: 0, playing: false, note: '', near: false, plan: null };
let view = { s: 1, tx: 0, ty: 0 };
const dark = matchMedia('(prefers-color-scheme: dark)'), calm = matchMedia('(prefers-reduced-motion: reduce)');
const FONT = getComputedStyle(document.body).fontFamily;

// ---------- 升目の画像（深さ・地面の高さ） ----------
const R = B.rain10;
function pixels(file) {
  return new Promise((ok, ng) => {
    const im = new Image();
    im.onload = () => { const c = document.createElement('canvas'); c.width = R.w; c.height = R.h; const x = c.getContext('2d'); x.drawImage(im, 0, 0); ok(x.getImageData(0, 0, R.w, R.h).data); };
    im.onerror = () => ng(new Error(file)); im.src = `data/${file}`;
  });
}
const [rainD, floodD, ground] = await Promise.all([pixels(R.file), pixels('flood10.png'), loadGround(B)]);
const depthAt = depthGrid(R, (i, j) => rainD[(j * R.w + i) * 4], (i, j) => floodD[(j * R.w + i) * 4]);

// ---------- 地図 ----------
const [lat0, lng0] = D.origin, K = Math.cos((((D.bbox[0] + D.bbox[2]) / 2) * Math.PI) / 180);
const toW = (la, ln) => [(ln - lng0) * 111320 * K, -(la - lat0) * 110540];
const toLL = (x, y) => [lat0 - y / 110540, lng0 + x / (111320 * K)];
const trace = (p, list, close) => { list.forEach(([x, y], j) => (j ? p.lineTo(x, y) : p.moveTo(x, y))); if (close) p.closePath(); };
const unpack = (arr, o, sc) => { const out = []; let a = 0, b = 0; for (let i = 0; i < arr.length; i += 2) { a += arr[i]; b += arr[i + 1]; out.push(toW(o[0] + a / sc, o[1] + b / sc)); } return out; };
const area = (list, close) => { const p = new Path2D(); for (const a of list) trace(p, unpack(a, B.origin, B.scale), close); return p; };
const base = { water: area(B.areas.water, true), green: area(B.areas.green, true) };
const roadP = Array.from({ length: 6 }, () => new Path2D());
for (const r of D.roads) trace(roadP[r[1]], unpack(r[5], D.origin, D.scale), false);
const borderP = new Path2D(); for (const ring of D.border) trace(borderP, ring.map(([a, b]) => toW(a, b)), true);
const W0 = toW(D.bbox[2], D.bbox[1]), W1 = toW(D.bbox[0], D.bbox[3]);
const dprOf = () => devicePixelRatio || 1;
const MAP = { light: { land: '#eef0f0', water: '#d3dade', green: '#e2e7e0', road: '#fff', edge: '#a3a3a3', ink: '#171717', sub: '#525252' }, dark: { land: '#1f2326', water: '#111517', green: '#232a25', road: '#3a4045', edge: '#737373', ink: '#fafafa', sub: '#b5b5b5' } };
const CAR_RED = '#c8102e';
const deepAt = (x, sc) => { const k = kindAt(x, sc); return k === 'hard' || k === 'wet' ? rangeOf(x.v[sc], sc) : null; };
const mud = (d) => (d.hi >= 2 ? '#5f4c2e' : d.lo >= 0.3 ? '#8a7350' : '#c4ae88');
function lineOf(from, to) {
  const out = [pointAt(st.path, from)];
  for (const s of st.path.steps) if (s.at > from && s.at < to) out.push(s.from);
  out.push(pointAt(st.path, to));
  return out.map(([a, b]) => toW(a, b));
}
const boxOf = (p) => [[Math.min(...p.map((x) => x[0])), Math.min(...p.map((x) => x[1]))], [Math.max(...p.map((x) => x[0])), Math.max(...p.map((x) => x[1]))]];
function fitTo([a, b], [t, r, bo, l]) {
  const q = cv.getBoundingClientRect(), w = q.width - l - r, h = q.height - t - bo;
  view.s = Math.min(3, w / Math.max(200, b[0] - a[0]), h / Math.max(200, b[1] - a[1]));
  view.tx = l + w / 2 - ((a[0] + b[0]) / 2) * view.s; view.ty = t + h / 2 - ((a[1] + b[1]) / 2) * view.s;
}
function fit() {
  if (!st.path) return fitTo([[W0[0], W0[1]], [W1[0], W1[1]]], [8, 8, 8, 8]);
  if (st.shown && st.near) { const [x, y] = toW(...pointAt(st.path, st.m)), r = cv.getBoundingClientRect(); view = { s: 0.42, tx: r.width / 2 - x * 0.42, ty: r.height / 2 - y * 0.42 }; return; }
  fitTo(boxOf(lineOf(0, st.path.len)), st.shown ? [26, 94, 26, 94] : [44, 76, 36, 44]);
}
// 深さが同じ所をまとめる [{ a, b, d }]
function runs(sc) {
  const out = [];
  for (const x of st.S.list) { const d = deepAt(x, sc), a = x.m - st.S.step / 2, l = out.at(-1); if (l && l.d?.label === d?.label) l.b = a + st.S.step; else out.push({ a, b: a + st.S.step, d }); }
  return out;
}
function draw() {
  const dpr = dprOf(), s = view.s, C = MAP[dark.matches ? 'dark' : 'light'], W = cv.width / dpr, H = cv.height / dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.fillStyle = C.land; ctx.fillRect(0, 0, W, H);
  ctx.setTransform(dpr * s, 0, 0, dpr * s, dpr * view.tx, dpr * view.ty);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.fillStyle = C.water; ctx.fill(base.water); ctx.fillStyle = C.green; ctx.fill(base.green);
  if (!st.shown) { ctx.strokeStyle = C.edge; ctx.lineWidth = 1.2 / s; ctx.setLineDash([6 / s, 4 / s]); ctx.stroke(borderP); ctx.setLineDash([]); }
  const z = Math.max(0.7, Math.min(3, s * 8)), w = [4.4, 3.6, 2.4, 1.4, 1, 1.6];
  ctx.strokeStyle = C.road;
  for (const c of [4, 3, 5, 2, 1, 0]) { if (s < 0.1 && c >= 3 && c !== 5) continue; ctx.lineWidth = (w[c] * z) / s; ctx.stroke(roadP[c]); }
  const scr = ([la, ln]) => { const [x, y] = toW(la, ln); return [x * s + view.tx, y * s + view.ty]; };
  if (st.path) {
    const line = (a, b) => { const q = new Path2D(); trace(q, lineOf(a, b), false); return q; };
    if (st.shown) { ctx.lineCap = 'butt'; for (const r of runs(st.sc).filter((r) => r.d).sort((a, b) => a.d.hi - b.d.hi)) { ctx.strokeStyle = mud(r.d); ctx.lineWidth = Math.min(26, 5 + r.d.hi * 8) / s; ctx.stroke(line(r.a, r.b)); } ctx.lineCap = 'round'; }
    const p = line(0, st.path.len); ctx.strokeStyle = C.land; ctx.lineWidth = (st.shown ? 5 : 8) / s; ctx.stroke(p); ctx.strokeStyle = C.ink; ctx.lineWidth = (st.shown ? 3 : 5) / s; ctx.stroke(p);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const text = (t, x, y, f, al, col) => { ctx.font = f; ctx.textAlign = al; ctx.lineWidth = 4; ctx.strokeStyle = C.land; ctx.strokeText(t, x, y); ctx.fillStyle = col; ctx.fillText(t, x, y); };
  const used = st.shown ? [[W - 140, H - 46, W, H]] : [[W - 60, 0, W, 112]];  // 字と印とボタンが占めた所 [x0, y0, x1, y1]
  const hit = (r) => used.some((u) => r[0] < u[2] && r[2] > u[0] && r[1] < u[3] && r[3] > u[1]);
  const dot = (p) => { const [x, y] = scr(p); ctx.beginPath(); ctx.arc(x, y, 6, 0, 7); ctx.fillStyle = C.land; ctx.fill(); ctx.strokeStyle = C.ink; ctx.lineWidth = 3.5; ctx.stroke(); used.push([x - 9, y - 9, x + 9, y + 9]); return [x, y]; };
  // 経路の線を避けて字を置く。候補の中で、重なりが一番少ない所を選ぶ
  const track = st.path ? Array.from({ length: 80 }, (_, i) => scr(pointAt(st.path, (st.path.len * (i + 0.5)) / 80))) : [];
  function put(x, y, rows, reach) {
    ctx.font = `700 ${rows[0][1]}px ${FONT}`; const wd = Math.max(...rows.map(([t, z, b]) => { ctx.font = `${b} ${z}px ${FONT}`; return ctx.measureText(t).width; })), ht = rows.reduce((a, r) => a + r[1] * 1.3, 0);
    let best = null;
    for (const d of reach) for (const [ax, ay] of [[1, 0], [-1, 0], [1, -1], [-1, -1], [1, 1], [-1, 1], [0, -1], [0, 1]]) {
      const px = x + ax * d, py = y + ay * d * (ax ? 0.8 : 1), x0 = ax > 0 ? px : ax < 0 ? px - wd : px - wd / 2, y0 = ay > 0 ? py : ay < 0 ? py - ht : py - ht / 2, r = [x0 - 3, y0 - 2, x0 + wd + 3, y0 + ht + 2];
      if (r[0] < 4 || r[1] < 2 || r[2] > W - 4 || r[3] > H - 2) continue;
      const cost = (hit(r) ? 999 : 0) + track.filter(([a, b]) => a > r[0] - 6 && a < r[2] + 6 && b > r[1] - 6 && b < r[3] + 6).length * 6 + d * 0.12;
      if (!best || cost < best.cost) best = { cost, x0, y0, r, px, py, d };
    }
    if (!best || hit(best.r)) return; // ほかの字と重なる時だけ置かない（経路の線に少しかかるのは、縁取りで読める）
    if (reach[0] > 14) { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(best.px, best.py); ctx.strokeStyle = C.ink; ctx.lineWidth = 1.2; ctx.stroke(); }
    let yy = best.y0; for (const [t, z, b, col] of rows) { text(t, best.x0, yy + z, `${b} ${z}px ${FONT}`, 'left', col ?? C.ink); yy += z * 1.3; }
    used.push(best.r);
  }
  const short = (p) => (p.name === '地図で選んだ所' ? '' : p.name.replace(/駅$/, ''));
  for (const v of st.via) { const [x, y] = scr(v.at); ctx.beginPath(); ctx.arc(x, y, 5, 0, 7); ctx.fillStyle = C.ink; ctx.fill(); }
  const F = st.from && dot(st.from.at), T = st.to && dot(st.to.at);
  // 大事な順に置く: 30cm 以上になる所 → 出発・到着 → 浸水が始まる所
  const S0 = st.path && st.shown && !st.near ? st.sum[st.sc] : null, a0 = S0?.wetFirst, b0 = S0?.first;
  const mark = (x, t) => put(...scr(pointAt(st.path, x.m)), [[x.m < 60 ? '出発地点' : `出発から${distText(x.m)}`, 16, 700], [t, 14, 400]], [22, 34, 48, 64]);
  if (b0) mark(b0, '30cm以上になる');
  if (F) put(...F, [[`出発 ${short(st.from)}`.trim(), 14, 700]], [12, 13, 24]);
  if (T) put(...T, [[`到着 ${short(st.to)}`.trim(), 14, 700]], [12, 13, 24]);
  if (a0 && !(b0 && b0.m - a0.m < 50)) mark(a0, '浸水が始まる');
  const far = (x, y) => x < 10 || y < 14 || x > W - 10 || y > H - 8;
  if (s > 0.045 || !st.shown) for (const [t, la, ln] of D.stations) {
    const [x, y] = scr([la, ln]); if (far(x, y)) continue; const n = t.replace(/駅$/, ''); ctx.font = `400 14px ${FONT}`; const tw = ctx.measureText(n).width, r = [x - 4, y - 9, x + tw + 10, y + 9];
    if (r[2] > W || hit(r) || track.some(([a, b]) => a > r[0] - 4 && a < r[2] + 2 && b > r[1] - 4 && b < r[3] + 4)) continue;
    ctx.fillStyle = C.sub; ctx.fillRect(x - 2.5, y - 2.5, 5, 5); text(n, x + 6, y + 5, `400 14px ${FONT}`, 'left', C.sub); used.push(r);
  }
  if (!st.shown && s > 0.2) for (const [t, la, ln] of B.towns) { const [x, y] = scr([la, ln]); if (far(x, y)) continue; ctx.font = `400 14px ${FONT}`; const tw = ctx.measureText(t).width / 2, r = [x - tw, y - 9, x + tw, y + 9]; if (hit(r)) continue; text(t, x, y + 5, `400 14px ${FONT}`, 'center', C.sub); used.push(r); }
  if (st.shown && st.path) { const [x, y] = scr(pointAt(st.path, st.m)); ctx.beginPath(); ctx.arc(x, y, 9, 0, 7); ctx.fillStyle = CAR_RED; ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5; ctx.stroke(); }
}
let raf = 0; const redraw = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; draw(); }); };
function resize() { const r = cv.getBoundingClientRect(), d = dprOf(); cv.width = Math.round(r.width * d); cv.height = Math.round(r.height * d); }

// 操作（ドラッグ・ピンチ・ホイール）
const pts = new Map(); let moved = 0, last = null;
function zoomAt(x, y, f) { const n = Math.max(0.02, Math.min(20, view.s * f)); f = n / view.s; view.tx = x - (x - view.tx) * f; view.ty = y - (y - view.ty) * f; view.s = n; }
// 結果の画面の地図は動かさず、押した所へ車を進める（ページを送る指とぶつからないように）
cv.addEventListener('pointerdown', (e) => { if (st.shown) return; cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.offsetX, e.offsetY]); if (pts.size === 1) moved = 0; last = null; $('#pickbox').hidden = true; });
cv.addEventListener('pointermove', (e) => {
  const p = pts.get(e.pointerId); if (!p) return;
  pts.set(e.pointerId, [e.offsetX, e.offsetY]);
  if (pts.size === 1) { moved += Math.abs(e.offsetX - p[0]) + Math.abs(e.offsetY - p[1]); view.tx += e.offsetX - p[0]; view.ty += e.offsetY - p[1]; }
  else { const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; if (last) { zoomAt(c[0], c[1], d / last.d); view.tx += c[0] - last.c[0]; view.ty += c[1] - last.c[1]; } last = { d, c }; moved = 99; }
  redraw();
});
cv.addEventListener('pointerup', (e) => { if (pts.size === 1 && moved < 6) tapMap(e.offsetX, e.offsetY); pts.delete(e.pointerId); last = null; });
cv.addEventListener('pointercancel', (e) => { pts.delete(e.pointerId); last = null; });
cv.addEventListener('wheel', (e) => { if (st.shown) return; e.preventDefault(); const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY; zoomAt(e.offsetX, e.offsetY, Math.exp(-dy * (e.ctrlKey ? 0.012 : 0.0022))); redraw(); }, { passive: false });
const mid = (f) => { const r = cv.getBoundingClientRect(); zoomAt(r.width / 2, r.height / 2, f); draw(); };
cv.addEventListener('click', (e) => {
  if (!st.shown) return; const [x, y] = [(e.offsetX - view.tx) / view.s, (e.offsetY - view.ty) / view.s]; let b = Infinity, m = 0;
  for (const q of st.S.list) { const [a, c] = toW(...q.p), d = (a - x) ** 2 + (c - y) ** 2; if (d < b) { b = d; m = q.m; } }
  if (Math.sqrt(b) * view.s < 40) { stop(); go(m); }
});
$('#near').onclick = () => { st.near = !st.near; $('#near').setAttribute('aria-pressed', st.near); $('#near').textContent = st.near ? '経路全体' : '見ている所を拡大'; fit(); draw(); };
$('#zin').onclick = () => mid(1.6); $('#zout').onclick = () => mid(1 / 1.6);
function tapMap(x, y) {
  const [la, ln] = toLL((x - view.tx) / view.s, (y - view.ty) / view.s), n = nearest(g, la, ln), box = $('#pickbox');
  if (n.dist > 300) return;
  const at = g.xy[n.node], p = { name: '地図で選んだ所', at, node: n.node };
  const use = (label, fn) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.onclick = () => { box.hidden = true; fn(); }; return b; };
  box.replaceChildren(use('ここから出発', () => { st.from = p; change(); }), use('ここに到着', () => { st.to = p; change(); }), ...(st.from && st.to ? [use('ここを通る', () => { addVia(p); change(null, true); })] : []));
  box.hidden = false;
  const r = cv.getBoundingClientRect(); box.style.left = `${Math.max(8, Math.min(r.width - box.offsetWidth - 8, x + 8))}px`; box.style.top = `${Math.max(8, Math.min(r.height - box.offsetHeight - 8, y + 8))}px`;
}
// 通る所は、今の経路に沿った順に並べる
function addVia(p) {
  const along = (q) => { let b = Infinity, m = 0; for (const s of st.path?.steps ?? []) { const d = (s.from[0] - q[0]) ** 2 + ((s.from[1] - q[1]) * g.K) ** 2; if (d < b) { b = d; m = s.at; } } return m; };
  st.via = [...st.via, p].map((v) => [along(v.at), v]).sort((a, b) => a[0] - b[0]).map(([, v]) => v).slice(0, 5);
}

// ---------- 場所を選ぶ ----------
const longest = new Map();
D.roads.forEach((r) => { if (!r[0]) return; const p = unpack(r[5], D.origin, D.scale); let L = 0; for (let i = 1; i < p.length; i++) L += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); const o = longest.get(r[0]); if (!o || o.L < L) longest.set(r[0], { L, at: toLL(...p[p.length >> 1]) }); });
const KIND = ['駅', '町', '道'];
const LIST = [...D.stations.map(([name, a, b]) => ({ name, kind: 0, ll: [a, b] })), ...B.towns.map(([name, a, b]) => ({ name, kind: 1, ll: [a, b] })), ...[...longest].map(([n, o]) => ({ name: D.names[n], kind: 2, ll: o.at }))];
const place = (x) => { const n = nearest(g, ...x.ll); return { name: x.name, at: g.xy[n.node], node: n.node }; };
const byName = (n) => place(LIST.find((x) => x.name === n));
const EX = [['東大島駅', '東陽町駅'], ['南砂町駅', '門前仲町駅'], ['テレコムセンター駅', '新豊洲駅']];

// 画面の距離には「約」を付けない
const distText = (m) => distRaw(m).replace('約', '');
const esc = (t) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
// 画面は 2 つ: pick＝経路を選ぶ・result＝結果（横から見た図）。経路が決まったら、すぐ結果を出す（先に予想してもらうのはクイズだけ）
function step() {
  const now = st.shown ? 'result' : 'pick';
  document.body.dataset.step = now; $('#near').hidden = now !== 'result';
  const slot = $('#mapslot'); if (slot) slot.append($('#map')); else if ($('#map').parentElement !== $('main')) $('#form').after($('#map'));
}
function form() {
  const f = $('#form');
  if (st.path && !st.editing) {
    f.innerHTML = `<p class="route"><b>${esc(st.from.name)} → ${esc(st.to.name)}</b><button type="button" class="link" data-a="edit">経路を変える</button></p>`;
    f.querySelector('[data-a=edit]').onclick = () => { stop(); $('main').append($('#map')); st.shown = false; st.editing = true; st.near = false; show(); $('[data-a=done]').focus({ preventScroll: true }); };
    return;
  }
  const field = (id, label, v, btn) => `<div class="f"><label for="${id}">${label}</label><input id="${id}" role="combobox" aria-expanded="false" aria-controls="${id}-l" aria-autocomplete="list" placeholder="駅・町・道の名前" value="${v ? esc(v.name) : ''}" enterkeyhint="search">${btn}<ul class="sug" id="${id}-l" role="listbox" hidden></ul></div>`;
  f.innerHTML = `<p class="lead">ふだん車で通る経路を選ぶと、どこがどのくらい浸水する想定かが分かります。</p>` +
    field('from', '出発', st.from, '<button type="button" class="mini" data-a="swap" aria-label="出発と到着を入れ替える">⇅</button>') + field('to', '到着', st.to, '<span></span>') +
    st.via.map((v, i) => `<div class="f"><span class="k">通る所</span><span>${esc(v.name)}</span><button type="button" class="mini" data-v="${i}" aria-label="この通る所を消す">×</button></div>`).join('') +
    (st.note ? `<p class="err" role="alert">${st.note}</p>` : '') +
    (st.path ? '<button type="button" class="primary wide" data-a="done">この経路で調べる</button>' : `<div class="ex"><span>例</span>${EX.map(([a, b], i) => `<button type="button" class="link" data-e="${i}">${a.slice(0, -1)} → ${b.slice(0, -1)}</button>`).join('')}</div>`) +
    `<p class="small">${st.path ? '途中で通る所を足す時は、地図を押して「ここを通る」を選んでください。' : '地図を押しても選べます。'}選べるのは、地図に出ている区の中だけです。選んだ場所はどこにも送りません。</p>`;
  f.querySelector('[data-a=swap]').onclick = () => { [st.from, st.to] = [st.to, st.from]; st.via.reverse(); change(); };
  f.querySelector('[data-a=done]')?.addEventListener('click', reveal);
  f.querySelectorAll('[data-v]').forEach((b) => { b.onclick = () => { st.via.splice(Number(b.dataset.v), 1); change(null, true); }; });
  f.querySelectorAll('[data-e]').forEach((b) => { b.onclick = () => { const [x, y] = EX[b.dataset.e]; st.from = byName(x); st.to = byName(y); st.via = []; change(); }; });
  for (const id of ['from', 'to']) combo(f.querySelector(`#${id}`), (x) => { st[id] = place(x); st.via = []; change(id === 'from' && !st.to ? 'to' : null); });
}
function combo(inp, pick) {
  const ul = inp.parentElement.querySelector('.sug'); let L = [], k = -1;
  const close = () => { ul.hidden = true; inp.setAttribute('aria-expanded', 'false'); inp.removeAttribute('aria-activedescendant'); };
  const mark = () => { [...ul.children].forEach((li, i) => li.setAttribute('aria-selected', i === k)); if (k >= 0) { inp.setAttribute('aria-activedescendant', `${inp.id}-${k}`); ul.children[k]?.scrollIntoView({ block: 'nearest' }); } };
  const show = () => {
    L = searchPlaces(LIST, inp.value, 8); k = L.length ? 0 : -1;
    if (!inp.value.trim()) return close();
    ul.innerHTML = L.length ? L.map((x, i) => `<li role="option" id="${inp.id}-${i}">${esc(x.name)}<small>${KIND[x.kind]}</small></li>`).join('') : '<li class="none">見つかりません。地図に出ている区の中から選んでください。</li>';
    ul.hidden = false; inp.setAttribute('aria-expanded', 'true'); mark();
    [...ul.querySelectorAll('[role=option]')].forEach((li, i) => { li.onpointerdown = (e) => { e.preventDefault(); pick(L[i]); }; });
  };
  inp.oninput = show; inp.onfocus = () => inp.select(); inp.onblur = () => setTimeout(close, 120);
  inp.onkeydown = (e) => {
    if (e.isComposing) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { if (ul.hidden) return show(); e.preventDefault(); k = (k + (e.key === 'ArrowDown' ? 1 : L.length - 1)) % Math.max(1, L.length); mark(); }
    else if (e.key === 'Enter') { e.preventDefault(); if (!ul.hidden && L[k]) pick(L[k]); }
    else if (e.key === 'Escape') close();
  };
}
$('#form').onsubmit = (e) => e.preventDefault();

// 画面を作り直す。順番＝欄 → 中身 → 地図の置き場所と大きさ → 地図
function show() { form(); out(); step(); resize(); fit(); draw(); if (st.shown) { sizeStage(); go(st.m); playLabel(); } scrollTo(0, 0); }
// 開いた時の車の位置＝見出しで言っている所（30cm 以上になる所。なければ浸水が始まる所）。出発地点だと「浸水の想定なし」が答えに見える
const answerAt = () => (st.sum[st.sc].first ?? st.sum[st.sc].wetFirst)?.m ?? 0;
function reveal() { st.editing = false; st.shown = true; st.sc = 'rain'; st.fresh = true; st.m = answerAt(); water.lo = water.hi = 0; show(); $('#head').focus({ preventScroll: true }); }
// 初めて選んだ時はすぐ結果へ。「経路を変える」で直している間は、続けて直せるようにとどまる
function change(focus, keep = st.editing) {
  stop(); st.shown = false; st.editing = Boolean(keep); st.plan = null; st.near = false; st.m = 0; st.path = null; st.S = null; st.note = '';
  if (st.from && st.to) {
    if (st.from.node === st.to.node) st.note = '出発と到着が同じ所です。別の場所を選んでください。';
    else {
      st.path = carPath(g, D, [st.from.node, ...st.via.map((v) => v.node), st.to.node]);
      if (!st.path) st.note = '出発と到着が近すぎます。もう少し離れた場所を選んでください。';
      else { st.S = samplePath(st.path, D, A, depthAt, ground?.at); st.sum = Object.fromEntries(SC.map((sc) => [sc, summarize(st.S, sc)])); }
    }
  }
  if (st.path && !keep) return reveal();
  show(); $(focus ? `#${focus}` : '[data-a=done]')?.focus({ preventScroll: true });
}

// ---------- 結果 ----------
const share = (sc) => st.sum[sc].hard / st.path.len;
function out() {
  const o = $('#out');
  if ($('#map').parentElement !== $('main')) $('main').append($('#map')); // 中身を消す前に地図を外へ出す
  if (!st.path || st.editing) { o.innerHTML = ''; return; }
  if (st.shown) result();
}
function headline() {
  const s = st.sum[st.sc], when = SCENARIOS[st.sc].when, a = s.first, w = s.wetFirst, on = (x) => `${distText(x.m)}先${x.name ? `の<span class="nw">${esc(x.name)}</span>` : ''}`;
  if (a && a.m < 60) return `${when}は、出発地点から30cm以上浸水する想定です`;
  if (a && a.m - w.m < 50) return `${when}は、出発から${on(a)}で30cm以上の浸水が始まる想定です`;
  if (a) return `${when}は、${w.m < 60 ? '出発地点から浸水し' : `出発から${distText(w.m)}先で浸水が始まり`}、${distText(a.m)}先で30cm以上になる想定です`;
  if (w) return `${when}は、${distText(s.wet)}が浸水する想定です。${st.sc === 'rain' ? '30cm以上になる所はありません' : '30cm以上になるかは、データでは分かりません'}`;
  return `${when}、この経路に浸水の想定はありません`;
}
const PLAN = ['出かけない', '時間をずらす', '別の経路も考える', '電車やバスで行く', 'まだ決められない'];
// 経路が撮った道の上を通る時だけ、その写真を出す（同じ名前の道・30m 以内）。いくつかあれば一番深い所
function photoOf(sc) {
  let best = null;
  for (const m of PH5) {
    const p = SPOTS.find((x) => x.road === m.road); if (!p || best?.m.road === m.road) continue;
    const [px, py] = toW(p.lat, p.lng); let x = null, b = 30;
    for (const q of st.S.list) { if (q.name !== p.name) continue; const [a, c] = toW(...q.p), d = Math.hypot(a - px, c - py); if (d < b) { b = d; x = q; } }
    const d = x && deepAt(x, sc); if (d && (!best || d.hi > best.d.hi)) best = { m, x, d };
  }
  return best;
}
const ready = new Map();
function photo() {
  const o = $('#pw'), f = photoOf(st.sc); if (!o || !f) return;
  const c = o.getContext('2d'), rg = $('#lv'), show = () => { const P = ready.get(f.m.photo); if (P) paint(c, P, Number(rg.value)); $('#lvt').textContent = Number(rg.value) < 0.05 ? 'ふだん' : `${Number(rg.value) < 1 ? Math.round(rg.value * 100) + 'cm' : Number(rg.value).toFixed(1) + 'm'}`; };
  rg.oninput = show; show(); if (ready.has(f.m.photo)) return;
  const im = new Image(); im.onload = () => { ready.set(f.m.photo, prepare(im, f.m)); if (o.isConnected) show(); }; im.onerror = () => $('#photo')?.remove(); im.src = `media/${f.m.photo}`;
}
function photoHtml() {
  const f = photoOf(st.sc); if (!f) return '';
  const top = Math.min(5, f.d.hi), mid = Math.round(((f.d.lo + top) / 2) * 20) / 20;
  return `<section id="photo"><h3>経路の途中で撮った${esc(f.x.name)}の写真を、${SCENARIOS[st.sc].when}の水位で見る</h3><canvas id="pw" width="${f.m.W}" height="${f.m.H}" role="img" aria-label="${esc(f.x.name)}を走った時の写真に、想定の水位を重ねた絵"></canvas>
    <label class="lv"><span>水位 <b id="lvt"></b></span><input type="range" id="lv" min="0" max="${top}" step="0.05" value="${mid}"><span class="ends"><span>ふだん</span><span>想定 ${label(f.d)}</span></span></label>
    <p class="small">実際に走った時の写真に、想定の深さの水を描き足した参考の絵です（位置と高さは粗い）。顔と車のナンバーはぼかしています。</p></section>`;
}
function result() {
  if ($('#map').parentElement !== $('main')) $('main').append($('#map'));
  const o = $('#out'), Z = byRoad(st.S, st.sc), under = st.S.list.some((x) => x.under);
  o.innerHTML = `<div class="tabs" role="group" aria-label="想定の種類">${SC.map((sc) => `<button type="button" data-sc="${sc}" aria-pressed="${sc === st.sc}">${SCENARIOS[sc].label}</button>`).join('')}</div>
    <div class="say"><h2 id="head" tabindex="-1">${headline()}</h2><p class="small">${st.sum[st.sc].wetFirst ? '30cmは、車が走れなくなるおそれがある深さです。それより浅くても、冠水した道には入らないでください。' : '想定にない所でも、冠水することはあります。冠水した道には入らないでください。'}</p></div>
    <div id="stage"><div id="mapslot"></div><canvas id="scene" aria-hidden="true"></canvas>
      <p class="what">最大規模の${{ rain: '大雨', fld: '氾濫', htd: '高潮' }[st.sc]}の想定で、予報ではありません。</p>
      <div class="now"><p id="stt"><b id="dp"></b><span id="mean"></span></p><button type="button" class="primary" id="play"></button></div>
      <div class="ride"><canvas id="prof" role="img" aria-label="経路の断面図。地面の高さと、想定の水の深さ"></canvas>
        <input type="range" id="rng" min="0" max="${Math.round(st.path.len)}" step="5" value="${Math.round(st.m)}" aria-label="経路の上の車の位置">
        <p class="ends"><span>出発</span><span id="wn"></span><span>到着</span></p></div></div>
    <div class="read">
    <p class="small">いつもの経路と違う時は、「経路を変える」を押してから、通る所を地図で選んでください。</p>
    ${photoHtml()}
    <h3>30cm以上浸水する想定の長さ</h3><div class="cmp3">${SC.map((sc) => `<span>${SCENARIOS[sc].label}</span><div aria-hidden="true"><i style="width:${(share(sc) * 100).toFixed(1)}%"></i></div><b>${st.sum[sc].hard ? distText(st.sum[sc].hard) : 'なし'}</b>`).join('')}</div><p class="small">経路全体は${distText(st.path.len)}です。</p>
    ${Z.length ? `<h3>${SCENARIOS[st.sc].when}に浸水する想定の道</h3><ul class="spots">${Z.map((z, i) => `<li><button type="button" data-z="${i}"><span>${esc(z.name || '名前のない道')}</span><b>最大 ${label(rangeOf(z.max.v[st.sc], st.sc))}</b><small>${z.hard ? `30cm以上の所 ${distText(z.hard)}` : `浸水する所 ${distText(z.wet)}`}</small></button></li>`).join('')}</ul>` : ''}
    <h3 id="planq">大雨の日にこの経路が使えなかったら、どうしますか</h3>
    <div class="plan" role="radiogroup" aria-labelledby="planq">${PLAN.map((t, i) => `<label><input type="radio" name="plan" value="${i}"${st.plan === i ? ' checked' : ''}>${t}</label>`).join('')}</div>
    <p id="pa" aria-live="polite"></p>
    <div class="acts"><button type="button" class="ghost" id="share">結果を共有</button><a class="ghost" href="./">クイズに挑戦</a></div>
    ${notes(st.sum[st.sc], under)}</div>`;
  o.querySelectorAll('[data-sc]').forEach((b) => { b.onclick = () => { const fresh = st.fresh; stop(); st.sc = b.dataset.sc; if (fresh) { st.fresh = true; st.m = answerAt(); } const y = scrollY; result(); step(); resize(); fit(); draw(); sizeStage(); go(st.m); playLabel(); scrollTo(0, y); o.querySelector(`[data-sc=${st.sc}]`).focus({ preventScroll: true }); }; });
  o.querySelectorAll('[data-z]').forEach((b) => { b.onclick = () => { stop(); go(Z[b.dataset.z].max.m); toStage(); }; });
  $('#rng').oninput = (e) => { stop(); go(Number(e.target.value)); };
  $('#play').onclick = () => (st.playing ? stop() : play());
  const pf = $('#prof'), at = (e) => { const r = pf.getBoundingClientRect(); stop(); go(Math.max(0, Math.min(1, (e.clientX - r.left - PAD) / (r.width - PAD * 2))) * st.path.len); };
  pf.onpointerdown = (e) => { pf.setPointerCapture(e.pointerId); at(e); }; pf.onpointermove = (e) => { if (e.buttons) at(e); };
  o.querySelectorAll('[name=plan]').forEach((r) => { r.onchange = () => { st.plan = Number(r.value); planSay(); }; });
  planSay(); photo(); $('#share').onclick = shareIt;
}
function planSay() {
  const p = $('#pa'); p.innerHTML = ''; if (st.plan !== 2) return;
  p.innerHTML = '<button type="button" class="link">別の経路を調べる</button>'; p.firstChild.onclick = () => $('[data-a=edit]').click();
}
function notes(s, under) {
  const n = [SCENARIOS[st.sc].note.replace('道は区間ごとに一番深い値で塗っています。', ''), '広い道を優先して計算しているため、ふだん通る経路と違うことがあります。', '一方通行は反映していますが、右左折の禁止や時間帯の規制には対応していません。', '深さは約10m四方のマス目ごとに調べています。クイズのページでは区間の一番深い値を使うため、同じ道でも深さが違うことがあります。'];
  if (st.sc !== 'rain') n.push('「30cm以上」の長さには、50cm未満の区分を入れていません。');
  if (s.bridge > 0) n.push(`橋の上（${distText(s.bridge)}）は、橋の下の水の深さが出てしまうため数えていません。`);
  if (s.out > 0) n.push(`想定のデータがない所（${distText(s.out)}）は数えていません。`);
  if (under) n.unshift('経路の途中に、大雨の時に水がたまりやすいアンダーパスがあります。');
  n.unshift('深さは一番深くなった時の値です。図の濃い色の水が浅い方の想定、薄い色の水が深い方の想定です。');
  if (st.path.relaxed) n.push('一方通行を守ってつながる経路がなかったので、逆向きに通る所が入っています。');
  const q = SOURCES.tebiki;
  return `<p class="note">大雨の予報が出た日に、車で出かけるかを考える材料にしてください。最新の想定は、国の<a href="https://disaportal.gsi.go.jp/" target="_blank" rel="noopener">ハザードマップポータルサイト</a>と自治体のハザードマップで確かめられます。</p><details><summary>調べ方と出典</summary><ul>${n.map((t) => `<li>${t}</li>`).join('')}<li>「${q.quote}」— <a href="${q.url}" target="_blank" rel="noopener">${q.title}</a> ${q.page}</li></ul></details>`;
}

// ---------- 横から見た図と断面図 ----------
const PAD = 14, water = { lo: 0, hi: 0, u: 0 }; let sc2, pf2, SW = 0, SH = 0, PW = 0, PH = 0, profImg = null;
const label = (d) => d.label.replace('0.5m未満', '50cm未満').replace('0.5〜3m', '50cm〜3m');
const sampleAt = (m) => st.S.list[Math.max(0, Math.min(st.S.list.length - 1, Math.floor(m / st.S.step)))];
function fitCanvas(el) { const r = el.getBoundingClientRect(), d = dprOf(); el.width = Math.round(r.width * d); el.height = Math.round(r.height * d); const c = el.getContext('2d'); c.setTransform(d, 0, 0, d, 0, 0); return [c, r.width, r.height]; }
function sizeStage() { [sc2, SW, SH] = fitCanvas($('#scene')); [pf2, PW, PH] = fitCanvas($('#prof')); water.u = scaleFor(SH, water.hi); profile(); }
const scene = () => drawScene(sc2, SW, SH, { m: st.m, lo: water.lo, hi: water.hi, u: water.u, dark: dark.matches, font: FONT });
// 地面と水は 1 回だけ描いて取っておき、車の位置の線だけを描き直す
function profile() {
  const L = st.S.list, gs = L.map((x) => x.g).filter((v) => v !== null); if (!gs.length) return;
  const d = dprOf(), c0 = document.createElement('canvas'); c0.width = $('#prof').width; c0.height = $('#prof').height; const c = c0.getContext('2d'); c.scale(d, d);
  const tops = L.map((x) => (x.g === null ? -99 : x.g + (deepAt(x, st.sc)?.hi ?? 0))), lo = Math.min(...gs) - 0.5, hi = Math.max(Math.max(...gs) + 0.3, ...tops), Y = (v) => 4 + ((hi - v) / (hi - lo)) * (PH - 6), X = (m) => PAD + (m / st.path.len) * (PW - PAD * 2), ink = dark.matches;
  const strip = (test, a, b, col) => { c.fillStyle = col; c.beginPath(); for (const x of L) { const v = test(x); if (!v) continue; const x0 = X(x.m - st.S.step / 2), x1 = X(x.m + st.S.step / 2) + 0.35; c.rect(x0, Y(a(x, v)), x1 - x0, Y(b(x, v)) - Y(a(x, v))); } c.fill(); };
  const dp = (x) => (x.g === null ? null : deepAt(x, st.sc));
  strip(dp, (x, v) => x.g + v.hi, (x) => x.g, ink ? '#6e6350' : '#cfc3ab'); strip(dp, (x, v) => x.g + v.lo, (x) => x.g, ink ? '#a08a63' : '#87735a');
  strip((x) => x.g !== null, (x) => x.g, () => lo - 1, ink ? '#5b6165' : '#4a4e52');
  c.fillStyle = ink ? '#8b9094' : '#737373'; for (const x of L) if (x.bridge) { const x0 = X(x.m - st.S.step / 2); c.fillRect(x0, PH - 4, X(x.m + st.S.step / 2) - x0 + 0.35, 3); }
  profImg = c0;
}
function cursor() {
  if (!profImg) return; pf2.save(); pf2.setTransform(1, 0, 0, 1, 0, 0); pf2.clearRect(0, 0, profImg.width, profImg.height); pf2.drawImage(profImg, 0, 0); pf2.restore();
  const x = PAD + (st.m / st.path.len) * (PW - PAD * 2); pf2.fillStyle = CAR_RED; pf2.fillRect(x - 1.5, 0, 3, PH);
}
let easing = 0;
function go(m) {
  st.m = m; const x = sampleAt(m), k = kindAt(x, st.sc), d = deepAt(x, st.sc), lo = d?.lo ?? 0, hi = d?.hi ?? 0, u = scaleFor(SH, hi);
  cancelAnimationFrame(easing);
  const set = (a, b, c) => { water.lo = a; water.hi = b; water.u = c; scene(); };
  const step1 = () => { const f = 0.2, a = water.lo + (lo - water.lo) * f, b = water.hi + (hi - water.hi) * f, c = water.u + (u - water.u) * f; if (Math.abs(a - lo) + Math.abs(b - hi) + Math.abs(c - u) / 50 < 0.012) return set(lo, hi, u); set(a, b, c); easing = requestAnimationFrame(step1); };
  if (calm.matches) set(lo, hi, u); else step1();
  const big = d ? label(d) : { bridge: '橋の上', out: 'データなし', none: '浸水の想定なし', under: 'アンダーパス' }[k];
  const mean = d ? (k === 'wet' ? '冠水した道には入らない' : lo >= 3 ? '車ごと沈む深さ' : lo >= 0.5 ? '車が浮く深さ' : '走れなくなるおそれがある深さ') : { bridge: '橋の上の深さは分かりません', out: '想定のデータがない所です', none: '冠水することはあります', under: '水がたまりやすい所です' }[k];
  $('#dp').innerHTML = d ? `<small>想定</small> ${big}` : big; $('#mean').textContent = mean;
  const nm = x.name || '名前のない道', where = m < 5 ? '出発した所' : `出発から${distText(m)}`; $('#wn').textContent = `${nm}、${where}`;
  const r = $('#rng'); r.value = m; r.setAttribute('aria-valuetext', `${where}、${nm}、${big}。${mean}`);
  cursor(); if (st.near) fit(); redraw(); if (!st.playing) playLabel();
}
let playRaf = 0;
// 止まる所: 最初に浸水する所 → 30cm 以上になる所（近ければ 1 回だけ）
const stopAt = () => { const { first: f, wetFirst: w } = st.sum[st.sc]; const L = [w, f].filter(Boolean).map((x) => x.m); if (L.length === 2 && L[1] - L[0] < 50) L.shift(); return L.find((m) => st.m < m - 1) ?? null; };
function playLabel() { const b = $('#play'); if (b) b.textContent = st.playing ? '止める' : st.fresh ? '車を走らせる' : st.m >= st.path.len - 6 ? '最初から走らせる' : st.m > 5 ? '続きを見る' : '車を走らせる'; }
// 地図・横からの図・断面図が一度に見える所まで送る
function toStage() { const r = $('#stage').getBoundingClientRect(); if (r.top < 0 || r.bottom > innerHeight) scrollBy({ top: Math.min(r.top - 8, Math.max(r.bottom - innerHeight + 8, r.top < 0 ? r.top - 8 : 0)), behavior: calm.matches ? 'auto' : 'smooth' }); }
function play() {
  if (st.fresh || st.m >= st.path.len - 6) st.m = 0;
  st.fresh = false;
  toStage(); st.playing = true; playLabel(); const goal = stopAt(), v = Math.max(120, st.path.len / 22); let t0 = performance.now();
  const f = (t) => { if (!st.playing) return; const m = Math.min(goal ?? st.path.len, st.m + (v * Math.max(0, Math.min(100, t - t0))) / 1000); t0 = t; go(m); if (m >= (goal ?? st.path.len)) return stop(); playRaf = requestAnimationFrame(f); };
  playRaf = requestAnimationFrame(f);
}
function stop() { st.playing = false; st.fresh = false; cancelAnimationFrame(playRaf); if (st.path) playLabel(); }

// 共有する文に、出発と到着の名前は入れない
async function shareIt() {
  const s = st.sum.rain, km = distText(st.path.len), url = 'https://konomichi.lolipop-now.app/keiro.html';
  const text = s.hard ? `ふだんの経路（${km}）のうち、大雨の時に30cm以上浸水する想定の所は${distText(s.hard)}でした。この道、通れる？` : `ふだんの経路（${km}）には、大雨の時に30cm以上浸水する想定の所はありませんでした。この道、通れる？`;
  const b = $('#share');
  if (navigator.share && matchMedia('(pointer: coarse)').matches) { try { await navigator.share({ text, url }); } catch {} return; }
  try { await navigator.clipboard.writeText(`${text}\n${url}`); b.textContent = 'コピーしました'; } catch { const t = document.createElement('textarea'); t.className = 'sharebox'; t.rows = 4; t.readOnly = true; t.value = `${text}\n${url}`; b.parentElement.append(t); t.select(); }
}

let rs = 0; addEventListener('resize', () => { cancelAnimationFrame(rs); rs = requestAnimationFrame(() => { resize(); fit(); draw(); if (st.shown) { sizeStage(); go(st.m); } }); });
dark.addEventListener('change', () => { draw(); if (st.shown) { profile(); go(st.m); } });
show();
document.body.dataset.ready = '1';
