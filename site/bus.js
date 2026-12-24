import { SCENARIOS, SOURCES } from './quiz.mjs';
import { depthGrid, rangeOf } from './path.mjs';
import { loadGround } from './hints.mjs';
import { openLine, stopMarks, sampleLine, summarizeLine, findStops, deepest, deeperNear, waterMean } from './bus.mjs';
import { drawStop, stopScale } from './stop-scene.mjs';

const $ = (s) => document.querySelector(s), SC = ['rain', 'fld', 'htd'];
const [D, B, U] = await Promise.all(['roads', 'base', 'bus'].map((n) => fetch({ roads: 'data/roads.json', base: 'data/base.json', bus: 'data/bus.json' }[n]).then((r) => r.json())));
const R = B.rain10, cv = $('#cv'), ctx = cv.getContext('2d');
const dark = matchMedia('(prefers-color-scheme: dark)'), calm = matchMedia('(prefers-reduced-motion: reduce)'), FONT = getComputedStyle(document.body).fontFamily;
const pixels = (file) => new Promise((ok, ng) => { const im = new Image(); im.onload = () => { const c = document.createElement('canvas'); c.width = R.w; c.height = R.h; const x = c.getContext('2d'); x.drawImage(im, 0, 0); ok(x.getImageData(0, 0, R.w, R.h).data); }; im.onerror = () => ng(new Error(file)); im.src = `data/${file}`; });
const [rainD, floodD, ground] = await Promise.all([pixels(R.file), pixels('flood10.png'), loadGround(B)]);
const depthAt = depthGrid(R, (i, j) => rainD[(j * R.w + i) * 4], (i, j) => floodD[(j * R.w + i) * 4]);

const esc = (t) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const label = (d) => (d ? d.label.replace('0.5m未満', '50cm未満').replace('0.5〜3m', '50cm〜3m') : 'データなし');
const lineName = (l) => l.n.replace(/\(.*\)$/, '');
const poleOf = ([s, p]) => U.stops[s][2][p], dep = (ref, sc) => { const p = poleOf(ref); return rangeOf(depthAt(sc, p[1], p[2]), sc); };
const LINES = U.lines.map((l) => { const L = openLine(l, U); return { ...l, L, marks: stopMarks(l, L, U) }; });
const linesAt = (ref) => LINES.filter((l) => l.marks.some((m) => m.ref[0] === ref[0] && m.ref[1] === ref[1])).sort((a, b) => b.trips - a.trips);
// 乗れるのりば: どれかの路線で、そこより先へ進む（終点で降りるだけの所は外す）
const rides = (ref) => LINES.some((l) => { const k = l.seq.findIndex((q) => Array.isArray(q) && q[0] === ref[0] && q[1] === ref[1]); return k >= 0 && k < l.seq.length - 1; });
const st = { ref: null, line: null, i: 0, sc: 'rain', bus: 0 };
let view = { s: 1, tx: 0, ty: 0 };

// ---------- 地図 ----------
const [lat0, lng0] = D.origin, K = Math.cos((((D.bbox[0] + D.bbox[2]) / 2) * Math.PI) / 180);
const toW = (la, ln) => [(ln - lng0) * 111320 * K, -(la - lat0) * 110540];
const trace = (p, l, close) => { l.forEach(([x, y], j) => (j ? p.lineTo(x, y) : p.moveTo(x, y))); if (close) p.closePath(); };
const unpack = (a, o, sc) => { const r = []; let x = 0, y = 0; for (let i = 0; i < a.length; i += 2) { x += a[i]; y += a[i + 1]; r.push(toW(o[0] + x / sc, o[1] + y / sc)); } return r; };
const area = (l) => { const p = new Path2D(); for (const a of l) trace(p, unpack(a, B.origin, B.scale), true); return p; };
const water = area(B.areas.water), green = area(B.areas.green), roadP = Array.from({ length: 6 }, () => new Path2D());
for (const r of D.roads) trace(roadP[r[1]], unpack(r[5], D.origin, D.scale), false);
const borderP = new Path2D(); for (const ring of D.border) trace(borderP, ring.map(([a, b]) => toW(a, b)), true);
const MAP = { light: { land: '#eef0f0', water: '#d3dade', green: '#e2e7e0', road: '#fff', edge: '#a3a3a3', ink: '#171717', sub: '#525252' }, dark: { land: '#1f2326', water: '#111517', green: '#232a25', road: '#3a4045', edge: '#737373', ink: '#fafafa', sub: '#b5b5b5' } };
const RED = () => (dark.matches ? '#e5484d' : '#c8102e');
const mud = (d) => (!d || d.hi <= 0.1 ? null : d.lo >= 0.5 ? '#5f4c2e' : d.lo >= 0.3 ? '#8a7350' : '#c4ae88');
const scr = (la, ln) => { const [x, y] = toW(la, ln); return [x * view.s + view.tx, y * view.s + view.ty]; };
const dprOf = () => devicePixelRatio || 1;
// 停留所ごとに、一番深いのりばの深さ
const worst = (s, sc) => U.stops[s][2].map((_, p) => dep([s, p], sc)).reduce((a, b) => (!a || (b && b.hi > a.hi) ? b : a), null);
function fitTo(pts, [t, r, b, l]) {
  const q = cv.getBoundingClientRect(), xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), w = q.width - l - r, h = q.height - t - b;
  view.s = Math.min(1.2, w / Math.max(300, x1 - x0), h / Math.max(300, y1 - y0)); view.tx = l + w / 2 - ((x0 + x1) / 2) * view.s; view.ty = t + h / 2 - ((y0 + y1) / 2) * view.s;
}
function fit() {
  if (st.ref) { const inn = st.line.S.map((x) => toW(...x.p)); return fitTo(inn, [22, 22, 22, 22]); }
  const [a, b, c, d] = D.bbox; fitTo([toW(a, b), toW(c, d)], [6, 6, 6, 6]);
}
function draw() {
  const d = dprOf(), s = view.s, C = MAP[dark.matches ? 'dark' : 'light'], W = cv.width / d, H = cv.height / d;
  ctx.setTransform(d, 0, 0, d, 0, 0); ctx.fillStyle = C.land; ctx.fillRect(0, 0, W, H);
  ctx.setTransform(d * s, 0, 0, d * s, d * view.tx, d * view.ty); ctx.lineCap = ctx.lineJoin = 'round';
  ctx.fillStyle = C.water; ctx.fill(water); ctx.fillStyle = C.green; ctx.fill(green);
  if (!st.ref) { ctx.strokeStyle = C.edge; ctx.lineWidth = 1.2 / s; ctx.setLineDash([6 / s, 4 / s]); ctx.stroke(borderP); ctx.setLineDash([]); }
  const z = Math.max(0.7, Math.min(3, s * 8)), w = [4.4, 3.6, 2.4, 1.4, 1, 1.6]; ctx.strokeStyle = C.road;
  for (const c of [4, 3, 5, 2, 1, 0]) { if (s < 0.1 && c >= 3 && c !== 5) continue; ctx.lineWidth = (w[c] * z) / s; ctx.stroke(roadP[c]); }
  ctx.setTransform(d, 0, 0, d, 0, 0);
  const text = (t, x, y, f, al, col) => { ctx.font = f; ctx.textAlign = al; ctx.lineWidth = 4; ctx.strokeStyle = C.land; ctx.strokeText(t, x, y); ctx.fillStyle = col; ctx.fillText(t, x, y); };
  const used = [[W - 60, 0, W, 112]], hit = (r) => used.some((u) => r[0] < u[2] && r[2] > u[0] && r[1] < u[3] && r[3] > u[1]);
  const dot = (x, y, q, r) => { ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fillStyle = mud(q) ?? C.land; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = mud(q) ? C.land : C.edge; ctx.stroke(); };
  if (st.ref) {
    const l = st.line;
    for (const x of l.S) { const c = x.bridge ? null : mud(rangeOf(x.v[st.sc], st.sc)); if (!c) continue; const [a, b] = scr(...x.p); ctx.fillStyle = c; ctx.beginPath(); ctx.arc(a, b, 5, 0, 7); ctx.fill(); }
    for (const [cc, ww] of [[C.land, 4.5], [C.ink, 2.5]]) { ctx.beginPath(); let pm = -99; for (const x of l.S) { const [a, b] = scr(...x.p); if (x.m - pm > 25) ctx.moveTo(a, b); else ctx.lineTo(a, b); pm = x.m; } ctx.strokeStyle = cc; ctx.lineWidth = ww; ctx.stroke(); }
    for (const m of l.marks) { const p = poleOf(m.ref); dot(...scr(p[1], p[2]), dep(m.ref, st.sc), 4.5); }
    const p = poleOf(st.ref), [x, y] = scr(p[1], p[2]); ctx.beginPath(); ctx.arc(x, y, 9, 0, 7); ctx.fillStyle = RED(); ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5; ctx.stroke();
    const n = U.stops[st.ref[0]][0], lft = x > W / 2; text(n, x + (lft ? -14 : 14), y + 5, `700 14px ${FONT}`, lft ? 'right' : 'left', C.ink);
  } else {
    const L = U.stops.map((q, i) => [i, worst(i, 'rain')]).sort((a, b) => (a[1]?.hi ?? 0) - (b[1]?.hi ?? 0));
    for (const [i, q] of L) dot(...scr(U.stops[i][2][0][1], U.stops[i][2][0][2]), q, Math.max(4.5, Math.min(8, s * 40)));
    if (s > 0.16) for (const [n, , ps] of U.stops) { const [x, y] = scr(ps[0][1], ps[0][2]); if (x < 0 || y < 0 || x > W || y > H) continue; ctx.font = `400 14px ${FONT}`; const tw = ctx.measureText(n).width, r = [x + 6, y - 9, x + tw + 14, y + 9]; if (r[2] > W || hit(r)) continue; text(n, x + 10, y + 5, `400 14px ${FONT}`, 'left', C.ink); used.push(r); }
    else for (const [t, la, ln] of D.stations) { const [x, y] = scr(la, ln), n = t.replace(/駅$/, ''); ctx.font = `400 14px ${FONT}`; const tw = ctx.measureText(n).width, r = [x - 4, y - 9, x + tw + 12, y + 9]; if (x < 6 || y < 12 || r[2] > W || y > H - 8 || hit(r)) continue; text(n, x + 8, y + 5, `400 14px ${FONT}`, 'left', C.sub); used.push(r); }
  }
}
let raf = 0; const redraw = () => { raf ||= requestAnimationFrame(() => { raf = 0; draw(); }); };
function resize() { const r = cv.getBoundingClientRect(), d = dprOf(); cv.width = Math.round(r.width * d); cv.height = Math.round(r.height * d); }
const pts = new Map(); let moved = 0, last = null;
function zoomAt(x, y, f) { const n = Math.max(0.02, Math.min(4, view.s * f)); f = n / view.s; view.tx = x - (x - view.tx) * f; view.ty = y - (y - view.ty) * f; view.s = n; }
cv.addEventListener('pointerdown', (e) => { if (st.ref) return; cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.offsetX, e.offsetY]); if (pts.size === 1) moved = 0; last = null; });
cv.addEventListener('pointermove', (e) => {
  const p = pts.get(e.pointerId); if (!p) return; pts.set(e.pointerId, [e.offsetX, e.offsetY]);
  if (pts.size === 1) { moved += Math.abs(e.offsetX - p[0]) + Math.abs(e.offsetY - p[1]); view.tx += e.offsetX - p[0]; view.ty += e.offsetY - p[1]; }
  else { const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; if (last) { zoomAt(c[0], c[1], d / last.d); view.tx += c[0] - last.c[0]; view.ty += c[1] - last.c[1]; } last = { d, c }; moved = 99; }
  redraw();
});
cv.addEventListener('pointerup', (e) => { if (pts.size === 1 && moved < 6) tap(e.offsetX, e.offsetY); pts.delete(e.pointerId); last = null; });
cv.addEventListener('pointercancel', (e) => { pts.delete(e.pointerId); last = null; });
cv.addEventListener('wheel', (e) => { if (st.ref) return; e.preventDefault(); zoomAt(e.offsetX, e.offsetY, Math.exp(-(e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY) * (e.ctrlKey ? 0.012 : 0.0022))); redraw(); }, { passive: false });
const mid = (f) => { const r = cv.getBoundingClientRect(); zoomAt(r.width / 2, r.height / 2, f); draw(); };
$('#zin').onclick = () => mid(1.6); $('#zout').onclick = () => mid(1 / 1.6);
// 押した所に一番近い停留所。結果の画面では、今の路線の停留所へ動く
function near(list, x, y, reach) { let b = reach, r = null; for (const [key, la, ln] of list) { const [a, c] = scr(la, ln), d = Math.hypot(a - x, c - y); if (d < b) { b = d; r = key; } } return r; }
function tap(x, y) { const s = near(U.stops.flatMap((q, i) => q[2].map((p) => [i, p[1], p[2]])), x, y, 24); if (s !== null) choose(s); }
cv.addEventListener('click', (e) => { if (!st.ref) return; const i = near(st.line.marks.map((m, k) => { const p = poleOf(m.ref); return [k, p[1], p[2]]; }), e.offsetX, e.offsetY, 28); if (i !== null) go(i); });

// ---------- 選ぶ ----------
const EX = ['東陽町駅前', '門前仲町', '亀戸駅前'].filter((n) => U.stops.some((s) => s[0] === n));
function form() {
  const f = $('#form');
  if (st.ref) { f.innerHTML = '<p class="route"><b></b><button type="button" class="link" data-a="back">バス停を変える</button></p>'; f.querySelector('b').textContent = U.stops[st.ref[0]][0]; f.querySelector('button').onclick = () => { st.ref = null; show(); $('#q').focus({ preventScroll: true }); }; return; }
  f.innerHTML = `<p class="lead">いつも使う都営バスの停留所を選ぶと、最大規模の大雨や高潮で、どのくらい浸水する想定かが分かります。</p>
    <div class="f"><label for="q">バス停</label><input id="q" role="combobox" aria-expanded="false" aria-controls="q-l" aria-autocomplete="list" placeholder="名前・ひらがな" enterkeyhint="search"><ul class="sug" id="q-l" role="listbox" hidden></ul></div>
    <div class="ex"><span>例</span>${EX.map((n) => `<button type="button" class="link" data-e="${n}">${n}</button>`).join('')}</div>
    <p class="key" ><span>大雨の想定</span><span><i style="background:#5f4c2e;border-color:#5f4c2e"></i>50cm以上</span><span><i style="background:#8a7350;border-color:#8a7350"></i>30〜50cm</span><span><i style="background:#c4ae88;border-color:#c4ae88"></i>10〜30cm</span><span><i></i>10cm未満か、データなし</span></p>`;
  f.querySelectorAll('[data-e]').forEach((b) => { b.onclick = () => choose(U.stops.findIndex((s) => s[0] === b.dataset.e)); });
  combo(f.querySelector('#q'));
}
function combo(inp) {
  const ul = $('#q-l'); let L = [], k = -1;
  const close = () => { ul.hidden = true; inp.setAttribute('aria-expanded', 'false'); inp.removeAttribute('aria-activedescendant'); };
  const mark = () => { [...ul.children].forEach((li, i) => li.setAttribute('aria-selected', i === k)); if (k >= 0) { inp.setAttribute('aria-activedescendant', `q-${k}`); ul.children[k]?.scrollIntoView({ block: 'nearest' }); } };
  const open = () => { if (!inp.value.trim()) return close(); L = findStops(U.stops, inp.value, 8); k = L.length ? 0 : -1; ul.innerHTML = L.length ? L.map((i, n) => `<li role="option" id="q-${n}">${esc(U.stops[i][0])}</li>`).join('') : '<li class="none">見つかりません。地図に出ている都営バスの停留所から選んでください。</li>'; ul.hidden = false; inp.setAttribute('aria-expanded', 'true'); mark(); ul.querySelectorAll('[role=option]').forEach((li, n) => { li.onpointerdown = (e) => { e.preventDefault(); choose(L[n]); }; }); };
  inp.oninput = open; inp.onblur = () => setTimeout(close, 120);
  inp.onkeydown = (e) => { if (e.isComposing) return; if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { if (ul.hidden) return open(); e.preventDefault(); k = (k + (e.key === 'ArrowDown' ? 1 : L.length - 1)) % Math.max(1, L.length); mark(); } else if (e.key === 'Enter') { e.preventDefault(); if (!ul.hidden && k >= 0) choose(L[k]); } else if (e.key === 'Escape') close(); };
}
$('#form').onsubmit = (e) => e.preventDefault();
// 初めは、一番深くなるのりばと、そこを一番多く通る路線を出す
function choose(s) {
  const ps = U.stops[s][2].map((p, i) => [i, dep([s, i], 'rain')?.hi ?? -1, p[4]]).sort((a, b) => b[1] - a[1] || b[2] - a[2]).map((x) => [s, x[0]]);
  const ref = ps.find(rides) ?? ps.find((r) => linesAt(r).length) ?? ps[0]; st.sc = 'rain'; setRef(ref, linesAt(ref)[0]); show(); $('#head').focus({ preventScroll: true });
}
function setRef(ref, line) {
  st.ref = ref; st.line = line; line.S ??= sampleLine(line, depthAt, ground?.at);
  st.i = line.marks.findIndex((m) => m.ref[0] === ref[0] && m.ref[1] === ref[1]);
}

// ---------- 結果 ----------
function show() {
  document.body.dataset.step = st.ref ? 'result' : 'pick'; $('main').insertBefore($('#map'), $('#out')); form();
  if (st.ref) result(); else $('#out').innerHTML = '';
  resize(); fit(); draw(); if (st.ref) { size(); paintAll(true); } scrollTo(0, 0);
}
function headText() {
  const d = dep(st.ref, st.sc), n = `<span class="nw">「${esc(U.stops[st.ref[0]][0])}」</span>`, when = SCENARIOS[st.sc].when;
  if (!d) return `${n}は、${SCENARIOS[st.sc].label}の想定の範囲に入っていません`;
  if (d.hi === 0) return `${when}、${n}に浸水の想定はありません`;
  if (d.lo === 0) return `${when}、${n}の浸水は<span class="nw">${label(d)}</span>の想定です`;
  return `${when}、${n}は<span class="nw">${label(d)}</span>浸水する想定です`;
}
function result() {
  $('#out').innerHTML = `<div class="tabs" role="group" aria-label="想定の種類">${SC.map((sc) => `<button type="button" data-sc="${sc}"><span>${SCENARIOS[sc].label}</span><small></small></button>`).join('')}</div>
    <div class="say"><h2 id="head" tabindex="-1"></h2><p class="small" id="sub"></p></div>
    <div id="stage"><div id="mapslot"></div><canvas id="scene" aria-hidden="true"></canvas>
      <div class="ctl"><p class="what" id="what"></p>
        <div class="linepick"><label for="ln">路線</label><select id="ln"></select></div>
        <div class="poles" id="poles" role="group" aria-label="のりば"></div></div>
      <div class="way"><p class="here" id="here"></p>
        <div class="ride"><canvas id="prof" role="img" aria-label="路線の断面図。地面の高さと、想定の水の深さ"></canvas>
        <input type="range" id="rng" min="0" step="1" aria-label="路線の停留所"><p class="ends"><span id="e0"></span><span id="e1"></span></p></div>
        <div class="step"><button type="button" id="prev"></button><button type="button" id="next"></button></div>
        <p class="small" id="worst"></p></div></div>
    <div class="read"><h3 id="lh"></h3><p class="small">30cm以上の浸水では、車が走るのは難しいとされています。</p><ul class="spots" id="list"></ul>
      <p class="note">バスが動くかどうかは、このデータでは分かりません。大雨の予報が出た日は、早めに帰るか、出かけない事も考えてください。車で出かける時の浸水は、<a href="https://konomichi.lolipop-now.app/keiro.html" target="_blank" rel="noopener">車の経路の画面</a>で調べられます。</p>
      <details><summary>調べ方と出典</summary><ul id="notes"></ul></details></div>`;
  $('#mapslot').append($('#map'));
  $('#out').querySelectorAll('[data-sc]').forEach((b) => { b.onclick = () => { st.sc = b.dataset.sc; paintAll(); }; });
  $('#ln').onchange = (e) => { setRef(st.ref, linesAt(st.ref)[e.target.value]); fit(); paintAll(true); };
  $('#rng').oninput = (e) => { const i = nearMark(m0() + Number(e.target.value)); if (i !== st.i) go(i); else e.target.value = st.line.marks[st.i].m - m0(); };
  $('#rng').onkeydown = (e) => { const k = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]; if (k) { e.preventDefault(); go(st.i + k); } };
  $('#prev').onclick = () => go(st.i - 1); $('#next').onclick = () => go(st.i + 1);
  const pf = $('#prof'), at = (e) => { const r = pf.getBoundingClientRect(), b = nearMark(m0() + ((e.clientX - r.left - PAD) / (r.width - PAD * 2)) * span()); if (b !== st.i) go(b); };
  pf.onpointerdown = (e) => { pf.setPointerCapture(e.pointerId); at(e); }; pf.onpointermove = (e) => { if (e.buttons) at(e); };
}
const nearMark = (m) => st.line.marks.reduce((b, q, k, L) => (Math.abs(q.m - m) < Math.abs(L[b].m - m) ? k : b), 0);
function go(i) { const L = st.line.marks; i = Math.max(0, Math.min(L.length - 1, i)); if (i === st.i) return; st.i = i; st.ref = L[i].ref; st.bus = 7; $('#form b').textContent = U.stops[st.ref[0]][0]; paintAll(); }
// 停留所・のりば・路線・想定が変わった時に、文と図を全部そろえる
function paintAll(relist) {
  const l = st.line, M = l.marks, d = dep(st.ref, st.sc), S = SCENARIOS[st.sc];
  $('#out').querySelectorAll('[data-sc]').forEach((b) => { b.setAttribute('aria-pressed', b.dataset.sc === st.sc); b.querySelector('small').textContent = label(dep(st.ref, b.dataset.sc)); });
  $('#head').innerHTML = headText();
  const nb = deeperNear(depthAt, st.sc, poleOf(st.ref), R), more = nb && rangeOf(nb, st.sc);
  $('#sub').textContent = [d ? waterMean(d) : '', more ? `10mほど隣は${label(more)}の想定です。` : ''].filter(Boolean).join('');
  $('#what').textContent = `最大規模の${{ rain: '大雨', fld: '氾濫', htd: '高潮' }[st.sc]}の想定で、予報ではありません。人の背の高さは1.6mです。`;
  const ps = U.stops[st.ref[0]][2].map((p, i) => [i, p]).filter(([i]) => i === st.ref[1] || rides([st.ref[0], i]));
  // 番号のないのりばは、一番多い行き先で呼ぶ。同じ行き先が並ぶ時だけ番号を足す
  const to = ps.map(([i]) => { const x = linesAt([st.ref[0], i]).find((y) => y.marks.length) ?? null; return x ? `${x.to}行き` : 'ほか'; }), heads = to.map((t, k) => { const same = to.filter((u, n) => u === t && !ps[n][1][3]); return same.length > 1 ? `${t} ${to.slice(0, k + 1).filter((u, n) => u === t && !ps[n][1][3]).length}` : t; });
  $('#poles').innerHTML = ps.length > 1 ? `<span>のりば</span>${ps.map(([i, p], k) => `<button type="button" data-p="${i}" aria-pressed="${i === st.ref[1]}">${esc(p[3] ? `${p[3]}番` : heads[k])}</button>`).join('')}` : '';
  $('#poles').querySelectorAll('button').forEach((b) => { b.onclick = () => { const r = [st.ref[0], Number(b.dataset.p)], c = linesAt(r); setRef(r, c.find((x) => x === st.line) ?? c[0]); fit(); paintAll(true); $(`#poles [data-p="${r[1]}"]`)?.focus({ preventScroll: true }); }; });
  const c = linesAt(st.ref); $('#ln').innerHTML = c.map((x, k) => `<option value="${k}"${x === l ? ' selected' : ''}>${esc(lineName(x))}　${esc(x.to)}行き${c.filter((y) => y.n === x.n && y.to === x.to).length > 1 ? `（${esc(Array.isArray(x.seq[0]) ? U.stops[x.seq[0][0]][0] : x.seq[0])}から・平日${x.trips}本）` : ''}</option>`).join('');
  const r = $('#rng'); r.max = Math.round(span()); r.value = M[st.i].m - m0(); r.setAttribute('aria-valuetext', `${U.stops[st.ref[0]][0]}、${label(d)}`);
  const nm = (k) => U.stops[M[k].ref[0]][0];
  for (const [id, k, t] of [['#prev', st.i - 1, '前'], ['#next', st.i + 1, '次']]) { const b = $(id); b.disabled = !M[k]; b.innerHTML = M[k] ? `<small>${t}</small>${esc(nm(k))}` : `<small>${t}</small>ここが端です`; }
  $('#here').innerHTML = `<b>${esc(nm(st.i))}</b><span>${label(d)}</span>`;
  const w = deepest(l, st.sc), k1 = w ? M.findIndex((q) => q.m > w.m) : -1;
  $('#worst').textContent = w ? `この路線で一番深いのは${k1 > 0 ? `「${nm(k1 - 1)}」と「${nm(k1)}」の間` : `「${nm(k1 === 0 ? 0 : M.length - 1)}」の近く`}で、${label(rangeOf(w.v[st.sc], st.sc))}の想定です。` : 'この路線に、浸水の想定はありません。';
  const cut = (q) => !Array.isArray(q); $('#e0').textContent = nm(0) + (cut(l.seq[0]) ? '（この先は区の外）' : ''); $('#e1').textContent = nm(M.length - 1) + (cut(l.seq.at(-1)) ? '（この先は区の外）' : '');
  const sum = summarizeLine(M, (q) => dep(q, st.sc));
  $('#lh').textContent = `${lineName(l)}の${M.length}か所のうち、${sum.hard}か所が${S.when}に${st.sc === 'rain' ? '30cm' : '50cm'}以上になる想定です`;
  $('#list').innerHTML = M.map((q, k) => `<li><button type="button" data-k="${k}"${k === st.i ? ' aria-current="true"' : ''}><span>${esc(U.stops[q.ref[0]][0])}</span><b>${label(dep(q.ref, st.sc))}</b></button></li>`).join('');
  $('#list').querySelectorAll('button').forEach((b) => { b.onclick = () => { go(Number(b.dataset.k)); $('#stage').scrollIntoView({ behavior: calm.matches ? 'auto' : 'smooth', block: 'start' }); }; });
  notes(); profile(); ease(); redraw();
}
function notes() {
  const S = SCENARIOS[st.sc], q = SOURCES.tebiki, n = ['深さは一番深くなった時の値です。図の濃い色の水が浅い方の想定、薄い色の水が深い方の想定です。', S.note.replace('道は区間ごとに一番深い値で塗っています。', ''), '深さは約10m四方のマス目ごとに調べています。のりばの位置が少しずれると、値が変わる事があります。', '路線は区の中だけを、一番本数の多い経路で出しています。橋の上は、橋の下の深さが出てしまうため塗っていません。'];
  $('#notes').innerHTML = `${n.map((t) => `<li>${t}</li>`).join('')}<li>「${q.quote}」— <a href="${q.url}" target="_blank" rel="noopener">${q.title}</a> ${q.page}</li><li>バス停と路線：${esc(U.attribution)}（${U.fetched} 取得）</li>`;
}

// ---------- 図 ----------
const PAD = 14, now = { lo: 0, hi: 0, u: 0 }; let c1, W1, H1, c2, W2, H2, img = null, an = 0;
const m0 = () => st.line.S[0].m, span = () => st.line.S.at(-1).m - m0();
const canvas = (el) => { const r = el.getBoundingClientRect(), d = dprOf(); el.width = Math.round(r.width * d); el.height = Math.round(r.height * d); const c = el.getContext('2d'); c.setTransform(d, 0, 0, d, 0, 0); return [c, r.width, r.height]; };
function size() { [c1, W1, H1] = canvas($('#scene')); [c2, W2, H2] = canvas($('#prof')); now.u = stopScale(H1, now.hi); }
function ease() {
  const d = dep(st.ref, st.sc), lo = d?.lo ?? 0, hi = d?.hi ?? 0, u = stopScale(H1, hi); cancelAnimationFrame(an);
  const put = () => drawStop(c1, W1, H1, { at: st.line.marks[st.i].m, bus: st.bus, ...now, dark: dark.matches, font: FONT, sign: [lineName(st.line), st.line.to] });
  const a = { ...now, bus: st.bus }, t0 = performance.now(), mix = (p, q, k) => p + (q - p) * k;
  const f = (t) => { const x = Math.max(0, Math.min(1, (t - t0) / 700)), k = 1 - (1 - x) ** 3; Object.assign(now, { lo: mix(a.lo, lo, k), hi: mix(a.hi, hi, k), u: mix(a.u, u, k) }); st.bus = a.bus * (1 - k); put(); if (x < 1) an = requestAnimationFrame(f); };
  if (calm.matches) { Object.assign(now, { lo, hi, u }); st.bus = 0; put(); } else f(t0);
}
// 断面図: 地面の高さと水、停留所の印。今の停留所は赤い線
function profile() {
  const L = st.line.S, g = L.map((x) => x.g).filter((v) => v !== null); c2.clearRect(0, 0, W2, H2); if (!g.length) return;
  const w = (x) => (x.bridge || x.g === null ? null : rangeOf(x.v[st.sc], st.sc)), lo = Math.min(...g) - 0.5, hi = Math.max(Math.max(...g) + 0.3, ...L.map((x) => (x.g ?? -99) + (w(x)?.hi ?? 0))), top = 10, Y = (v) => top + ((hi - v) / (hi - lo)) * (H2 - top - 2), X = (m) => PAD + ((m - m0()) / span()) * (W2 - PAD * 2), k = dark.matches;
  const strip = (test, a, b, col) => { c2.fillStyle = col; for (const x of L) { const v = test(x); if (!v) continue; const x0 = X(x.m - x.w / 2), x1 = X(x.m + x.w / 2) + 0.4; c2.fillRect(x0, Y(a(x, v)), x1 - x0, Y(b(x, v)) - Y(a(x, v))); } };
  strip(w, (x, v) => x.g + v.hi, (x) => x.g, k ? '#6e6350' : '#cfc3ab'); strip(w, (x, v) => x.g + v.lo, (x) => x.g, k ? '#a08a63' : '#87735a');
  strip((x) => x.g !== null, (x) => x.g, () => lo - 1, k ? '#5b6165' : '#4a4e52');
  const C = MAP[k ? 'dark' : 'light'], bar = Y(hi) - Y(hi + 2) , bx = W2 - 5; c2.fillStyle = C.sub; c2.fillRect(bx, top + 2, 2, bar); c2.fillRect(bx - 3, top + 2, 5, 1.5); c2.fillRect(bx - 3, top + 2 + bar, 5, 1.5); c2.font = `400 14px ${FONT}`; c2.textAlign = 'right'; c2.lineWidth = 4; c2.lineJoin = 'round'; c2.strokeStyle = k ? '#262626' : '#fff'; c2.strokeText('2m', bx - 6, top + 14); c2.fillText('2m', bx - 6, top + 14);
  const z = deepest(st.line, st.sc); if (z && z.g !== null) { const x = X(z.m), y = Y(z.g + w(z).hi) - 3; c2.fillStyle = C.ink; c2.beginPath(); c2.moveTo(x, y); c2.lineTo(x - 5, y - 7); c2.lineTo(x + 5, y - 7); c2.closePath(); c2.fill(); }
  st.line.marks.forEach((q, i) => { const x = X(q.m); if (i === st.i) { c2.fillStyle = RED(); c2.fillRect(x - 1.5, 0, 3, H2); } else { c2.fillStyle = C.sub; c2.fillRect(x - 0.75, 0, 1.5, 7); } });
}
addEventListener('resize', () => { resize(); fit(); draw(); if (st.ref) { size(); paintAll(); } });
dark.addEventListener('change', () => { draw(); if (st.ref) paintAll(); });
show(); document.body.dataset.ready = '1';
