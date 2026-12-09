// 出題の画面: Google ストリートビューの埋め込み（Maps Embed API）をそのまま出し、答えは別の画面（index.html）へ。
// 守る点: 画像に手を加えない・帰属を隠さない・この画面に PLATEAU や自前の地図・絵を置かない。キーは配布用の作成時に差し込む（リポに入れない）
import { GO, SCENARIOS, questionText, depthQuestion, depthChoicesHtml } from './quiz.mjs';
import { loadGround, hintsFor, waterDistFn, unpackLatLng } from './hints.mjs';
const KEY = '__EMBED_KEY__';
const $ = (s) => document.querySelector(s);
const S = await fetch('data/spots.json').then((r) => r.json());
// 手がかり（数と文字だけ。地図や絵はこの画面に置かない）
const B = await fetch('data/base.json').then((r) => (r.ok ? r.json() : null)).catch(() => null);
const D = await fetch('data/roads.json').then((r) => (r.ok ? r.json() : null)).catch(() => null);
let ground = null;
const waterDist = B ? waterDistFn(B.areas.water.map((a) => unpackLatLng(a, B.origin, B.scale))) : null;
const roadPts = (i) => { const r = D?.roads[i]; if (!r) return null; const out = []; let a = 0, b = 0; for (let k = 0; k < r[5].length; k += 2) { a += r[5][k]; b += r[5][k + 1]; out.push([D.origin[0] + a / D.scale, D.origin[1] + b / D.scale]); } return out; };
function showHints(p) {
  const pts = roadPts(p.road) ?? [[p.lat, p.lng]];
  const h = hintsFor(pts, { ground, waterDist, under: !!p.under });
  $('#hints').innerHTML = h.length ? `<ul class="hints" aria-label="予想の手がかり">${h.map((x) => `<li>${x.text}</li>`).join('')}</ul>` : '';
}
const params = new URLSearchParams(location.search);
let sc = ['fld', 'htd'].includes(params.get('sc')) ? params.get('sc') : 'rain';
let list = [], n = 0;
// 出題の順番と位置は、地図の画面と行き来しても崩れないようにタブの中だけで覚える
const save = () => { try { sessionStorage.setItem('fs-street', JSON.stringify({ sc, list: list.map((p) => p.road), n })); } catch {} };
const load = () => { try { return JSON.parse(sessionStorage.getItem('fs-street') ?? 'null'); } catch { return null; } };

// 道の向き（東から反時計回りのラジアン）→ ストリートビューの向き（北から時計回りの度）
export const toHeading = (rad) => (((90 - (rad * 180) / Math.PI) % 360) + 360) % 360;
// 方角の名前（8方位）
export const dirName = (deg) => ['北', '北東', '東', '南東', '南', '南西', '西', '北西'][Math.round(deg / 45) % 8];
// 最初の向きの札（地図の外に置く。埋め込みの地図の上には重ねない）
function showDir(deg) {
  $('#dir').innerHTML = `<svg width="40" height="40" viewBox="-22 -22 44 44" aria-hidden="true"><circle r="20" fill="none" stroke="currentColor" opacity=".35"/><text y="-11" text-anchor="middle" font-size="9" fill="currentColor">北</text><g transform="rotate(${deg.toFixed(0)})"><path d="M0 -15 L6 4 L0 0 L-6 4 Z" fill="#e53935"/></g></svg>
  <span>最初は${dirName(deg)}向き。地図は上が北です。</span>`;
}

function setSc(next, keep = false) {
  sc = next;
  document.querySelectorAll('.seg button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.sc === sc)));
  const spots = S.spots.filter((p) => p.sc === sc), saved = load();
  if (keep && saved?.sc === sc) { list = saved.list.map((r) => spots.find((p) => p.road === r)).filter(Boolean); n = saved.n; }
  if (!keep || !list.length) { list = spots.sort(() => Math.random() - 0.5); n = 0; }
  // ?road= で来た時は、その地点を最初に出す
  const want = Number(params.get('road'));
  if (keep && Number.isFinite(want)) { const k = list.findIndex((p) => p.road === want); if (k >= 0) n = k; }
  show();
}
function show() {
  const p = list[n % list.length];
  save();
  $('#count').textContent = `${(n % list.length) + 1} / ${list.length} か所`;
  $('#name').textContent = p.name;
  showDir(toHeading(p.heading));
  $('#q').textContent = questionText(sc);
  $('#look').textContent = `ふだんの景色です。見回して、${SCENARIOS[sc].when}を想像してください。`;
  showHints(p);
  // ①通る／通らない → ②どのくらい浸水する？ → 答えは地図の画面へ
  // ①通る／通らない → ②水はどこまで来る？（①のボタンは押された状態で残す） → 答えは地図の画面へ
  const box = $('#choices');
  const goRow = (go = null) => `<div class="choices go">${GO.map((g, k) => `<button data-g="${k}"${go === null ? '' : ` aria-pressed="${go === k}" disabled`}>${g}</button>`).join('')}</div>`;
  box.innerHTML = goRow();
  box.querySelectorAll('button').forEach((b) => (b.onclick = () => {
    const go = Number(b.dataset.g);
    box.innerHTML = `${goRow(go)}<p class="q q2">${depthQuestion}</p><div class="choices four">${depthChoicesHtml(sc)}</div>`;
    box.querySelectorAll('.choices.four button').forEach((c) => (c.onclick = () => { n++; save(); location.href = `./#a=${sc}-${p.road}-${go}-${c.dataset.c}`; }));
  }));
  const sv = $('#sv'), gm = $('#gmap');
  if (!KEY || KEY.startsWith('__')) {
    sv.innerHTML = '<div class="empty">街の画像は準備中です。地図のクイズは使えます。</div>';
    gm.innerHTML = '<div class="empty">地図は準備中です。</div>';
  } else {
    const u = new URL('https://www.google.com/maps/embed/v1/streetview');
    u.search = new URLSearchParams({ key: KEY, location: `${p.lat},${p.lng}`, heading: toHeading(p.heading).toFixed(0), pitch: '0', fov: '90', language: 'ja', region: 'JP' });
    sv.innerHTML = `<iframe title="${p.name} の Google ストリートビュー" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen src="${u}"></iframe>`;
    // 横に置く地図は Google の地図だけ（規約: ストリートビューと Google 以外の地図を同じ画面に置かない）。出題の地点に印
    const g = new URL('https://www.google.com/maps/embed/v1/place');
    g.search = new URLSearchParams({ key: KEY, q: `${p.lat},${p.lng}`, zoom: '17', language: 'ja', region: 'JP' });
    gm.innerHTML = `<iframe title="${p.name} の場所（Google マップ）" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" src="${g}"></iframe>`;
  }
}
document.querySelectorAll('.seg button').forEach((b) => (b.onclick = () => setSc(b.dataset.sc)));
$('#reset').onclick = () => show();
$('#skip').onclick = () => { n++; show(); };
setSc(sc, true);
loadGround(B).then((g) => { ground = g; if (list.length) showHints(list[n % list.length]); });
