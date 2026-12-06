# Mixamo のモーションと組み込み（FIVE PUNCH!!）

トモアキさんが Mixamo から取得して送ってくれた FBX（`mixamorig:*` 65ボーン・Without Skin、
30fps）を解析し、そのうち **17本のテイク**を `models/clips.json` の
**30fps クォータニオントラック**に焼いて、Grab3D のボクサーに
`THREE.AnimationMixer` で再生している。FBX そのものはアプリに同梱しない。

受け取ったバッチは3つ:

| 受領日 | 本数 | 中身 |
|---|---|---|
| 2026-12-05 | 9本 | ジャブ/ストレート/フック/アッパー/1-2、Knocked Out、Victory ほか（Build 107 で導入） |
| 2026-12-06 | 9本 | Fighting Idle、Right Block、Dodging、Dodging 2、Long Left Side Step、Hook、Hook 2、Jab Cross、Boxing 9 |
| 2026-12-07 | 12本 | Lead Jab（3テイク）、Head Hit（2）、Light Hit To Head 2、Receive Uppercut To The Face（2）、Receive Stomach Uppercut 2、Livershot Knockdown、Quick Informal Bow |

このうち **17本**をクリップとして焼いている（`models/clips.json`・527KB・30fps・小数3桁、
ほぼ動かないボーンは間引き）。どのテイクを採り、どれを見送ったかは
`notes/five-punch-mixamo-extra.md` の検品表にある。

## クリップ一覧

判定は「腰に対する手首の軌跡」（前後 z・左右 x・高さ y）と、実際のレンダリング画像で行った。
`python3 tools/preview_fbx.py` が元FBXの棒人間コンタクトシートを、
`python3 tools/clip-shots.py` がゲーム内の各フレームを書き出す。

| 役 | 元テイク | 中身 | 長さ | 手 |
|---|---|---|---|---|
| `jab_L` | `Lead Jab` | **左ジャブ**（踏み込むリード） | 1.33s | L（右は実行時ミラー） |
| `straight_L` | `Boxing 2` | 左ストレート（深く踏み込む） | 1.73s | L |
| `straight_R` | `Boxing 8` | 右ストレート | 2.13s | R |
| `hook_L` | `Boxing 5` | 左フック（横から振り抜く） | 2.00s | L |
| `hook_R` | `Boxing 3` | 右フック（大振り） | 2.17s | R |
| `upper_L` | `Boxing 6` | 左アッパー（沈んで突き上げ） | 2.20s | L |
| `upper_R` | `Boxing 4` | 右アッパー | 2.20s | R |
| `special_LR` | `Boxing` | 左ジャブ→右クロスの2連打 | 2.10s | L→R |
| `block` | `Right Block` | **ガードを締めて沈む**（0〜0.92s） | 0.92s | — |
| `dodge` | `Dodging` | **上体を振ってかわす**（0〜0.88s、移動30%） | 0.88s | — |
| `hit_head` | `Head Hit` | **頭が軽く跳ねる**（ジャブ用） | 0.86s | — |
| `hit_head_hard` | `Head Hit 2` | **頭が大きく振られ体が開く**（ストレート/フック用） | 1.15s | — |
| `hit_face` | `Receive Uppercut To The Face` | **顔へのアッパーで頭が跳ね上がる** | 1.10s | — |
| `hit_body` | `Receive Stomach Uppercut 2` | **腹部を打たれて前屈みになる** | 1.28s | — |
| `knockdown` | `Knocked Out` | KOダウン（0.95〜2.72sに切り出し） | 1.77s | — |
| `victory` | `Victory` | 勝利（0.80〜2.75sに切り出し） | 1.95s | — |
| `victory_idle` | `Victory Idle` | 勝利の待機（ループ） | 1.80s | — |

## 元ファイルの状態

- 完全なファイルは末尾に16バイトのフッター `f85a8c6adef5d97eece90ce3758f290b` を持つ。
  2026-12-06 / 07 に届いた21本のうち **4本**（`Fighting Idle`、`Head Hit 2`、`Head Hit 3`、
  `Livershot Knockdown`）はアップロード時に末尾が切れており、フッターが無い
  （同じ回に届いた剣戟テイク2本も同様）。
- Mixamo はカーブ本体（315本＝105チャンネル分。結線されるのは先頭159本＝53チャンネル）を
  AnimationCurveNode / Connections より**前**に書く。切れたファイルでもカーブは残るので、
  固定の骨格順（`CURVE_BONE_ORDER`）で**位置から復元**する。既存の `Boxing 3` / `Boxing 4`
  と同じ手法で、`Head Hit 2`（結線29本）も `Fighting Idle`（カーブノード0）も
  胴・頭・腕・脚の全チャンネルが揃う。復元結果は手首の軌跡が完全なテイクと同じスケール・
  同じ形になることで確認済み。

## リターゲット

Mixamo の骨格は**Tポーズ**、Grab3D のボクサーは**Aポーズ寄りの構え**でバインドされており、
ボーンのロールも違う。ローカルのクォータニオンをそのままコピーすると、パンチが約60°下を向く。
そこで焼き込み時に、ボーンごとに

1. 元の**レスト（Tポーズ）からのワールド回転**を、スイング（骨の向きの変化）とツイスト（骨軸まわりの回転）に分解
2. スイングは**ターゲットのレストの向き→元の今の向き**へ貼り直す（手足の向きがMixamoと一致する）
3. ツイストは**今の骨軸まわり**に足す（腰・胸のひねり、前腕のロール、頭の向きが残る）

という順でターゲットのローカルクォータニオンを作る（`tools/fbx2clips.py` の `bake()`）。
腰の平行移動はレスト位置＋（元の腰 − 元のレスト腰）×（ターゲットの腰高／元の腰高）。

### 切り出し（`tools/build-clips.py` の `TRIM`）

長いテイクや、後半で向きを変えてしまうテイクは使う区間だけを焼き直す。

- **KO**は被打ちから倒れ切るまで（`Knocked Out` の 0.95〜2.72s）。Mixamo のテイクは倒れながら
  1.2m 横へ歩くので、水平移動は 35% に縮めてリングから出ないようにし、縦の落ちだけ残す。
  再生は `hold` で止めるので結果画面まで倒れたまま。
- **勝利**は腕が上がり始める 0.80s から 2.75s。終わったら `victory_idle` をループで重ねる。
- **防御**: `block` はガードが締まりきるまで（0〜0.92s）、`dodge` はすり抜けまで（0〜0.88s）。
  どちらもテイク後半で体の向きが変わるので切る。`Dodging` は自前のフレームで前後50cm
  動くため、水平移動を 30% に縮めている（間合いは1.04〜1.8mしかない）。
- **被弾**: 当たりから戻るまで（0.86〜1.28s）。元テイクはどれも足を踏み替えない
  （足首の前後移動 0cm）ので、そのまま置いてもマットから足が滑らない。

## ゲームへの組み込み

- `src/boxer.js` が `models/clips.json` を読み、`THREE.AnimationClip`（Quaternion + Hips.position）を組み立てる。
  ファイターごとに `AnimationMixer` を持ち、`applyPose()` が手続きポーズを作った**後**にミキサーがボーンを上書きする。
- `FPBOXER.play(f, role, {alignTo})`：クリップの**コンタクト時刻がゲームの接触フレーム（p=0.38）に来る**よう
  再生速度を合わせ、0.07sでフェードイン。クリップ末尾で0.22sフェードアウトして構えへ戻る。
- `FPBOXER.clipMeta(role)` が各テイクの `start / contact / end` を返し、
  `FPBOXER.clipLunge(role)` が「構え→当たり」で腰がどれだけ前に出るかを返す（踏み込みの二重取りを防ぐ）。
- **攻撃側**（`src/scene3d.js` の `poseBoxers()`）: `v.idx`／`v.side` から役を選ぶ。
  idx 0 = `jab_L`（右ジャブは**ミラー再生**）、idx 1 = `straight_L/R`、idx 2 = `hook_L/R`、
  idx 3 = `upper_L/R`、idx 4 = `special_LR`。
- **防御側**（同じく `poseBoxers()`）:
  - 被弾（`v.hit`）: ジャブ→`hit_head`、ストレート/フック→`hit_head_hard`、アッパー→`hit_face`、
    必殺→パワーは`hit_body`・レッドは`hit_face`・他は`hit_head_hard`。テイク自身の当たりが
    グローブ到達に重なるよう、**その分だけ早く再生開始**する。手が逆なら実行時ミラー。
  - 防いだ（`v.hit` なし）: idx 偶数→`block`、奇数→`dodge`。パンチ開始と同時に `alignTo` で
    最深フレームを p=0.38 に合わせる（読み切った側が先に構え/すり抜けを始める）。
- 接触時の「グローブを相手の顎へ合わせる」IK（`FPBOXER.reach`）はクリップの後に効くので、
  モーションが相手に届かない距離でも拳が当たって見える。
- **KO** = `knockdown`（`hold` で最後の姿勢を保持し、結果画面まで倒れたまま。
  `KO_LIFT` / `KO_SINK` でマットに横たわる）。**勝利** = `victory` → `victory_idle`。

## 見送ったモーション

21本のうち4本（`Lead Jab 2/3`、`Receive Uppercut To The Face 2`、`Head Hit 3`）は
同じ動きの別テイク・ミラー・肌付き書き出しで、実行時ミラーで足りるため焼いていない。
残りの見送り（`Livershot Knockdown`、`Quick Informal Bow`、`Fighting Idle`、`Hook`、
`Hook 2`、`Jab Cross`、`Dodging 2`、`Long Left Side Step`、`Boxing 9`、`Light Hit To Head 2`）は
`notes/five-punch-mixamo-extra.md` に実測値つきで理由を書いた。

## 確認

- `npm test`：クリップの存在・17役の対応・各トラックの長さと単位クォータニオン・
  接触フレームの整合、および防御側クリップの割り当てとタイミングの配線を検査。
- `python3 tests/test_web.py`：実ブラウザの全項目が PASS（JSエラー0）。
- レンダリング画像：`downloads/five-punch-mixamo-v2/`
  （見合い・新ジャブ L/R・フック/顔/ボディ被弾・ガード・回避・KO 3コマ、`measurements.json` 付き）。
  実測: 見合い 1.80m、接触時の体の隙間 最小 +0.117m（めり込みなし）、
  KOの最低頂点 0.014m（マットに沈まず浮かず）。旧ジャブ（Punching）との比較では
  同じ静止フレームで隙間 0.041m → 0.166m と広がった。

## 焼き直し方

```sh
python3 tools/build-clips.py "/workspace/attachments/2026-12-05:/workspace/attachments/2026-12-06:/workspace/attachments/2026-12-07"
node tools/make-www.mjs
npm test
```

`tools/build-clips.py` は `:` 区切りで複数のフォルダを受け取る（受領日ごとにバラバラに届いた
ため）。`ROLES` に名前のあるテイクだけを焼き、同じフォルダの剣戟テイクや肌付きの重複
書き出しは読み飛ばす。
