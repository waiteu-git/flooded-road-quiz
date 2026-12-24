# 道とバス停の浸水の想定（オープンデータ）

公開されている浸水想定を、東京のある区の道の区間と、都営バスののりばに結び付けたデータ。GeoJSON なので地図のソフトでそのまま開ける。JSON-LD としても読めて、RDF に変換できる。

| ファイル | 中身 | 件数 |
|---|---|---|
| `roads.geojson` | 車道を、深さの区分が変わる所で切った区間 | 6,879 |
| `bus-stops.geojson` | 区の中にある都営バスののりば（平日に便のある所） | 520 |

深さは最大規模の想定で、予報ではない。バスが動くかどうかや、道が通れるかどうかは、このデータでは分からない。避難や外出の判断は、自治体のハザードマップと、その時の気象情報・避難情報に従ってほしい。

## 項目

<a id="rain_min_m"></a><a id="rain_max_m"></a><a id="rain_label"></a><a id="river_min_m"></a><a id="river_max_m"></a><a id="river_label"></a><a id="surge_min_m"></a><a id="surge_max_m"></a><a id="surge_label"></a>

### 深さ（2つのファイルに共通）

| 項目 | 意味 |
|---|---|
| `rain_min_m`・`rain_max_m`・`rain_label` | 大雨の時の深さの幅（m）と、区分の名前 |
| `river_min_m`・`river_max_m`・`river_label` | 川の氾濫。隅田川と江東内部河川の想定で、荒川など国が管理する川は入っていない |
| `surge_min_m`・`surge_max_m`・`surge_label` | 高潮 |

想定の範囲外は、`_min_m` と `_max_m` が `null` になる。「2m以上」のように上限の決まっていない区分は、`_max_m` だけが `null` になる。道の区間には一番深い区分を、のりばにはその場所のマス目（約10m四方）の区分を入れている。

<a id="road_class"></a><a id="underpass"></a><a id="bridge"></a>

### `roads.geojson`

| 項目 | 意味 |
|---|---|
| `id` | 区間の番号（`road/0` から） |
| `name` | 道の名前。無ければ `null` |
| `osm_way` | 元になった OpenStreetMap の道（way）の URL |
| `road_class` | 道の種別（OpenStreetMap の highway を6つにまとめた物） |
| `underpass`・`bridge` | アンダーパスかトンネル・橋なら `true`。橋の深さは、橋の下の値になっていることがある |

<a id="routes"></a><a id="weekday_trips"></a><a id="nearest_road"></a>

### `bus-stops.geojson`

| 項目 | 意味 |
|---|---|
| `id`・`gtfs_stop_id` | 都営バスの GTFS の `stop_id`。元の GTFS の時刻や運賃とつなげられる |
| `name`・`kana`・`platform` | 停留所の名前・読み・のりばの番号 |
| `routes` | 通る路線。本数の少ない経路だけが通る場合は、抜けることがある |
| `weekday_trips` | 平日（2027年1月12日のダイヤ）に通る便の数 |
| `nearest_road`・`osm_way` | 50m 以内で一番近い道の区間と、その OpenStreetMap の URL。無ければ `null` |

## 使い方の例

```bash
# 大雨の想定で 50cm 以上になるのりばの名前
jq -r '.features[].properties | select(.rain_min_m >= 0.5) | .name' bus-stops.geojson | sort -u
```

## 条件

2つのファイルは Open Database License 1.0（ODbL）で公開する。OpenStreetMap の道を元にしているため。使う時は、下の出典も書いてほしい。

- © OpenStreetMap contributors（https://www.openstreetmap.org/copyright ）
- 国土交通省 3D都市モデル PLATEAU 江東区（2025年度）を加工して作成（https://www.geospatial.jp/ckan/dataset/plateau-13108-koto-ku-2025 ）
- 「浸水予想区域図（改定）江東内部河川流域・隅田川及び新河岸川流域 浸水深・地盤高データ」、東京都、クリエイティブ・コモンズ・ライセンス 表示 4.0 国際（https://creativecommons.org/licenses/by/4.0/deed.ja ）を加工して作成
- 東京都交通局・公共交通オープンデータ協議会、東京都交通局 バス関連情報、クリエイティブ・コモンズ・ライセンス 表示 4.0 国際（https://creativecommons.org/licenses/by/4.0/deed.ja ）を加工して作成。2026年12月24日に取得（https://ckan.odpt.org/dataset/b_bus_gtfs_jp-toei ）

国や東京都、区、交通事業者が作成したものではない。データの内容について、交通事業者へ直接問い合わせることは控えてほしい。
