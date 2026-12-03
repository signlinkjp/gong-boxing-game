# FIVE PUNCH!!

左右の読み合いで5発を打ち合うボクシングゲーム。相手の守備の読みを外せば攻撃が通り、
読み切られれば防がれる。全5発命中で攻撃ボーナス、全5発防御で守備ボーナス。

- **3R / 5R**、**CPU戦 / 2人対戦 / クイックマッチ / ルーム（合言葉・QR）/ トーナメント（4人・8人）**
- ファイター4人 × グローブカラー6色（得点性能は全員共通）。5発目はファイター固有の必殺パンチ
- 左右を10秒以内に選択。時間切れはランダム補完
- 同点は **SUDDEN DEATH（延長ラウンド）** で決着がつくまで続行
- ゴングは**オープニング1回・試合開始1回・決着3回**
- 設定：効果音 / BGM / バイブレーション / 文字サイズ（標準・大・特大）/ 演出（標準・控えめ）/ **12言語** / プライバシーポリシー / 遊び方 / 戦績（勝率・KO/判定・優勝）
- 演出：ヒットストップ、カメラシェイク＆ズーム、残像・スピードライン、衝撃波・火花、ガードの火花、COUNTER、KOダウン、必殺のカットイン
- 通信対戦は Supabase Realtime（broadcast + presence）。選択はコミット→リビールで互いの手を伏せたまま同時確定

Web版は `index.html` 単体で動く（画像はビルド時にデータURIとして埋め込み）。
iOS版は Capacitor 8 のネイティブアプリで、同じ `www/` をそのまま読み込む。

## 開発

```sh
npm install
npm run www       # index.template.html + 画像 → index.html と www/ を生成
npm test          # 構成チェック（Web bundle / 画面ID / 12言語 / アイコン / iOS / ワークフロー）
npm run test:web  # Playwright で実ブラウザ動作（採点1,024通り・サドンデス・ゴング・設定・
                  #   トーナメント完走・オンラインE2E（モック＋実Supabase）・UI崩れ・JSエラー0）
npm run serve     # http://localhost:8080
```

画像を差し替えたら `python3 build.py`（`index.html` のみ）または `npm run www`。
アイコンを作り直すときは原画を `assets/icon/source-icon.jpg` に置いて `python3 tools/make-icons.py`
（1024/512/192/180 とスプラッシュ、iOS のアセットカタログへ同時に書き出す）。

## 構成

| パス | 内容 |
|---|---|
| `index.template.html` | ゲーム本体（`__ASSETS__` に画像を埋め込む。CSS・画面・JS をすべて含む1ファイル） |
| `index.html` | ビルド済みの単体ページ（`npm run www` が生成） |
| `arena.jpg`, `red/speed/power/gold/ref.webp` | アリーナとファイター原画 |
| `assets/icon/source-icon.jpg` | アイコン原画（金枠つき。四隅の黒は `tools/make-icons.py` が埋める） |
| `tools/make-www.mjs` | `www/` のビルド（ルートの `index.html` と同じ内容） |
| `tools/make-icons.py` | アイコン・スプラッシュ生成 |
| `ios/` | Capacitor iOS プロジェクト（Bundle ID `jp.signlink.GongBoxing`） |
| `.github/workflows/ios-testflight.yml` | 手動トリガーの TestFlight ビルド（`macos-26`） |
| `tests/test_web.py` | 実ブラウザE2E（2タブのモック通信 `?net=bus` と実Supabaseの両方） |
| `privacy.html` | プライバシーポリシー（通信対戦で送る情報を含む） |

## 通信対戦

- チャンネルは Supabase Realtime の `fivepunch-v1:quick:lobby`（クイック）と `fivepunch-v1:room:<合言葉>`（ルーム／トーナメント）
- 送るのは合言葉・任意の表示名・左右の選択・スタンプ・勝敗だけ。CPU戦と2人対戦は通信しない
- 自前のWebSocketクライアント（SDKなし）と、QRコード生成器（依存なし）を同梱
- テスト用に `?net=bus` を付けると BroadcastChannel 経由の2タブ通信になる（本番の経路はそのまま）

## iOS（TestFlight）

Actions →「FIVE PUNCH!! iOS TestFlight」→ Run workflow。`signing=manual` /
`upload=yes` で TestFlight まで上がる。ビルド番号は run number + 100。
必要な Secrets は `.github/workflows/ios-testflight.yml` 冒頭のコメントを参照。

- Bundle ID: `jp.signlink.GongBoxing`
- 表示名: `FIVE PUNCH!!`（`CFBundleDisplayName`）
- 画面: iPhone / iPad とも縦向きのみ
- 配信: App Store プロファイル `GONG BOXING App Store CI`（プロファイル名は Bundle ID ごとに固定のため変更しません）

## ライセンス

UNLICENSED — 無断での再配布・商用利用は不可。
