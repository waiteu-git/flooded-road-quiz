# 出所の記録

この道、通れる？
Copyright 2026 waiteu

コードは Apache License 2.0 で公開し、条文は `LICENSE` にある。`site/data/` の加工データは、下の元データの条件に従う。

## データ

| ファイル | 元のデータ | 条件 |
|---|---|---|
| `site/data/roads.json` | 道路は © OpenStreetMap contributors。道ごとの深さの区分は、PLATEAU の浸水想定と東京都の浸水予想区域図から作った | Open Database License 1.0。OpenStreetMap を元にした加工データなので、ODbL で提供する |
| `site/data/bus.json` | 都営バスの停留所・路線・便の数（東京都交通局 バス関連情報）。路線の橋の印は © OpenStreetMap contributors の道路から付けた | ODbL 1.0。停留所と路線には CC BY 4.0 の出典の表示も要る |
| `open-data/` | 道の区間と都営バスののりばに、浸水の想定を結び付けた物 | ODbL 1.0。元のデータの出典の表示も要る |
| `site/data/road-aux.json` | 道の一方通行と橋の印。© OpenStreetMap contributors の道路から作った | ODbL 1.0 |
| `site/data/flood10.png` | PLATEAU の浸水想定（川の氾濫・高潮）を約10m四方の格子に加工した | PLATEAU サイトポリシー |
| `site/data/spots.json` | クイズの地点の近くの建物は PLATEAU、道は OpenStreetMap、避難所は国土地理院の指定避難所データ | ODbL 1.0。道を含むためで、建物と避難所はそれぞれの出典の条件にも従う |
| `site/data/base.json` | PLATEAU の土地利用・関連データセット（水面・緑地・町丁目・鉄道・区の境界） | PLATEAU サイトポリシー |
| `site/data/rain10.png`・`site/data/ground10.png` | 東京都の浸水予想区域図の浸水深と地盤高 | CC BY 4.0 |

### 出典の表示

- 国土交通省 3D都市モデル PLATEAU 江東区（2025年度）（https://www.geospatial.jp/ckan/dataset/plateau-13108-koto-ku-2025 ）を加工して作成。PLATEAU サイトポリシー（https://www.mlit.go.jp/plateau/site-policy/ ）に従って利用している。
- 「浸水予想区域図（改定）江東内部河川流域・隅田川及び新河岸川流域 浸水深・地盤高データ」、東京都、クリエイティブ・コモンズ・ライセンス 表示 4.0 国際（https://creativecommons.org/licenses/by/4.0/deed.ja ）。東京都オープンデータカタログサイト（https://catalog.data.metro.tokyo.lg.jp/ ）から取得し、道ごとの区分と約10m四方の格子に加工した。東京都や区が作成したものではない。
- © OpenStreetMap contributors（https://www.openstreetmap.org/copyright ）。ODbL 1.0（https://opendatacommons.org/licenses/odbl/1-0/ ）。
- 東京都交通局・公共交通オープンデータ協議会、東京都交通局 バス関連情報（https://ckan.odpt.org/dataset/b_bus_gtfs_jp-toei ）、クリエイティブ・コモンズ・ライセンス 表示 4.0 国際（https://creativecommons.org/licenses/by/4.0/deed.ja ）。2026年12月24日に取得し、区の中の停留所と路線を取り出して加工した。
- 出典：国土地理院（「指定緊急避難場所・指定避難所データ」（https://hinanmap.gsi.go.jp/ ）の江東区の指定避難所を加工して作成）。国土地理院コンテンツ利用規約（https://www.gsi.go.jp/kikakuchousei/kikakuchousei40182.html ）に従って利用している。

車で走れる深さの目安は、国土交通省『水害ハザードマップ作成の手引き』（令和8年5月）と、内閣府・警察庁・消防庁・国土交通省・気象庁『レベル5大雨特別警報が発表されたときの車運転の注意点』の文を引いている。

## Google のサービス

`street.html` は、Google の Maps Embed API でストリートビューと Google マップをそのまま表示する。画像と地図には手を加えていない。利用には Google マップ／Google Earth 追加利用規約が適用される。API キーはこのリポジトリに入っていない。

## 作者の既存コードからの移植

`lib/flood.mjs` の `parseFloodGml` と `floodIndex` は、作者（waiteu）が別の非公開のプロジェクトで書いたコードから移した。作者は同じで、外部の OSS ではない。それ以外は、このリポジトリのために新しく書いた。

## 依存

Node.js と Python の標準の機能だけを使い、外部のパッケージは使わない。
