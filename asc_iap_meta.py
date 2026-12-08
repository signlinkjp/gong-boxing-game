import sys, json
sys.path.insert(0, '/workspace/tmp-asc')
from asc import api

IAP = '6844481432'

JA_NAME = 'FIVE PUNCH!! PRO'
EN_NAME = 'FIVE PUNCH!! PRO'
JA_DESC = 'ルーム対戦・QRコード対戦・トーナメントを解放します（買い切り）。CPU戦と2人対戦は無料のまま遊べます。'
EN_DESC = 'Opens Room Match, QR Match and the Tournament. A one-time purchase; CPU and 2-player matches stay free.'

print('== versions')
st, res = api(f'/v2/inAppPurchases/{IAP}/versions')
print(st, json.dumps(res, ensure_ascii=False)[:600])

print('== localizations')
for loc, nm, ds in (('ja', JA_NAME, JA_DESC), ('en-US', EN_NAME, EN_DESC)):
    body = {"data": {"type": "inAppPurchaseLocalizations",
                     "attributes": {"locale": loc, "name": nm, "description": ds},
                     "relationships": {"inAppPurchaseV2": {"data": {"type": "inAppPurchases", "id": IAP}}}}}
    st, res = api('/v2/inAppPurchaseLocalizations', method='POST', body=body)
    print(loc, st, json.dumps(res, ensure_ascii=False)[:250])

print('== JPN price points around 300')
st, res = api(f'/v2/inAppPurchases/{IAP}/pricePoints', {'filter[territory]': 'JPN', 'limit': 200})
rows = [(d['id'], d['attributes'].get('customerPrice')) for d in res.get('data', [])]
print(st, len(rows))
hits = [r for r in rows if str(r[1]) in ('300', '300.0')]
print('300 hits:', hits[:5])
print('sample:', rows[:5])
