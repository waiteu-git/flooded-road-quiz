// 東京都「浸水予想区域図（改定）浸水深・地盤高データ」（CSV・約10m 升目の中心点・浸水深 m）を引く（純関数）
// 升目は 緯度 1/12000 度・経度 1/8000 度（点はその中心）。点の無い所は範囲外（undefined）
export const RAIN_BINS = [0.1, 0.3, 0.5, 1, 2]; // 区分の境目（m）→ 0:<10cm 1:10〜30cm 2:30〜50cm 3:50cm〜1m 4:1〜2m 5:2m以上
export const rainBin = (d) => { let b = 0; while (b < RAIN_BINS.length && d >= RAIN_BINS[b]) b++; return b; };

// 複数の流域の CSV を同じ grid に足す時は、重なる升目で深い方を残す。ground を渡すと地盤高(m)も升目ごとに覚える
export function parseRainCsv(text, grid = new Map(), ground = null) {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/);
  const head = lines[0].split(',');
  const iD = head.indexOf('浸水深'), iLa = head.indexOf('緯度'), iLn = head.indexOf('経度'), iG = head.indexOf('地盤高');
  if (iD < 0 || iLa < 0 || iLn < 0) throw new Error('列（浸水深・緯度・経度）が見つかりません');
  for (let i = 1; i < lines.length; i++) {
    const c = lines[i].split(',');
    if (c.length <= iLn) continue;
    const d = Number(c[iD]), la = Number(c[iLa]), ln = Number(c[iLn]);
    if (!Number.isFinite(d) || !Number.isFinite(la) || !Number.isFinite(ln)) continue;
    const k = Math.floor(la * 12000) * 1e7 + Math.floor(ln * 8000), old = grid.get(k);
    if (old === undefined || d > old) grid.set(k, d);
    if (ground && iG >= 0) { const g = Number(c[iG]); if (Number.isFinite(g)) ground.set(k, g); }
  }
  return grid;
}
export const rainIndex = (grid) => (lat, lng) => grid.get(Math.floor(lat * 12000) * 1e7 + Math.floor(lng * 8000));

// 升目の鍵 ↔ 番号
export const cellKey = (lat, lng) => Math.floor(lat * 12000) * 1e7 + Math.floor(lng * 8000);
