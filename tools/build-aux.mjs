#!/usr/bin/env node
// roads.json の区間に、一方通行と橋の印を付ける（区間の番号はそのまま・別ファイル）。
// 使い方: node tools/build-aux.mjs --osm <osm-roads.json> --roads site/data/roads.json --out site/data/road-aux.json
// oneway: 区間ごとに 1 文字。0＝両方向・1＝点の並びの向きだけ・2＝逆向きだけ／bridge: 1＝橋／links: 島どうしをつなぐ橋とトンネル [名前, 種別, 座標の差分, 一方通行, 橋]
import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { auxOf, linksOf } from '../lib/aux.mjs';
import { classOf } from '../lib/roads.mjs';

const { values: v } = parseArgs({ options: { osm: { type: 'string' }, roads: { type: 'string', default: 'site/data/roads.json' }, out: { type: 'string', default: 'site/data/road-aux.json' } } });
if (!v.osm) { console.error('使い方: --osm <osm-roads.json>'); process.exit(2); }
const D = JSON.parse(readFileSync(v.roads, 'utf8')), osm = JSON.parse(readFileSync(v.osm, 'utf8'));
const a = auxOf(D, osm);
if (a.missing) { console.error(`OSM に見つからない区間が ${a.missing} 本あります（roads.json と OSM の版が違います）`); process.exit(1); }
const links = linksOf(D, osm, classOf); // 区の境界の外（水の上）で落ちた、島どうしをつなぐ橋とトンネル
writeFileSync(v.out, JSON.stringify({ version: 1, attribution: '道路: © OpenStreetMap contributors（ODbL）', oneway: a.oneway, bridge: a.bridge, links }));
const c = (s, k) => [...s].filter((x) => x === k).length;
console.log(`区間 ${D.roads.length}・一方通行 ${c(a.oneway, '1') + c(a.oneway, '2')}・橋 ${c(a.bridge, '1')}・つなぎ直した橋とトンネル ${links.length} → ${v.out}`);
