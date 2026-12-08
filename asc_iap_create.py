import sys, json
sys.path.insert(0, '/workspace/tmp-asc')
from asc import api

APP = '6842331419'

# 1. does the IAP already exist?
st, res = api(f'/v1/apps/{APP}/inAppPurchasesV2')
print('existing IAPs:', st, json.dumps(res, ensure_ascii=False)[:300])

NOTE = (
    'FIVE PUNCH!! PRO（jp.signlink.GongBoxing.pro・非消耗型・¥300 買い切り）は、'
    '無料で遊べるCPU戦・2人対戦に加えて、ルーム対戦（合言葉・QR）・QRコード対戦・'
    'トーナメント（4人 / 8人・CPU補充・通信参加）を解放します。'
    '未購入のままホームのルーム対戦／QRコード対戦／トーナメントを押すと、価格（StoreKit が返す表示価格）と'
    '「購入する」「購入を復元」のあるシートが開きます。購入後は同じ3つがそのまま開き、設定画面にも PRO の状態が出ます。'
    '購入は StoreKit 2 の検証済みトランザクションだけを受理し、「購入を復元」で復元できます。追加の課金はありません。'
)

body = {"data": {
    "type": "inAppPurchases",
    "attributes": {
        "name": "FIVE PUNCH!! PRO",
        "productId": "jp.signlink.GongBoxing.pro",
        "inAppPurchaseType": "NON_CONSUMABLE",
        "familySharable": False,
        "reviewNote": NOTE,
    },
    "relationships": {"app": {"data": {"type": "apps", "id": APP}}},
}}
st, res = api('/v2/inAppPurchases', method='POST', body=body)
print('create:', st)
print(json.dumps(res, ensure_ascii=False, indent=1)[:1500])
