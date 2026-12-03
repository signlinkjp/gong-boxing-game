# FIVE PUNCH!!

左右の読み合いで5発を打ち合うボクシングゲーム。相手の守備の読みを外せば攻撃が通り、
読み切られれば防がれる。全5発命中で攻撃ボーナス、全5発防御で守備ボーナス。

- **3R / 5R**、**CPU戦 / 2人対戦**（1台を渡して交互に選択）
- ファイター4人 × グローブカラー6色（得点性能は全員共通）
- 左右を10秒以内に選択。時間切れはランダム補完
- 演出（標準 / 控えめ）、音（ON/OFF）は設定として端末内に保存

Web版は `index.html` 単体で動く（画像はビルド時にデータURIとして埋め込み）。
iOS版は Capacitor 8 のネイティブアプリで、同じ `www/` をそのまま読み込む。

## 開発

```sh
npm install
npm run www       # index.template.html + 画像 → index.html と www/ を生成
npm test          # 構成チェック（Web bundle / アイコン / iOS プロジェクト / ワークフロー）
npm run test:web  # Playwright で実ブラウザ動作（採点1,024通り・CPU 3R/5R・2人対戦・時間切れ）
npm run serve     # http://localhost:8080
```

画像を差し替えたら `python3 build.py`（`index.html` のみ）または `npm run www`。
アイコンを作り直すときは原画を `assets/icon/source-icon.jpg` に置いて `python3 tools/make-icons.py`（1024/512/192/180 とスプラッシュ、
iOS のアセットカタログへ同時に書き出す）。

## 構成

| パス | 内容 |
|---|---|
| `index.template.html` | ゲーム本体（`__ASSETS__` に画像を埋め込む） |
| `index.html` | ビルド済みの単体ページ（`npm run www` が生成） |
| `arena.jpg`, `red/speed/power/gold/ref.webp` | アリーナとファイター原画 |
| `assets/icon/source-icon.jpg` | アイコン原画（金枠つき。四隅の黒は `tools/make-icons.py` が埋める） |
| `tools/make-www.mjs` | `www/` のビルド（ルートの `index.html` と同じ内容） |
| `tools/make-icons.py` | アイコン・スプラッシュ生成 |
| `ios/` | Capacitor iOS プロジェクト（Bundle ID `jp.signlink.GongBoxing`） |
| `.github/workflows/ios-testflight.yml` | 手動トリガーの TestFlight ビルド（`macos-26`） |
| `privacy.html` | プライバシーポリシー |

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
