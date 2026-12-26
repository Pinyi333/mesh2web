<p align="center">
  <img src=".github/assets/before-after.gif" width="720" alt="mesh2web の処理前後を並べて回転表示した同じ 3D モデル：左は 34.01 MB・348,288 三角形、右は 556 KB・77,600 三角形で、見た目はほぼ同じ">
</p>

<h1 align="center">mesh2web</h1>

<p align="center"><strong>34 MB の 3D モデルを、HTML 1 行で埋め込める 556 KB の Web コンポーネントに。</strong></p>

<p align="center">
  <a href="https://www.npmjs.com/package/@mesh2web/cli"><img src="https://img.shields.io/npm/v/@mesh2web/cli?label=npm&color=d4ff3a&labelColor=0b0b0c" alt="npm バージョン"></a>
  <a href="https://www.npmjs.com/package/@mesh2web/element"><img src="https://img.shields.io/npm/dm/@mesh2web/element?label=downloads&color=d4ff3a&labelColor=0b0b0c" alt="npm 月間ダウンロード数"></a>
  <a href="https://github.com/pinyi333/mesh2web/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/pinyi333/mesh2web/ci.yml?branch=main&label=CI&labelColor=0b0b0c" alt="CI の状態"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-efebe3?labelColor=0b0b0c" alt="MIT ライセンス"></a>
</p>

<p align="center">
  <a href="https://pinyi333.github.io/mesh2web/">公式サイト</a> ·
  <a href="https://pinyi333.github.io/mesh2web/studio/">Studio</a> ·
  <a href="#cli">CLI</a> ·
  <a href="#web-model">&lt;web-model&gt;</a> ·
  <a href="docs/integrations.md">連携ガイド（英語）</a> ·
  <a href="README.md">English</a> ·
  <a href="README.zh-TW.md">繁體中文</a>
</p>

```
34.0 MB → 556 KB   ·   348,288 → 77,600 triangles   ·   −98%   ·   2.9 s on slow 4G
```
<sub><code>test-assets/bad-knot.glb</code>（わざと雑に書き出したモデル）を <code>product</code> プリセットで処理した実測値です。すべてローカルで動作し、モデルがアップロードされることはありません。</sub>

## 30 秒で始める

**1. 最適化**（インストール不要）：

```bash
npx @mesh2web/cli optimize model.glb    # model.glb の隣に model.min.glb を出力します。model.glb は上書きされません
```

**2. 埋め込み**（script タグ 1 つと要素 1 つ）：

```html
<script type="module" src="https://cdn.jsdelivr.net/npm/@mesh2web/element@0.1/dist/web-model.js"></script>
<web-model src="model.min.glb" alt="モデルの説明" autorotate></web-model>
```

これだけです。ポスター優先の遅延読み込み、適応的な画質調整、アクセシブルな既定値が最初から入っています。GUI が好みなら、ファイルを [Studio](https://pinyi333.github.io/mesh2web/studio/) にドロップしてください。

---

Web に 3D を載せるときは、**書き出し → 最適化 → 埋め込み → 演出 → 操作 → 保守** という長い工程のどこかで必ずつまずきます。しかも工程ごとに必要な知識が違います。mesh2web は、この全工程を 1 本でカバーする、オープンでセルフホスト可能、フレームワーク不要のパイプラインです。

| パッケージ | 役割 |
|---|---|
| [`@mesh2web/cli`](packages/cli) | `inspect`、`optimize`、`build --watch`、CI 向けのサイズ・三角形数の予算チェック |
| [`@mesh2web/element`](packages/element) | `<web-model>`：ポスター優先・遅延読み込み・適応的で GSAP と相性のよい Web Component |
| [`@mesh2web/core`](packages/core) | パイプライン本体（Node とブラウザ両対応）。glTF-Transform と meshoptimizer が土台 |
| [`@mesh2web/presets`](packages/presets) | 最適化プリセット（`hero`、`product`、`ambient`）とライティングプリセット |
| [Studio](apps/studio) | ドラッグ＆ドロップの GUI。ブラウザ内で完結するため、モデルはアップロードされません |

## 実行例

```bash
npx @mesh2web/cli optimize robot.glb -o public/3d   # 既定のプリセット: product
```

```
robot.glb … clean → normals → simplify → fit-budget → textures → compress:meshopt → lod · 2.8s
  Size        34.01 MB → 556.0 KB  -98%
  Triangles   348,288 → 77,600  -78%
  Draw calls  2 → 1
  Load time   2.9 s slow 4G · 543 ms fast 4G
  → robot.glb 556.0 KB · 77,600 tris
  → robot.lod1.glb 274.6 KB · 38,800 tris
  → robot.lod2.glb 121.6 KB · 15,519 tris
  ✓ Within budget
```

あとは、生成された `robot.embed.html` を貼り付けるだけです。

```html
<script type="module" src="https://cdn.jsdelivr.net/npm/@mesh2web/element@0.1/dist/web-model.js"></script>

<web-model
  src="/3d/robot.glb"
  lod-src="/3d/robot.lod1.glb /3d/robot.lod2.glb"
  poster="/3d/robot.webp"
  alt="宙に浮かぶロボットのマスコット"
  lighting="studio-soft"
  autorotate
  loading="lazy"
></web-model>
```

<h2 id="cli">CLI</h2>

```bash
npm i -D @mesh2web/cli          # または npx @mesh2web/cli … で実行

mesh2web inspect  model.glb      # 健全性チェック：数量、テクスチャ、問題点と対処法
mesh2web optimize model.glb -p hero --poster
mesh2web init                    # mesh2web.config.json を作成
mesh2web build                   # フォルダ内を一括処理（予算超過なら終了コード 2）
mesh2web build --watch           # 保存のたびに再ビルド
mesh2web presets                 # プリセット一覧
mesh2web presets --json          # スクリプト向けにプリセット定義を出力
```

| フラグ | |
|---|---|
| `-p, --preset` | `hero` · `product`（既定）· `ambient` |
| `-o, --out` | 出力先ディレクトリ（既定は入力ファイルの隣。上書きになる `.glb` は `name.min.glb` として書き出します） |
| `--geometry` | `meshopt`（既定）· `draco` · `none` |
| `--ratio` / `--no-simplify` | 簡略化の目標（0〜1） |
| `--texture-size` / `--texture-format` | 例：`1024`、`webp` · `jpeg` · `png` · `ktx2` · `keep` |
| `--texture-mode` | KTX2 専用：`auto`（既定。カラーは ETC1S、法線マップは UASTC）· `etc1s` · `uastc` |
| `--no-lod` | LOD ファイルを作らない |
| `--max-size` / `--max-triangles` / `--max-texture-memory` | 予算（KB、三角形数、テクスチャ GPU メモリの MB）。超過すると終了コード `2` で終了します |
| `--no-fit` | 予算への自動調整をしない（三角形のための追加簡略化も、サイズやテクスチャメモリのためのテクスチャ縮小も行いません） |
| `--ar` | Android Scene Viewer 用の `name.ar.glb` と iOS Quick Look 用の `name.usdz`（`playwright-core` が必要）も出力し、埋め込みスニペットに `ar` を追加します |
| `--poster` | ヘッドレス Chromium で `<name>.webp` を描画します（`playwright-core` が必要） |
| `--public-path` | 埋め込みスニペットで使う URL の接頭辞 |
| `--json` | 機械可読な出力 |

**出力**：`name.glb`、`name.lodN.glb`、`name.report.json`、`name.report.html`（単体で開ける処理前後レポート）、`name.embed.html`。`--poster` を付けると `name.webp`、`--ar` を付けると `name.ar.glb` と `name.usdz` も出力されます。

**入力**：`.glb`、`.gltf`、`.obj`（+ `.mtl`）。FBX は、先に Blender（または FBX2glTF）で glTF に書き出してください。

### `mesh2web.config.json`

```json
{
  "input": "assets/3d/src",
  "output": "public/3d",
  "preset": "product",
  "publicPath": "/3d",
  "budget": { "maxSizeKB": 1500, "maxTriangles": 80000, "maxTextureMemoryMB": 16 },
  "textures": { "format": "ktx2", "maxSize": 2048 },
  "lod": [1, 0.5, 0.2],
  "poster": { "width": 1200, "format": "webp" },
  "ar": true,
  "overrides": { "hero-robot.glb": { "preset": "hero" } }
}
```

### プリセット

| プリセット | 用途 | 三角形の予算 | サイズの予算 | テクスチャ | LOD |
|---|---|---|---|---|---|
| `hero` | ファーストビューのビジュアル | 150k | 2.5 MB | 2048 px 以下の WebP | 1, 0.5 |
| `product` | 商品ビューア | 80k | 1.5 MB | 2048 px 以下の WebP | 1, 0.5, 0.2 |
| `ambient` | 背景の装飾 | 25k | 600 KB | 1024 px 以下の WebP | 1 |

### パイプラインの処理内容

1. **Inspect（検査）**：三角形数、ドローコール、テクスチャサイズと GPU メモリ、法線の欠落、非 PBR マテリアル、センチメートル単位のスケール、Z-up の兆候、未使用データを調べます。
2. **Clean（整理）**：重複排除、階層のフラット化、マテリアルごとのメッシュ結合、頂点の溶接、不要データの削除を行い、法線がなければ滑らかな法線を追加します。
3. **Simplify（簡略化）**：誤差の上限を指定して meshoptimizer で簡略化し、それでも予算を超える場合は*予算に合わせて調整*します。
4. **Textures（テクスチャ）**：リサイズして WebP（Node では `sharp`、Studio では OffscreenCanvas）に再エンコードするか、GPU 上でも圧縮されたままの **KTX2**（Basis Universal）にします。[KTX2 テクスチャ](#ktx2)を参照してください。サイズやテクスチャメモリの予算をまだ超えていて、その大半をテクスチャが占める場合は段階的に縮小し（2048 → 1024 → 512 px、それ以下にはしません）、レポートにもそう記録します。`--no-fit` で無効にできます。
5. **LOD**：性能の低い端末向けの簡略化バリアントです。テクスチャも一緒に小さくなる（比率 0.5 で 2048 px → 1024 px、0.2 で 512 px）ので、LOD はダウンロードも GPU メモリも実際に軽くなります。
6. **Compress（圧縮）**：`EXT_meshopt_compression`（既定）または Draco を使います。
7. **Report（レポート）**：処理前後の比較、テクスチャの GPU メモリ、推定読み込み時間を JSON と HTML で出力します。

<h3 id="ktx2">KTX2 テクスチャ</h3>

WebP や JPEG はダウンロードこそ小さいものの、GPU 上では生の RGBA に展開されます。2048 px のテクスチャ 1 枚で約 21 MB のビデオメモリを使います。KTX2 は GPU 上でも圧縮されたままなので約 4 分の 1 で済み、スマホでのフレーム落ちやタブの再読み込みを防げます。

```bash
mesh2web optimize robot.glb --texture-format ktx2 --max-texture-memory 16
```

生成した `bad-knot.glb`（35.7 MB、4096 px の PNG 1 枚）を `product` プリセットで処理した実測値：

| | WebP（既定） | KTX2 |
|---|---|---|
| ファイルサイズ | 556 KB | 926 KB |
| テクスチャ GPU メモリ | 21.3 MB | **5.3 MB** |
| 三角形 / ドローコール | 77,600 / 1 | 77,600 / 1 |

KTX2 は WebP よりダウンロードサイズがやや大きくなるので、大きなテクスチャを持つモデルや、1 ページで複数のモデルを使う場合に選んでください。カラーテクスチャには ETC1S（sRGB）、法線マップには滑らかさを保つため UASTC を使います。`<web-model>` は、KTX2 を使うモデルのときだけ Basis トランスコーダー（圧縮後で約 250 KB、既定では jsDelivr から）を読み込みます。エンコードには、Node でもブラウザでも [`ktx2-encoder`](https://github.com/gz65555/ktx2-encoder)（MIT）経由で Basis Universal エンコーダー（Apache-2.0）を使っています。

<h2 id="web-model">&lt;web-model&gt;</h2>

```bash
npm i @mesh2web/element
```
```js
import '@mesh2web/element'; // <web-model> を登録します
```

ビルド不要で CDN から直接読み込むこともできます（動作確認したバージョンを固定してください）：

```html
<!-- jsDelivr -->
<script type="module" src="https://cdn.jsdelivr.net/npm/@mesh2web/element@0.1/dist/web-model.js"></script>
<!-- または unpkg -->
<script type="module" src="https://unpkg.com/@mesh2web/element@0.1/dist/web-model.js"></script>
```

要素本体は **gzip で 5 KB** です。three.js（gzip で約 170 KB）は、モデルを表示する直前になって初めて別チャンクとして読み込まれます。

| 属性 | 既定値 | |
|---|---|---|
| `src` | | GLB / glTF の URL |
| `lod-src` | | 低ディテール版をスペース区切りで指定（高い順）。端末のランクに応じて選ばれます |
| `poster` | | すぐに表示され、モデルはその上にフェードインします |
| `alt` | | `aria-label` になります（`role="img"`） |
| `loading` | `lazy` | `lazy` · `eager` · `interaction`（「3D で見る」ボタンを表示） |
| `lighting` | `studio-soft` | `studio-soft` · `studio-hard` · `outdoor` · `neon` · `flat` |
| `controls` | `orbit` | `orbit` · `none` |
| `gesture` | `page-first` | `page-first`：指 1 本ならページをスクロール、横スワイプまたは指 2 本でモデルを回転、ホイールでのズームは Ctrl/⌘ を押したときだけ。`model-first`：すべての入力をモデルが受け取ります |
| `autorotate`, `autorotate-speed` | オフ, `12` | 単位は 1 秒あたりの度数。`prefers-reduced-motion` のときは無効になります |
| `camera-orbit` | `0 75 3.7` | `azimuth polar distance`（度、度、モデル半径の倍数） |
| `exposure` | プリセットごと | トーンマッピングの露出 |
| `shadow` | オン | `none` で接地影を消します |
| `quality` | `auto` | `auto` · `high` · `medium` · `low` |
| `disable-zoom` | | |
| `autoplay` | | 最初のアニメーションクリップを再生します |
| `draco-decoder-path` | gstatic CDN | Draco デコーダーをセルフホストします |
| `ktx2-transcoder-path` | jsDelivr（three.js の `libs/basis/`） | KTX2 トランスコーダーをセルフホストします。`WebModel.ktx2TranscoderPath` でまとめて全要素に設定できます |
| `ar` | | AR を開けるスマホ・タブレットで「あなたの空間で見る」ボタンを表示します |
| `ar-src` | `src` | Android Scene Viewer に渡す GLB（`--ar` の出力を使います。Meshopt・KTX2 は使えません） |
| `ios-src` | 必要に応じて生成 | iOS AR Quick Look 用の USDZ。指定しない場合は、読み込み済みのモデルをブラウザ内で変換します |
| `ar-placement` | `floor` | `floor` · `wall` |
| `ar-scale` | `auto` | `auto` は AR 内でユーザーがサイズを変更でき、`fixed` は実寸を保ちます |

**プロパティとメソッド**：`ready`（Promise）、`camera` `{ azimuth, polar, distance, fov }`、`animation` `{ progress, play(), pause(), duration, names }`、`exposure`、`scene`、`renderer`、`quality`、`reducedMotion`、`load()`、`invalidate()`、`renderOnce()`、`snapshot(type, quality)`、`arMode`（`quick-look` · `scene-viewer` · `null`）、`canActivateAR`、`activateAR()`、`exportUSDZ()`。

**イベント**：`load`、`progress`、`error`（`detail.code`：`no-webgl` · `load-failed`）、`quality-change`、`ar-status`（`session-started` · `failed`。キャンセルすると `detail.url` を自分で開けます）。

**スタイル**：`--web-model-aspect-ratio`（既定 `4 / 3`）、`--web-model-accent`、`--web-model-poster-fit`、`--web-model-fade`、さらに `::part(stage | poster | canvas | prompt | ar-button | progress)`。AR ボタンの中身を差し替えるには `slot="ar-button"` を使います。

**組み込みの動作**：変化があったときだけ描画し、画面外や非表示タブでは停止します。FPS が 30 を下回り続けるとピクセル比を下げ、WebGL が使えなければポスターを表示し続けます。矢印キーで回転（+/− でズーム）でき、表示領域をあらかじめ確保するのでレイアウトがずれません。

<h3 id="ar">AR</h3>

```bash
mesh2web optimize chair.glb --ar
```

```html
<web-model src="chair.glb" ar ar-src="chair.ar.glb" ios-src="chair.usdz" alt="オーク材の椅子"></web-model>
```

Android ではボタンから Google Scene Viewer が、iPhone と iPad では AR Quick Look が開きます。デスクトップでは非表示です。どちらも端末標準の AR ビューアなので、ページに WebXR のコードや追加ダウンロードは要りません。Scene Viewer は Meshopt も KTX2 も読めないため、`chair.ar.glb` は Draco と PNG/JPEG で作られます。`.usdz` は、要素がブラウザ内で使うのと同じ three.js エクスポーターで作られるので、`ios-src` は省略できます。

### GSAP でスクロールストーリーを作る

カメラの値はすべてただの数値なので、GSAP でそのままトゥイーンできます：

```js
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
gsap.registerPlugin(ScrollTrigger);

const model = document.querySelector('web-model');
await model.ready;

gsap.timeline({ scrollTrigger: { trigger: '#story', start: 'top top', end: '+=2000', scrub: true, pin: true } })
  .to(model.camera, { azimuth: 180, distance: 4 })
  .to(model.animation, { progress: 1 }, 0)
  .to(model, { exposure: 1.4 }, 0.5);
```

`ready` を待ち、モーション低減の設定も尊重する、オプションのブリッジも使えます：

```js
import { scrollModel } from '@mesh2web/element/gsap';
scrollModel(gsap, model, {
  scrollTrigger: { trigger: '#story', start: 'top top', end: '+=2000', scrub: true, pin: true },
  steps: [{ camera: { azimuth: 180, distance: 4 } }, { animation: { progress: 1 }, at: 0 }, { exposure: 1.4, at: 0.5 }],
});
```

### フレームワークとサイトビルダー

`<web-model>` は標準の Custom Element なので、React、Vue、Svelte、Astro でもラッパーなしで動きます。[`examples/with-react`](examples/with-react) を参照してください。

**Three.js**、**Webflow**、**Framer**、**WordPress** のステップバイステップのガイドは [docs/integrations.md](docs/integrations.md)（英語）にあります。

## Studio

[pinyi333.github.io/mesh2web/studio](https://pinyi333.github.io/mesh2web/studio/)：GLB、glTF（関連ファイルごと）、OBJ をドロップします。Studio は健全性チェックを行い、プリセットの選択や細かな調整ができ、カメラを同期した分割ビューで処理前後を比較できます。GLB、LOD、ポスター、埋め込みコード、レポートを zip で書き出せます。*Fine-tune* では、テクスチャを KTX2 に切り替えたり、AR ファイル（`.ar.glb` + `.usdz`）を zip に追加したりできます。処理はすべて、あなたのマシン上の Web Worker で実行されます。

## サンプル

| | |
|---|---|
| [`examples/basic`](examples/basic) | 最小限の埋め込み |
| [`examples/ar`](examples/ar) | Android と iOS での「あなたの空間で見る」 |
| [`examples/scroll-story-gsap`](examples/scroll-story-gsap) | GSAP ブリッジによる、ピン留め ScrollTrigger のストーリー |
| [`examples/product-viewer`](examples/product-viewer) | JS API で色違いとカメラ位置を切り替える |
| [`examples/with-react`](examples/with-react) | React から要素を使う |

## 開発

```bash
npm install
npm run assets     # CC0 のプロシージャルなテストモデルを生成
npm run build      # 要素、Studio のワーカーコア、docs の vendor ファイルをバンドル
npm test           # ユニットテスト（vitest）
npm run test:e2e   # KTX2 と AR を含むヘッドレス Chromium のテスト（playwright-core 用の Chromium が必要）
npm run dev        # http://127.0.0.1:5173/apps/docs/
npm run media      # README の GIF とソーシャルプレビューを再描画（ffmpeg が必要）
```

[CONTRIBUTING.md](CONTRIBUTING.md) もご覧ください。どこから手を付けるか迷ったら、[`good first issue`](https://github.com/pinyi333/mesh2web/labels/good%20first%20issue) ラベルを見てみてください。

## 他ツールとの比較

mesh2web は glTF-Transform と meshoptimizer の上に作られていて、`<model-viewer>` を置き換えるのではなく、その隣に並ぶものです。

| | mesh2web | glTF-Transform / gltfpack | `<model-viewer>` |
|---|---|---|---|
| 簡略化・圧縮・テクスチャのリサイズ | ✅ プリセット付き | ✅ 低レベルのフラグ | — |
| KTX2 テクスチャ | ✅ `--texture-format ktx2`、ブラウザでも可 | ✅（glTF-Transform では `toktx` バイナリが必要） | デコードのみ |
| サイズ・三角形・GPU メモリの予算で CI を失敗させる | ✅ 終了コード `2` | — | — |
| 処理前後のレポート（HTML + JSON） | ✅ | 統計のみ | — |
| モデルをローカルに留める GUI | ✅ Studio | — | オンラインエディタ |
| 埋め込めるビューア要素 | ✅ `<web-model>` | — | ✅ |
| ポスター優先の遅延読み込み、適応的な画質、LOD | ✅ | — | ポスター + 遅延読み込み |
| GSAP・スクロールストーリー向けの数値カメラ | ✅ | — | 文字列の属性 |
| AR（Scene Viewer、Quick Look） | ✅ `ar` + `--ar` で AR 用 GLB と USDZ を出力 | — | ✅（+ WebXR） |

**mesh2web を選ぶ場合**：雑な書き出しデータから、高速でスクロール連動する埋め込みまで 1 本のツールで済ませたいとき。AR 用ファイルも同じ工程で作れます。**`<model-viewer>` を選ぶ場合**：ページ内の WebXR AR が必要なとき。**glTF-Transform を直接使う場合**：自分でパイプラインを組むとき。

## ロードマップ

- [x] CLI：inspect、optimize、プリセット、予算、レポート、LOD、watch モード、ポスター
- [x] `<web-model>`：ポスター、遅延読み込み、適応的な画質、ライティングプリセット、ジェスチャー、a11y、GSAP ブリッジ
- [x] Studio：ブラウザ内での最適化、分割比較、zip 書き出し
- [x] KTX2 / Basis テクスチャ圧縮、テクスチャ GPU メモリの予算
- [x] AR：Scene Viewer + Quick Look、USDZ 出力
- [x] Studio での KTX2 と AR のオプション
- [ ] ページ内 WebXR AR
- [ ] 過度な簡略化を知らせる SSIM 視覚差分の警告
- [ ] WebGPU レンダラー、Blender アドオン、AI 生成メッシュの自動修復

## ライセンス

[MIT](LICENSE)。テストモデルはコードから生成しています（CC0）。[three.js](https://threejs.org)、[glTF-Transform](https://gltf-transform.dev)、[meshoptimizer](https://github.com/zeux/meshoptimizer)、[ktx2-encoder](https://github.com/gz65555/ktx2-encoder)（MIT）の上に構築されており、ktx2-encoder は [Basis Universal](https://github.com/BinomialLLC/basis_universal) エンコーダー（Apache-2.0）を同梱しています。
