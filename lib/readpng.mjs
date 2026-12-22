// 8bit グレースケールの PNG を画素の並びに戻す（テストと道具用・ブラウザでは canvas で読む）
import { inflateSync } from 'node:zlib';
export function readGray(b) {
  let i = 8, w = 0, h = 0; const id = [];
  while (i < b.length) { const n = b.readUInt32BE(i), t = b.toString('latin1', i + 4, i + 8), d = b.subarray(i + 8, i + 8 + n); if (t === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); if (d[8] !== 8 || d[9] !== 0) throw new Error('8bit グレースケールではない'); } if (t === 'IDAT') id.push(d); i += 12 + n; }
  const raw = inflateSync(Buffer.concat(id)), o = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) { if (raw[y * (w + 1)] !== 0) throw new Error('フィルタ付きの行は読めない'); o.set(raw.subarray(y * (w + 1) + 1, (y + 1) * (w + 1)), y * w); }
  return { w, h, at: (x, y) => o[y * w + x] };
}
