"""FIVE PUNCH!! — App Store 1.0 metadata: categories, age rating, localizations,
price (free), availability (174), copyright, MANUAL release, review detail."""
import sys, json
sys.path.insert(0, '/workspace/tmp-asc')
from asc import api

APP = '6842331419'
VER = '0ab99313-44cf-459c-9dfc-262c0fc99659'
INFO = 'c3a1265f-9618-4dc8-b6bd-e5bc919c4fed'
PRIVACY = 'https://signlinkjp.github.io/gong-boxing-game/privacy.html'
SUPPORT = 'https://signlinkjp.github.io/gong-boxing-game/'

JA_SUB = '左右の読み合い、5発のボクシング'
EN_SUB = 'Read hands, land five punches'

JA_DESC = """『FIVE PUNCH!!』は、左右の読み合いだけで打ち合う、1試合3〜5ラウンドのボクシングゲームです。

■ 遊び方
各ラウンドで攻撃と防御を1回ずつ。5種類のパンチ（ジャブ／ストレート／フック／アッパー／必殺）それぞれに「左」か「右」を10秒以内に選びます。相手の予測と一致すれば防御、外れれば命中。通常パンチは1点、5発目の必殺パンチは2点、全5発を当てれば+1点（攻撃は最大7点）。全5発を防げば3点。合計点で判定し、同点はサドンデス延長で決着します。

■ 4人のファイター
ブレイズ（赤）・ライトニング（青）・タイタン（緑）・ヴァイパー（金）。体格も肌も髪も作り分けた3Dボクサーで、グローブは6色から選べます。得点性能は全員共通なので、勝負は読み合いだけで決まります。

■ 3Dのリング
観客席・天井のスポットライト・レフェリー・KOのダウンまで、Three.js で組んだ本物のリング。Mixamo のモーションで、ジャブ・ストレート・フック・アッパー・必殺・ダウンを打ち分けます。

■ 遊び方の広がり
・CPU戦（無料）— 読み合いの基本。3R / 5R
・2人対戦（無料）— 1台を渡して交互に選ぶ、隠し合いの対戦
・ルーム対戦 / QRコード対戦（PRO）— 合言葉かQRコードで友人と通信対戦
・トーナメント（PRO）— 4人 / 8人。CPU補充・通信参加・トーナメント表つき

■ FIVE PUNCH!! PRO（買い切り ¥300）
ルーム対戦・QRコード対戦・トーナメントが遊べます。追加の課金はありません。CPU戦と2人対戦は無料のまま遊べます。

■ 12言語対応
日本語・英語・韓国語・中国語（簡体字／繁体字）・スペイン語・フランス語・ドイツ語・ポルトガル語・イタリア語・タイ語・インドネシア語。文字サイズは標準・大・特大から選べます。

■ プライバシー
アカウント登録はありません。広告SDK・解析SDKは入っていません。設定と戦績は端末内に保存されます。

■ 動作環境
iOS 15.0 以上。iPhone / iPad に対応しています。

■ お問い合わせ
ご意見・不具合のご報告は ts19831106@gmail.com までお願いします。"""

EN_DESC = """FIVE PUNCH!! is a boxing game decided by one thing: reading which hand is coming. Three or five rounds, five punches each.

HOW TO PLAY
Every round gives you one attack and one defence. For each of the five punches — jab, straight, hook, uppercut, special — pick left or right within ten seconds. If your guess matches your opponent's, you block; if not, it lands. A normal punch is 1 point, the fifth special is 2, and landing all five adds 1 more (7 for a perfect attack). Blocking all five scores 3. Highest total wins; a tie goes to sudden death.

FOUR FIGHTERS
Blaze (red), Lightning (blue), Titan (green) and Viper (gold) — four 3D boxers built with their own build, skin and hair, and six glove colours. Every fighter scores the same, so the match is only ever about the read.

A REAL 3D RING
Crowd, overhead spots, a referee and a full knockdown, all in Three.js. Mixamo motion drives the jab, straight, hook, uppercut, special and the fall.

WAYS TO PLAY
- VS CPU (free): the mind game, 3R or 5R
- 2 players (free): pass one device and pick in secret
- Room / QR match (PRO): online with a friend by code or QR
- Tournament (PRO): 4 or 8 players, CPU fill, online entry, bracket

FIVE PUNCH!! PRO (one-time ¥300)
Opens Room Match, QR Match and the Tournament. No further charges; VS CPU and 2-player matches stay free.

TWELVE LANGUAGES
Japanese, English, Korean, Chinese (Simplified and Traditional), Spanish, French, German, Portuguese, Italian, Thai and Indonesian, with standard, large and extra-large text.

PRIVACY
No account. No advertising or analytics SDKs. Settings and records stay on your device.

REQUIREMENTS
iOS 15.0 or later. Built for iPhone and iPad.

CONTACT
Feedback and bug reports: ts19831106@gmail.com"""

JA_PROMO = '左右を読み切れば5発が刺さる。外せば防がれる。3R/5RのCPU戦と2人対戦は無料。PROでルーム対戦・QRコード対戦・トーナメント。4人の3Dボクサーと12言語対応。'
EN_PROMO = 'Read the hand, land five punches. VS CPU and 2 players free; PRO opens Room, QR and the Tournament. Four 3D boxers, twelve languages.'
JA_KW = 'ボクシング,パンチ,読み合い,対戦,じゃんけん,トーナメント,ルーム対戦,QR,2人対戦,格闘,スポーツ,インディー'
EN_KW = 'boxing,punch,mind game,versus,tournament,room match,qr,2 player,fighting,sports,indie'

NOTES = (
    "1. アプリの内容: FIVE PUNCH!! は、左右の読み合いで5発を打ち合うボクシングゲームです。"
    "各ラウンドで攻撃と防御を1回ずつ行い、5種類のパンチそれぞれの左右を10秒以内に選びます。"
    "アカウント登録・ログインはありません。\n"
    "2. 無料と PRO の境界: 無料では CPU戦（3R/5R）と2人対戦（1台渡し）が遊べます。"
    "PRO（非消耗型・jp.signlink.GongBoxing.pro・¥300 買い切り）では、ルーム対戦（合言葉・QR）・"
    "QRコード対戦・トーナメント（4人/8人・CPU補充・通信参加）が加わります。\n"
    "3. 課金の確認方法（審査用）: ホームの「ルーム対戦」「QRコード対戦」「トーナメント」のいずれかを押すと、"
    "PRO のシートが開きます。StoreKit が返す表示価格と「購入する」「購入を復元」が出て、"
    "サンドボックスの Apple ID で購入すると、その場で3つのモードが開きます。"
    "購入・復元・権利の確認は StoreKit 2 で実装しており、検証済みで取り消されていないトランザクションだけを受理します。"
    "設定画面の「PRO」行からも同じシートを開けます。\n"
    "4. 通信対戦: 通信するのは PRO のルーム対戦・QRコード対戦・通信トーナメントだけで、"
    "Supabase Realtime の公開キー（fivepunch-v2:room:<合言葉> トピック）を使います。"
    "アカウントや個人情報は送らず、合言葉と任意の表示名・各投の左右の選択・勝敗だけを送ります。"
    "CPU戦・2人対戦・CPU相手のトーナメントは通信しません。\n"
    "5. 動作: 縦画面のみ（iPhone / iPad）。音声は本アプリ用に用意した効果音・BGM です。"
    "3Dモデルは grab3d.com の CC0「Boxer」、モーションは Mixamo を使用しています。\n"
    "6. データ: 設定・戦績・購入状態は端末内にのみ保存されます。アプリを削除すると消えます。"
)


def check():
    for label, value, limit in (('JA desc', JA_DESC, 4000), ('EN desc', EN_DESC, 4000),
                                ('JA promo', JA_PROMO, 170), ('EN promo', EN_PROMO, 170),
                                ('JA kw', JA_KW, 100), ('EN kw', EN_KW, 100),
                                ('JA sub', JA_SUB, 30), ('EN sub', EN_SUB, 30)):
        n = len(value)
        print(f"  {'OK ' if n <= limit else 'OVER'} {label}: {n}/{limit}")
        assert n <= limit, label


def categories():
    body = {"data": {"type": "appInfos", "id": INFO, "relationships": {
        "primaryCategory": {"data": {"type": "appCategories", "id": "GAMES"}},
        "primarySubcategoryOne": {"data": {"type": "appCategories", "id": "GAMES_ACTION"}}}}}
    st, res = api(f'/v1/appInfos/{INFO}', method='PATCH', body=body)
    print('categories', st, json.dumps(res, ensure_ascii=False)[:200])


def age_rating():
    attrs = {
        "advertising": False, "ageAssurance": False,
        "alcoholTobaccoOrDrugUseOrReferences": "NONE", "contests": "NONE", "datingAndRelationships": False,
        "gambling": False, "gamblingSimulated": "NONE", "gunsOrOtherWeapons": "NONE",
        "healthOrWellnessTopics": False, "horrorOrFearThemes": "NONE", "koreaAgeRatingOverride": "NONE",
        "lootBox": False, "matureOrSuggestiveThemes": "NONE", "medicalOrTreatmentInformation": "NONE",
        "messagingAndChat": False, "parentalControls": False, "profanityOrCrudeHumor": "NONE",
        "sexualContentGraphicAndNudity": "NONE", "sexualContentOrNudity": "NONE", "sharedLocation": False,
        "socialMedia": False, "socialMediaAgeRestricted": False, "unrestrictedWebAccess": False,
        "userGeneratedContent": False, "violenceCartoonOrFantasy": "NONE",
        "violenceRealistic": "INFREQUENT_OR_MILD",
        "violenceRealisticProlongedGraphicOrSadistic": "NONE",
    }
    st, res = api(f'/v1/ageRatingDeclarations/{INFO}', method='PATCH',
                  body={"data": {"type": "ageRatingDeclarations", "id": INFO, "attributes": attrs}})
    print('age rating', st, json.dumps(res, ensure_ascii=False)[:300])


def content_rights():
    st, res = api(f'/v1/apps/{APP}', method='PATCH', body={"data": {"type": "apps", "id": APP,
        "attributes": {"contentRightsDeclaration": "DOES_NOT_USE_THIRD_PARTY_CONTENT"}}})
    print('content rights', st, json.dumps(res, ensure_ascii=False)[:160])


def app_info_locs():
    st, res = api(f'/v1/appInfos/{INFO}/appInfoLocalizations')
    have = {d['attributes']['locale']: d['id'] for d in res.get('data', [])}
    for loc, data in (('ja', {"name": "FIVE PUNCH!!", "subtitle": JA_SUB, "privacyPolicyUrl": PRIVACY}),
                      ('en-US', {"name": "FIVE PUNCH!!", "subtitle": EN_SUB, "privacyPolicyUrl": PRIVACY})):
        if loc in have:
            st, res = api(f"/v1/appInfoLocalizations/{have[loc]}", method='PATCH',
                          body={"data": {"type": "appInfoLocalizations", "id": have[loc], "attributes": data}})
        else:
            st, res = api('/v1/appInfoLocalizations', method='POST', body={"data": {
                "type": "appInfoLocalizations", "attributes": {"locale": loc, **data},
                "relationships": {"appInfo": {"data": {"type": "appInfos", "id": INFO}}}}})
        print('appInfoLoc', loc, st, json.dumps(res, ensure_ascii=False)[:160])


def version_locs():
    st, res = api(f'/v1/appStoreVersions/{VER}/appStoreVersionLocalizations')
    have = {d['attributes']['locale']: d['id'] for d in res.get('data', [])}
    payload = {
        'ja': {"description": JA_DESC, "keywords": JA_KW, "promotionalText": JA_PROMO,
               "supportUrl": SUPPORT, "marketingUrl": SUPPORT},
        'en-US': {"description": EN_DESC, "keywords": EN_KW, "promotionalText": EN_PROMO,
                  "supportUrl": SUPPORT, "marketingUrl": SUPPORT},
    }
    for loc, fields in payload.items():
        if loc in have:
            st, res = api(f"/v1/appStoreVersionLocalizations/{have[loc]}", method='PATCH',
                          body={"data": {"type": "appStoreVersionLocalizations", "id": have[loc], "attributes": fields}})
        else:
            st, res = api('/v1/appStoreVersionLocalizations', method='POST', body={"data": {
                "type": "appStoreVersionLocalizations", "attributes": {"locale": loc, **fields},
                "relationships": {"appStoreVersion": {"data": {"type": "appStoreVersions", "id": VER}}}}})
        print('versionLoc', loc, st, json.dumps(res, ensure_ascii=False)[:160])


def version_attrs():
    st, res = api(f'/v1/appStoreVersions/{VER}', method='PATCH', body={"data": {
        "type": "appStoreVersions", "id": VER,
        "attributes": {"copyright": "2026 Sign Link", "releaseType": "MANUAL"}}})
    print('version attrs', st, json.dumps(res, ensure_ascii=False)[:300])


def price_free():
    st, res = api(f'/v1/appPriceSchedules/{APP}/manualPrices')
    print('manual prices', st, json.dumps(res, ensure_ascii=False)[:200])
    if st == 200 and res.get('data'):
        return
    st, res = api(f'/v1/apps/{APP}/appPricePoints', {'filter[territory]': 'USA', 'limit': 200})
    pts = [(d['id'], d['attributes'].get('customerPrice')) for d in res.get('data', [])]
    free = [p for p in pts if str(p[1]) in ('0', '0.0')]
    print('free price points', len(free), free[:1])
    body = {"data": {"type": "appPriceSchedules", "relationships": {
        "app": {"data": {"type": "apps", "id": APP}},
        "baseTerritory": {"data": {"type": "territories", "id": "USA"}},
        "manualPrices": {"data": [{"type": "appPrices", "id": "${p0}"}]}}},
        "included": [{"type": "appPrices", "id": "${p0}",
                      "relationships": {"appPricePoint": {"data": {"type": "appPricePoints", "id": free[0][0]}}}}]}
    st, res = api('/v1/appPriceSchedules', method='POST', body=body)
    print('price free', st, json.dumps(res, ensure_ascii=False)[:300])


def availability():
    st, res = api(f'/v1/apps/{APP}/appAvailabilityV2')
    if st == 200 and res.get('data'):
        print('availability exists', json.dumps(res.get('data', {}).get('attributes'), ensure_ascii=False))
        return
    st, res = api('/v1/territories', {'limit': 200})
    ids = [d['id'] for d in res.get('data', []) if d['id'] != 'CHN']
    incl = [{"type": "territoryAvailabilities", "id": "${t%d}" % i, "attributes": {"available": True},
             "relationships": {"territory": {"data": {"type": "territories", "id": t}}}}
            for i, t in enumerate(ids)]
    body = {"data": {"type": "appAvailabilities", "attributes": {"availableInNewTerritories": True},
                     "relationships": {"app": {"data": {"type": "apps", "id": APP}},
                                       "territoryAvailabilities": {"data": [
                                           {"type": "territoryAvailabilities", "id": x["id"]} for x in incl]}}},
            "included": incl}
    st, res = api('/v2/appAvailabilities', method='POST', body=body)
    print('availability', st, len(ids), json.dumps(res, ensure_ascii=False)[:200])


def review_detail():
    st, res = api(f'/v1/appStoreVersions/{VER}/appStoreReviewDetail')
    body = {"data": {"type": "appStoreReviewDetails", "attributes": {
        "contactFirstName": "Tomoaki", "contactLastName": "Shimabukuro",
        "contactPhone": "+81 90-5315-2518", "contactEmail": "ts19831106@gmail.com",
        "demoAccountRequired": False, "notes": NOTES},
        "relationships": {"appStoreVersion": {"data": {"type": "appStoreVersions", "id": VER}}}}}
    if res.get('data'):
        rid = res['data']['id']
        body['data']['id'] = rid
        st, res = api(f'/v1/appStoreReviewDetails/{rid}', method='PATCH', body=body)
    else:
        st, res = api('/v1/appStoreReviewDetails', method='POST', body=body)
    print('review detail', st, json.dumps(res, ensure_ascii=False)[:200])


if __name__ == '__main__':
    steps = sys.argv[1:] or ['check', 'categories', 'age', 'rights', 'appinfo', 'version', 'verattrs',
                             'price', 'availability', 'review']
    check()
    for step in steps:
        if step == 'categories':
            categories()
        elif step == 'age':
            age_rating()
        elif step == 'rights':
            content_rights()
        elif step == 'appinfo':
            app_info_locs()
        elif step == 'version':
            version_locs()
        elif step == 'verattrs':
            version_attrs()
        elif step == 'price':
            price_free()
        elif step == 'availability':
            availability()
        elif step == 'review':
            review_detail()
