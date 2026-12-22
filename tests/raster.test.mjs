import test from 'node:test';
import assert from 'node:assert/strict';
import { fillRing, scanGml } from '../lib/raster.mjs';
import { parseFloodGml, floodIndex } from '../lib/flood.mjs';
const R = { north: 1, west: 0, dLat: 0.1, dLng: 0.1, w: 10, h: 10 };
const wb = (rank, pts, after) => `<wtr:WaterBody gml:id="a">${after ? '' : `<uro:rank codeSpace="x">${rank}</uro:rank>`}<gml:exterior><gml:LinearRing><gml:posList>${pts.map(([a, b]) => `${a} ${b} 1`).join(' ')}</gml:posList></gml:LinearRing></gml:exterior>${after ? `<uro:rank codeSpace="x">${rank}</uro:rank>` : ''}</wtr:WaterBody>`;
const A = [[0.2, 0.2], [0.8, 0.25], [0.7, 0.9], [0.2, 0.2]], C = [[0.1, 0.4], [0.5, 0.4], [0.5, 0.95], [0.1, 0.95], [0.1, 0.4]];
test('升目の塗りは、点ごとに多角形を引く今までの方法と同じ（重なりは深い方・rank が後ろでも同じ）', () => {
  const xml = wb(2, A, false) + wb(3, C, true), at = floodIndex(parseFloodGml(xml));
  for (const step of [1 << 25, 40]) {
    const px = new Uint8Array(100); scanGml(Buffer.from(xml), (r, ring) => fillRing(px, R, ring, r), step);
    for (let y = 0; y < 10; y++) for (let x = 0; x < 10; x++) assert.equal(px[y * 10 + x], at(1 - (y + 0.5) * 0.1, (x + 0.5) * 0.1), `${x},${y} step ${step}`);
  }
});
