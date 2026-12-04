# FIVE PUNCH!!

左右の読み合いで5発を打ち合うボクシングゲーム。相手の守備の読みを外せば攻撃が通り、
読み切られれば防がれる。全5発命中で攻撃ボーナス、全5発防御で守備ボーナス。

試合画面は **Three.js のブロック3Dアリーナ**。赤/青コーナーポストと4本のロープ、中央ロゴの
ブルーリング、観客席を埋めた大勢のブロック観客、ムービングスポットライトとフラッシュ、
白黒ストライプの3Dレフリー、左右2人のブロックボクサーが1画面に収まる。ボクサーは
左肩・左肘・左グローブ・右肩・右肘・右グローブ・胴体・頭・脚を別グループで組み、
**L は左腕、R は右腕**でジャブ／ストレート／フック／アッパー／必殺を打ち分ける。
（モデルは +z を向いて立つので、本人の左はローカル +x。ここを取り違えると
左右両サイドで「L を選ぶと右腕が出る」逆表示になるため、`buildFighter` は
`side = s > 0 ? 'L' : 'R'` で組み、テストでも L 腕のローカル x が正であることを確認している）

### キャラの動き

モーションは `src/scene3d.js` の**ポーズ合成＋手続きアニメーション**で、フレームごとに
試合状態（`window.FPG`）から姿勢を作る。外部のアニメ素材は使っていない。

- **構え**：呼吸・2.5Hzのボクシングステップ・ゆっくりした体重移動・ガードの手の微小な浮き・
  目線。2人は位相をずらして動くので同じ動きのコピーに見えない
- **パンチ**：1種類ごとに「ガード→タメ（肩の引き・腰の逆回転・沈み込み）→踏み込み→
  打ち抜き→フォロースルー→戻り」のキーポーズを持ち、**腰→背骨→胸→肩→腕**の順に
  位相をずらして（`ARM_LAG`）むちのように伝える。手首はフック・アッパーで返す
- **当てる**：接触フレームでは2ボーンIKで拳を相手のあご／ガード位置へ合わせる。
  体の押し出しは 0.16 までに制限し、めり込みを防ぐ
- **ヒットストップ**：命中フレームで姿勢を 50〜130ms 止め、そのぶん残りを詰めて再生
- **被弾**：頭のスナップ＋減衰する揺れ、体幹のひねり、後退、目をすがめる、汗の飛沫
- **ガード／回避**：ガードは拳を締めて沈む、回避は上体を振ってかわす（それぞれ専用の
  リアクションと火花）
- **KO／勝利**：KOは膝が抜けて仰向けに倒れ、小さくバウンドして手足が落ちる。
  勝者はカメラ側へ向き直って拳を突き上げ、小さく跳ねる
- **足元**：踏み込みで前足が入り、後ろ足のかかとが上がって腰が回る。着地でマットの埃
- **カメラ**：打つ側へ寄って寄り、ヒットで揺れ＋ズーム（`演出=控えめ` で抑制）

- **3R / 5R**、**CPU戦 / 2人対戦 / クイックマッチ / ルーム（合言葉・QR）/ トーナメント（4人・8人）**
- ファイター4人 × グローブカラー6色（得点性能は全員共通）。5発目はファイター固有の必殺パンチ
- 左右を10秒以内に選択。時間切れはランダム補完
- パンチ選択は5種×L/Rの大きいボタン。Lは青・Rは赤で、選択中の手がひと目で分かる（全左／全右／交互の一括入力つき）
- 上部ヘッダーは `env(safe-area-inset-top)` を確保し、Dynamic Island・時計・バッテリーに⚙️設定ボタンが重ならない。文字サイズ「特大」でも縦スクロールで全操作に届く
- 同点は **SUDDEN DEATH（延長ラウンド）** で決着がつくまで続行
- ゴングは**オープニング1回・試合開始1回・決着3回**
- 設定：効果音 / BGM / バイブレーション / 文字サイズ（標準・大・特大）/ 演出（標準・控えめ）/ **12言語** / プライバシーポリシー / 遊び方 / 戦績（勝率・KO/判定・優勝）
- 演出：ヒットストップ、カメラシェイク＆ズーム、残像・スピードライン、衝撃波・火花、ガードの火花、COUNTER、KOダウン、必殺のカットイン
- 観客席のカメラフラッシュは1灯ずつ別タイミングでまたたく（点いたまま浮かない）
- 通信対戦は Supabase Realtime（broadcast + presence）。選択はコミット→リビールで互いの手を伏せたまま同時確定

Web版は `index.html` 単体で動く（画像はビルド時にデータURIとして埋め込み）。
iOS版は Capacitor 8 のネイティブアプリで、同じ `www/` をそのまま読み込む。

## 開発

```sh
npm install
npm run www       # index.template.html + 画像 + Three.js + scene3d.js → index.html と www/ を生成
npm test          # 構成チェック（Web bundle / 画面ID / 12言語 / アイコン / iOS / ワークフロー）
npm run test:web  # Playwright で実ブラウザ動作（採点1,024通り・サドンデス・ゴング・設定・
                  #   3D WebGL描画・L/Rで腕が別に動くこと・セーフエリア模擬で⚙️が押せること・
                  #   トーナメント完走・オンラインE2E（モック＋実Supabase）・UI崩れ・JSエラー0）
npm run serve     # http://localhost:8080
```

画像を差し替えたら `python3 build.py`（`index.html` のみ）または `npm run www`。
アイコン原画は `assets/icon/source-icon.png`（赤×青グローブ激突）。`python3 tools/make-icons.py` で
1024/512/192/180 と iOS アセットカタログ、スプラッシュを同時に書き出す。
アイコンを作り直すときは原画を `assets/icon/source-icon.jpg` に置いて `python3 tools/make-icons.py`
（1024/512/192/180 とスプラッシュ、iOS のアセットカタログへ同時に書き出す）。

## 構成

| パス | 内容 |
|---|---|
| `index.template.html` | ゲーム本体（`__ASSETS__` に画像、`__THREE__`/`__SCENE3D__` に3Dを埋め込む。CSS・画面・JS をすべて含む1ファイル） |
| `src/scene3d.js` | ブロック3Dアリーナ（リング・観客・照明・レフリー・ボクサーのリグ・パンチ／ガード／KOのポーズ・3Dプレビュー） |
| `vendor/three.module.js` | Three.js r160（MIT）。ビルド時に `window.THREE` として1ファイルへ同梱し、オフラインでも動く |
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
