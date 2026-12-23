# 必殺技FX — koukaniFX スプライトシート 8パターン

4選手の**5発目（必殺パンチ）だけ**に出す演出。選手 × 命中（HIT） / ブロックされた（BLOCK）の 8 枚の
スプライトシートを、`assets/specfx/` に置いて `#specfx` キャンバスに重ねている。
通常パンチ（1〜4発目）には出ない。

## 元ツール・ライセンス

- **koukaniFX**（852話 さん / `@8co28`）https://852wa.github.io/koukaniFX/
  - リポジトリ: https://github.com/852wa/koukaniFX
  - コード: Apache License 2.0
  - 書き出し画像: 「商用も含めて自由に使えます。クレジットも不要です。」（ページ本文・README）
- 書き出し：koukaniFX の UI で各レシピを読み込み、画面サイズ 512×512 で「**スプライトシート**」ボタンを
  実行して得た ZIP（256×256 セルの PNG + `hold` 付き JSON）。手で描き足したものは無い。
- レシピ文字列（同じ絵を再現する設定）は `docs/specfx-koukanifx-recipes.json`。

## 8パターン

| ファイル名 | 選手 | 必殺技 | 構成（セルの種類・配色・大きさ） | コマ数 | 時間 | シート | 元PNG | 最適化後 |
|---|---|---|---|---|---:|---:|---|---:|---:|
| `red_hit` | ブレイズ / BLAZE | ライジング・アッパー | 集中線(墨) ＋ 火柱(業火, 直立, s0.92) ＋ 爆発(業火, 空中で全方位, at5, s0.62) ＋ 閃光(業火, 放射, at4, s0.82) | 28f | 1.17s | 5×5 (24コマ) | 1,055,413 | 325,908 |
| `red_block` | ブレイズ | ライジング・アッパー BLOCK | 小さな火柱(業火, s0.42) ＋ 閃光(青炎, 輪, s0.68) ＋ 閃光(業火, 輪, s0.58) ＋ 閃光(業火, 扇形, s0.46) ＋ キラキラ(業火) | 15f | 0.63s | 4×4 (15コマ) | 397,127 | 115,245 |
| `speed_hit` | ライトニング / LIGHTNING | ソニック・フラッシュ連打 | 流線(青炎) ＋ 斬撃(青炎, 乱舞, s0.95) ＋ 雷(青炎, 放射, s0.75) ＋ 閃光(青炎, 十字, s0.76) | 23f | 0.96s | 5×5 (21コマ) | 1,346,808 | 317,044 |
| `speed_block` | ライトニング | ソニック・フラッシュ連打 BLOCK | 閃光(青炎, 輪) ＋ 閃光(氷, 輪) ＋ 閃光(青炎, 扇形) ＋ 雷(青炎, 球電, s0.34) ＋ キラキラ(青炎) | 15f | 0.63s | 4×4 (15コマ) | 359,828 | 111,483 |
| `power_hit` | タイタン / TITAN | メテオ・スマッシュ | 集中線(墨) ＋ 地割れ(業火, 円に広がる) ＋ 爆発(業火, ドーム, s0.92) ＋ 煙(土煙, 両側へ, at12) ＋ 閃光(金雷, 放射, s0.9) | 26f | 1.08s | 5×5 (22コマ) | 971,767 | 267,663 |
| `power_block` | タイタン | メテオ・スマッシュ BLOCK | 小さな煙(土煙, at4) ＋ 閃光(金雷, 輪, s0.72) ＋ 閃光(業火, 輪, s0.62) ＋ 閃光(金雷, 扇形) ＋ キラキラ(金雷) | 16f | 0.67s | 4×4 (16コマ) | 410,925 | 126,637 |
| `gold_hit` | ヴァイパー / VIPER | ゴールデン・クロス | 集中線(墨, at1) ＋ 斬撃(金雷, 交差, s0.96) ＋ 閃光(金雷, 十字, at3, s0.82) ＋ キラキラ(金雷, at3, s0.66) | 20f | 0.83s | 4×4 (15コマ) | 841,767 | 238,400 |
| `gold_block` | ヴァイパー | ゴールデン・クロス BLOCK | 小さな斬撃(金雷, 交差, s0.44) ＋ 閃光(金雷, 輪) ＋ 閃光(青炎, 輪) ＋ 閃光(金雷, 扇形) ＋ キラキラ(金雷) | 15f | 0.63s | 4×4 (15コマ) | 427,831 | 130,768 |

- 合計：元 PNG **5.81 MB** → 256色パレット PNG（透過維持）**1.63 MB**（約28%）。24fps・256×256セル。
- BLOCK は HIT より小さく（描画サイズ `min(w,h)×0.92`）・リング＋扇形火花＋「必殺防御」タグで
  「防がれた」ことがひと目で分かるようにし、HIT は画面いっぱいのインパクトにしている。

## 実装の場所

| 場所 | 役割 |
|---|---|
| `index.template.html` — `const SPECFX=(()=>{…})()` | スプライトシートの読み込み（`window.FPSPECFX`）、`play(id,hit,attack,side)`、rAF での描画（`drawImage`） |
| `index.template.html` — `function specFxStart(r,hit,attack,side)` | 必殺パンチのときだけ呼ばれる入口。BLOCK のとき `#sblock` に `t('specialBlock')`（12言語）を表示 |
| `index.template.html` — `playExchange()` の `if(special){cutInFx(rr,hand);specFxStart(rr,hit,a,hand)}` | 結線（1か所のみ。1〜4発目では呼ばない） |
| `index.template.html` — `#specfx`（`.arena` 内の `<canvas>`） | z-index 2。`pointer-events:none`。幅・高さは `.arena` いっぱい |
| `src/scene3d.js` — `FP3D.impactPoint(attack, side, hit)` | 接触点（グローブ→相手の頭を hit=55% / block=25% 補間）をキャンバス内の 0〜1 座標で返す |
| `assets/specfx/specfx.js` + 8枚の `.png` | マニフェスト（`fps`, `cell`, 各シートの `frames: [x,y,start,hold]`）とスプライトシート。`tools/make-www.mjs` が `www/assets/specfx/` へコピー |

### 矩形の端を見せない工夫

1. HIT は `size = max(arenaW, arenaH) × 1.16` で描き、セルの四辺を画面の外へ押し出す。
2. 接触点を中心に、セルの**内接円（半径 = size/2）で 0 まで落ちる円形フェード**をかける。
   集中線や閃光がセルの端に達しても、矩形の直線ではなく円形に自然に消える。
3. キャンバスの四辺も `destination-out` のグラデーションで 0 までフェードし、最外 1px は完全透明。
4. `演出 = 控えめ`（`S.motion === 'reduce'`）では `specFxStart` が即 `false` を返し、FX もタグも出さない。

## 再書き出しの手順（UI）

1. https://852wa.github.io/koukaniFX/ を開く
2. 「FXを重ねる」→「別の種類も重ねる」を ON にして、`docs/specfx-koukanifx-recipes.json` の各レシピを
   「レシピ文字列」に貼り付けて「この文字列を読み込む」
3. 画面サイズ「512 × 512」→「スプライトシート」で ZIP（256×256 セルの PNG + JSON）を保存
4. PNG を 256 色パレット化（PIL `quantize(colors=256, FASTOCTREE)`）して `assets/specfx/<name>.png` へ、
   JSON の `frames` を `[x, y, start, hold]` に詰めて `assets/specfx/specfx.js` へ

## テスト

- `npm test`（`tests/basic.test.mjs`）：8枚の存在・マニフェストの形（4選手×HIT/BLOCK）・コマ数・
  総サイズ上限・`specFxStart` の呼び出しが必殺分岐の1か所だけであることを確認
- `tests/scoring-flow.test.mjs`：1,024通りの攻防すべてで、必殺技FXが**各攻防1回だけ**（5発目のみ）
  正しい `hit` フラグで呼ばれることを確認
- `npm run test:web`（`tests/test_web.py`）：実ブラウザで
  通常パンチでは呼ばれない／`red_hit` → `speed_hit`（CPU側）／`power_block`・`gold_block` ＋
  「必殺防御」タグ／`控えめ` で無効／8シートすべて描画＆画面端アルファ0 を確認
