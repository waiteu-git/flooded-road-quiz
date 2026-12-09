// クイズの判定と出題・車の絵（純関数・ブラウザとテストの両方から読む）

// 浸水深の色（国交省『水害ハザードマップ作成の手引き』の6段階の配色に近い色）。0 は想定なし
export const RANK_COLORS = ['#9aa3b2', '#f7f5a9', '#ffd8c0', '#ffb7b7', '#ff9191', '#f285c9', '#dc7adc'];
export const RANK_LABELS = ['想定なし', '0.5m未満', '0.5〜3m', '3〜5m', '5〜10m', '10〜20m', '20m以上'];
export const RANK_RANGE = [[0, 0], [0, 0.5], [0.5, 3], [3, 5], [5, 10], [10, 20], [20, 20]];

// 想定ごとの表: k=区間の何番目の値か・ranges=区分ごとの深さの幅(m)・labels・colors
export const SCENARIOS = {
  fld: { k: 3, means: ['', '30cmで車は走れない', '車が浮く・床上まで', '2階の床下まで', '2階が沈む', '3階まで', '4階以上まで'], label: '川の氾濫', when: '川が氾濫した時', then: '川があふれたら', long: '川の氾濫（PLATEAU・東京都が管理する川・想定最大規模）', note: 'この想定は、隅田川と江東区内の川（江東内部河川）があふれた場合です。荒川など国が管理する川の氾濫は入っていません。深さは0.5〜3mのような幅で示しています。',
    noteSrc: { title: '東京都建設局『洪水浸水想定区域図に関するQ&A』（令和8年3月）', page: 'PDF 8頁', url: 'https://www.kensetsu.metro.tokyo.lg.jp/river/chusho_seibi/panhulink/menu' },
    ranges: RANK_RANGE, labels: RANK_LABELS, colors: RANK_COLORS },
  htd: { k: 4, means: ['', '30cmで車は走れない', '車が浮く・床上まで', '2階の床下まで', '2階が沈む', '3階まで', '4階以上まで'], label: '高潮', when: '高潮の時', then: '高潮が来たら', long: '高潮（PLATEAU・東京都の想定・令和6年12月）', note: '室戸台風級の台風で堤防が壊れる最大の想定です。深さは0.5〜3mのような幅で示しています。',
    ranges: RANK_RANGE, labels: RANK_LABELS, colors: RANK_COLORS },
  rain: { k: 6, label: '大雨', when: '大雨の時', then: '大雨が降ったら', long: '大雨（東京都 浸水予想区域図・江東内部河川と隅田川の流域）', noteSrc: { title: '東京都建設局『浸水予想区域図に関するQ&A集』（令和6年2月）', page: 'PDF 4頁', url: 'https://www.kensetsu.metro.tokyo.lg.jp/river/chusho_seibi/panhulink/menu' },
    note: '下水からあふれる水の東京都の想定です（隅田川の流域は川からの水も含みます）。深さは10m四方ごとの値です。道は区間ごとに一番深い値で塗っています。',
    ranges: [[0, 0.1], [0.1, 0.3], [0.3, 0.5], [0.5, 1], [1, 2], [2, 5]], labels: ['10cm未満', '10〜30cm', '30〜50cm', '50cm〜1m', '1〜2m', '2m以上'],
    // 色＝車にとっての危なさ（黄緑＝タイヤの下・黄＝走れなくなる・橙＝浮く・赤＝胸まで・紫＝1階が沈む）。青は川・運河の色なので使わない
    colors: ['#9aa3b2', '#c5e384', '#ffd54f', '#ff8a50', '#e53935', '#8e24aa'],
    means: ['', 'タイヤの下まで', '走るのが難しい', '車が浮く', '大人の腰〜胸', '1階が沈む'] },
};
// 区間 r のこの想定での値（-1 は範囲外）
export const valueOf = (r, sc) => (r[SCENARIOS[sc].k] ?? -1);

export const SOURCES = {
  tebiki: { title: '国土交通省『水害ハザードマップ作成の手引き』（令和8年5月）', page: '本文80頁', url: 'https://www.mlit.go.jp/river/basic_info/jigyo_keikaku/saigai/tisiki/hazardmap/pdf/suigai_hazardmap_tebiki.pdf',
    quote: '浸水深が 30cm 以上では車の走行が困難となり、50cm 以上では車が浮いたり、パワーウィンドウ車では車内に閉じ込められたりする' },
  chirashi: { title: '内閣府・警察庁・消防庁・国土交通省・気象庁『レベル5大雨特別警報が発表されたときの車運転の注意点』', url: 'https://www.bousai.go.jp/fusuigai/pdf/keiho_unten.pdf',
    quote: '車はわずか30cm程度の浸水でも走行不能になる場合があります' },
};

// 答え（では、この道に車で入る？）: pass=true は「この想定では浸水しない」。lo〜hi は想定の深さの幅(m)・label はその名前
export function judge(lo, hi, under, label) {
  if (lo >= 3) return { pass: false, head: '通れない', why: [`想定は${label}。車ごと沈む深さです。車での移動はやめて、浸水が始まる前に高い所へ避難します。`], src: 'tebiki' };
  if (lo >= 0.5) return { pass: false, head: '通れない', why: [`想定は${label}。50cm以上で車は浮き、ドアも開きにくくなります。`], src: 'tebiki' };
  if (lo >= 0.3) return { pass: false, head: '通れない', why: [`想定は${label}。30cm以上で車は走るのが難しくなります。`], src: 'tebiki' };
  if (hi > 0.1) return { pass: false, head: '通らない', why: [`想定は${label}。水の深さは外から見分けにくく、急に深くなる所もあります。冠水した道には入らないのが基本です。`], src: 'chirashi' };
  if (under) return { pass: false, head: '大雨の時は通らない', why: ['この想定では浸水しません。ただ、ここは周りより低いアンダーパスです。大雨の時は水がたまりやすく、冠水していたら入らないのが基本です。'], src: 'chirashi' };
  return { pass: true, head: 'この想定では浸水しない道', why: ['側溝・下水や想定にない川から水があふれることもあります。冠水していたら引き返します。'], src: 'tebiki' };
}

// 問いは2段: ①「〇〇の時、あなたならこの道を通りますか？」（通る／通らない）②「どのくらい浸水すると思う？」（車の部位と深さ）
export const GO = ['通る', '通らない'];
export const CHOICES = [
  { label: 'ほとんど来ない', sub: '10cm未満', lo: 0, hi: 0.1, level: 0.04, color: '#9fb4c8' },
  { label: 'タイヤの下の方', sub: '10〜30cm', lo: 0.1, hi: 0.3, level: 0.2, color: '#c5e384' },
  { label: '床からドアの下', sub: '30〜50cm', lo: 0.3, hi: 0.5, level: 0.4, color: '#ffd54f' },
  { label: '車が浮くほど', sub: '50cm以上', lo: 0.5, hi: Infinity, level: 0.75, color: '#ff8a50' },
];
// 川の氾濫・高潮の深さの4択。データの区切り（0.5m未満／0.5〜3m／3〜5m…）に合わせ、絵は家にする
export const CHOICES_DEEP = [
  { label: '50cm未満', sub: '', lo: 0, hi: 0.5, level: 0.3, color: '#f7f5a9' },
  { label: '50cm〜3m', sub: '1階まで', lo: 0.5, hi: 3, level: 1.8, color: '#ffd8c0' },
  { label: '3〜5m', sub: '2階の床下まで', lo: 3, hi: 5, level: 4, color: '#ffb7b7' },
  { label: '5m以上', sub: '', lo: 5, hi: Infinity, level: 6.4, color: '#f285c9' },
];
export const choicesFor = (sc) => (sc === 'rain' ? CHOICES : CHOICES_DEEP);
export const choiceText = (k, sc = 'rain') => { const c = choicesFor(sc)[k]; return c.sub ? `${c.label}（${c.sub}）` : c.label; };
// 深さの4択のボタン（地図の画面とストリートビューの画面で共通）
export function depthChoicesHtml(sc) {
  const deep = sc !== 'rain';
  return choicesFor(sc).map((c, k) => `<button data-c="${k}">${deep ? houseMini(c.level, c.color) : carMini(c.level, c.color)}<b>${c.label}</b><span class="cm">${c.sub}</span></button>`).join('');
}
export const questionText = (sc) => `${SCENARIOS[sc].when}、あなたならこの道を通りますか？`;
export const depthQuestion = '水はどこまで来ると思いますか？';
// 深さの幅と重なる選択肢（深さの予想として合っているもの）
export function rightChoices(lo, hi, sc = 'rain') {
  if (hi <= 0) return [0];
  return choicesFor(sc).map((c, i) => (c.lo < hi && lo < c.hi ? i : -1)).filter((i) => i >= 0);
}

// 選択肢の小さな2階建ての家の絵（水位つき・高さ約7m を 40 で描く）
export function houseMini(level, color = '#3d8bfd') {
  const G = 42, u = 36 / 7, y = Math.max(2, G - level * u);
  return `<svg viewBox="0 0 80 44" width="64" height="35" aria-hidden="true"><path d="M24 ${G} L24 ${G - 22} L40 ${G - 36} L56 ${G - 22} L56 ${G} Z" fill="#cbd5e1"/><path d="M24 ${G - 15} L56 ${G - 15}" stroke="#8a97a8" stroke-width="1.5"/><rect x="0" y="${y}" width="80" height="${44 - y}" fill="${color}" opacity=".8"/></svg>`;
}
// 選択肢の小さな車の絵（水位つき）
export function carMini(level, color = '#3d8bfd') {
  const G = 40, y = G - Math.min(level, 0.9) * 40;
  return `<svg viewBox="0 0 80 44" width="64" height="35" aria-hidden="true"><path d="M12 ${G - 6} L12 ${G - 14} L24 ${G - 16} L32 ${G - 26} L54 ${G - 26} L62 ${G - 16} L70 ${G - 14} L70 ${G - 6} Z" fill="#cbd5e1"/><rect x="0" y="${y}" width="80" height="${44 - y}" fill="${color}" opacity=".8"/></svg>`;
}

export function depthOf(r, sc) {
  const S = SCENARIOS[sc], v = valueOf(r, sc);
  if (v < 0) return null;
  const none = v === 0 && sc !== 'rain';
  const [lo, hi] = none ? [0, 0] : S.ranges[v];
  return { v, lo, hi, label: none ? '想定なし' : S.labels[v], color: S.colors[v] };
}
export function judgeRoad(r, sc) {
  const d = depthOf(r, sc);
  return d ? judge(d.lo, d.hi, !!r[2], d.label) : null;
}
// 選んだ答え（CHOICES の番号）が正解か
export function rightOf(r, sc) { const d = depthOf(r, sc); return d ? rightChoices(d.lo, d.hi, sc) : []; }
// ①の答え合わせ: 'ok'（合っている）・'safe'（浸水しない道で「通らない」＝慎重な判断なので正解に数える）・'ng'
// 通る（0）が正解になるのは、手引きの基準で入ってよい時だけ
export function goResult(r, sc, go) {
  const j = judgeRoad(r, sc);
  if (!j) return 'ng';
  if ((go === 0) === j.pass) return 'ok';
  return j.pass && go === 1 ? 'safe' : 'ng';
}
export function isRightGo(r, sc, go) { return goResult(r, sc, go) !== 'ng'; }
// ②の正解: 想定の深さの幅と重なる選択肢
export function isRightDepth(r, sc, k) { return rightOf(r, sc).includes(k); }
// 背景色に対して読める文字色
export function textOn(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.25 ? '#1d2330' : '#ffffff';
}
// 区間の分類（出題のばらけ方に使う）
export function classify(r, sc) {
  const S = SCENARIOS[sc], v = valueOf(r, sc);
  if (v < 0) return null;
  const [lo, hi] = S.ranges[v];
  if (hi <= 0.1) return r[2] ? 'under' : 'none';
  return lo >= 0.5 ? 'deep' : 'shallow';
}

// 1回の問題数（10問は長い＝約3分で結果まで届くように5問）
export const QUIZ_N = 5;

// 出題地点の候補から n 問を選ぶ: 写真のある地点を先に全部入れ、残りは深さの区分が重ならないように足す。
// 1問目は写真のある地点・2問目からは混ぜる。hasPhoto(i)・klass(i) は呼ぶ側が渡す（純関数のまま）
export function pickSpots(cands, hasPhoto, klass, rnd = Math.random, n = QUIZ_N) {
  const photos = shuffle(cands.filter(hasPhoto), rnd), rest = shuffle(cands.filter((i) => !hasPhoto(i)), rnd);
  const out = photos.slice(0, n);
  while (out.length < n && rest.length) {
    const have = new Set(out.map(klass));
    const k = rest.findIndex((i) => !have.has(klass(i)));
    out.push(rest.splice(k >= 0 ? k : 0, 1)[0]);
  }
  // 区分が1つだけになったら、最後の1問を別の区分に替える（全部「深い」だと「通らない」を押すだけになる）
  if (new Set(out.map(klass)).size === 1) {
    const k = rest.findIndex((i) => klass(i) !== klass(out[0]));
    if (k >= 0 && out.length > 1) out[out.length - 1] = rest[k];
  }
  const [first, ...others] = out;
  return first === undefined ? [] : [first, ...shuffle(others, rnd)];
}

// 10問を選ぶ（地点の一覧が無い時の予備）: 名前のある道から、深さの区分がばらけるように（想定なし・アンダーパス・浅い・深い）
export function pickQuiz(roads, sc, rnd = Math.random, n = 10) {
  const named = roads.map((r, i) => [r, i]).filter(([r]) => r[0] > 0 && r[5].length >= 6);
  const bucket = (key) => shuffle(named.filter(([r]) => classify(r, sc) === key).map(([, i]) => i), rnd);
  const b = { none: bucket('none'), under: bucket('under'), shallow: bucket('shallow'), deep: bucket('deep') };
  const plan = ['none', 'none', 'under', 'shallow', 'shallow', 'shallow', 'deep', 'deep', 'deep', 'deep'];
  const out = [];
  const used = new Set();
  for (const key of plan.slice(0, n)) {
    const src = b[key].length ? b[key] : [...b.deep, ...b.shallow, ...b.none];
    const i = src.find((x) => !used.has(x));
    if (i !== undefined) { used.add(i); out.push(i); }
  }
  return shuffle(out, rnd);
}
function shuffle(a, rnd) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

// 車の横からの絵に、想定の深さの水を重ねる（1m = 100px・地面 y=190）。上下の区間は薄い水で示す
export function carSvg(lo, hi, name) {
  const G = 190, px = (m) => G - m * 100;
  const rank = hi <= 0 ? 0 : 1;
  const top = Math.max(px(hi), 0);
  const water = rank === 0 ? '' :
    `<rect x="0" y="${top}" width="470" height="${G - top}" fill="#3d8bfd" opacity=".28"/>` +
    (lo > 0 ? `<rect x="0" y="${Math.max(px(lo), 0)}" width="470" height="${G - Math.max(px(lo), 0)}" fill="#3d8bfd" opacity=".45"/>` : '');
  // 目盛りの字は車の右の空き（x 340〜462）に置く。30cm と 50cm の線は 20 しか離れないので、50cm は線の上・30cm は線の下に書く
  const mark = (m, t, below) => `<line x1="8" x2="462" y1="${px(m)}" y2="${px(m)}" stroke="currentColor" stroke-dasharray="5 4" opacity=".7"/><text x="462" y="${below ? px(m) + 22 : px(m) - 5}" text-anchor="end" font-size="22" fill="currentColor">${t}</text>`;
  const label = rank === 0 ? '想定なし' : `想定 ${name}${hi > 1.9 ? '・絵の上より深い' : ''}`;
  return `<svg class="car" viewBox="0 0 470 200" role="img" aria-label="車の横からの絵と、${label}の水の高さ">
  <rect x="0" y="${G}" width="470" height="10" fill="currentColor" opacity=".25"/>
  <path d="M70 ${G - 32} L70 ${G - 70} Q72 ${G - 82} 92 ${G - 84} L128 ${G - 88} L160 ${G - 132} Q166 ${G - 140} 180 ${G - 140} L250 ${G - 140} Q262 ${G - 140} 270 ${G - 130} L300 ${G - 90} L318 ${G - 86} Q330 ${G - 82} 330 ${G - 70} L330 ${G - 32} Z" fill="#6c7a91" stroke="#2f3a4d" stroke-width="2"/>
  <path d="M138 ${G - 88} L166 ${G - 128} L212 ${G - 128} L212 ${G - 88} Z M220 ${G - 88} L220 ${G - 128} L258 ${G - 128} L286 ${G - 88} Z" fill="#cfe3ff" opacity=".85"/>
  <line x1="215" y1="${G - 88}" x2="215" y2="${G - 36}" stroke="#2f3a4d" stroke-width="1.5"/>
  <circle cx="115" cy="${G - 32}" r="31" fill="#222"/><circle cx="115" cy="${G - 32}" r="13" fill="#999"/>
  <circle cx="285" cy="${G - 32}" r="31" fill="#222"/><circle cx="285" cy="${G - 32}" r="13" fill="#999"/>
  ${water}
  ${mark(0.3, '30cm', true)}${mark(0.5, '50cm')}
  <text x="10" y="24" font-size="20" font-weight="700" fill="currentColor">${label}</text>
</svg>`;
}

// 水位 h(m) の時の車の状態（3D の札）。出典＝国交省の手引き（30cm・50cm）と5省庁のチラシ
// 開いた時に水位を上げる道のり（速すぎると、状態の文と色が変わるのが見えない）:
// 状態の文が変わる水位ごとに hold 秒止めて、読めるようにする。t（秒）→ { h: 水位, done: 上げ終わったか }
export const STATUS_STEPS = [0.1, 0.3, 0.5, 1, 2];
export function riseAt(goal, t, hold = 1.1) {
  const pts = [0, ...STATUS_STEPS.filter((s) => s < goal - 0.02), goal];
  let t0 = 0;
  for (let k = 1; k < pts.length; k++) {
    const a = pts[k - 1], b = pts[k], d = 0.9 + 0.6 * (b - a);
    if (t < t0 + d) { const u = Math.max(0, (t - t0) / d); return { h: a + (b - a) * u * u * (3 - 2 * u), done: false }; }
    t0 += d;
    if (k < pts.length - 1) { if (t < t0 + hold) return { h: b, done: false }; t0 += hold; }
  }
  return { h: goal, done: true };
}
export function statusAt(h) {
  if (h < 0.1) return 'ほとんど水が来ない';
  if (h < 0.3) return 'タイヤの下まで。浅く見えても入らない';
  if (h < 0.5) return '30cm以上。車は走るのが難しくなる';
  if (h < 1) return '50cm以上。車が浮き、ドアが開きにくくなる';
  if (h < 2) return '大人の腰から胸まで。車ごと流されることがある。水に近づかない';
  return '1階が沈む深さ。浸水の前に高い所へ避難する';
}
// 深さの区分に、選択肢の言葉を添える（例: 50cm〜1m（＝車が浮くほど））
// 川の氾濫・高潮は選択肢の名前が数字なので、言葉（1階まで など）がある時だけ添える
export function depthWords(lo, hi, sc = 'rain') {
  const k = rightChoices(lo, hi, sc);
  if (k.length !== 1) return '';
  const c = choicesFor(sc)[k[0]];
  return sc === 'rain' ? c.label : c.sub;
}
