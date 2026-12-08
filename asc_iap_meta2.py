import sys, json, time
sys.path.insert(0, '/workspace/tmp-asc')
from asc import api

IAP = '6844481432'
PP_JPN_300 = 'eyJzIjoiNjg0NDQ4MTQzMiIsInQiOiJKUE4iLCJwIjoiMTAwMjYifQ'

JA_NAME = 'FIVE PUNCH!! PRO'
EN_NAME = 'FIVE PUNCH!! PRO'
JA_DESC = 'ルーム対戦・QRコード対戦・トーナメントを解放します（買い切り）。CPU戦と2人対戦は無料のまま遊べます。'
EN_DESC = 'Opens Room Match, QR Match and the Tournament. A one-time purchase; CPU and 2-player matches stay free.'

print('== localizations')
st, res = api(f'/v2/inAppPurchases/{IAP}/inAppPurchaseLocalizations', {'limit': 50})
have = {}
if st == 200:
    have = {d['attributes']['locale']: d['id'] for d in res.get('data', [])}
for loc, nm, ds in (('ja', JA_NAME, JA_DESC), ('en-US', EN_NAME, EN_DESC)):
    if loc in have:
        st, res = api(f"/v2/inAppPurchaseLocalizations/{have[loc]}", method='PATCH', body={"data": {
            "type": "inAppPurchaseLocalizations", "id": have[loc],
            "attributes": {"name": nm, "description": ds}}})
    else:
        body = {"data": {"type": "inAppPurchaseLocalizations",
                         "attributes": {"locale": loc, "name": nm, "description": ds},
                         "relationships": {"inAppPurchase": {"data": {"type": "inAppPurchases", "id": IAP}}}}}
        st, res = api('/v2/inAppPurchaseLocalizations', method='POST', body=body)
    print(loc, st, json.dumps(res, ensure_ascii=False)[:200])

print('== price schedule')
st, res = api(f'/v2/inAppPurchases/{IAP}/iapPriceSchedule')
print('existing', st, json.dumps(res, ensure_ascii=False)[:200])
if st != 200 or not res.get('data'):
    body = {"data": {"type": "inAppPurchasePriceSchedules", "relationships": {
        "inAppPurchase": {"data": {"type": "inAppPurchases", "id": IAP}},
        "baseTerritory": {"data": {"type": "territories", "id": "JPN"}},
        "manualPrices": {"data": [{"type": "inAppPurchasePrices", "id": "${p0}"}]}}},
        "included": [{"type": "inAppPurchasePrices", "id": "${p0}",
                      "relationships": {"inAppPurchasePricePoint": {
                          "data": {"type": "inAppPurchasePricePoints", "id": PP_JPN_300}}}}]}
    st, res = api('/v2/inAppPurchasePriceSchedules', method='POST', body=body)
    if st not in (200, 201):
        st, res = api('/v1/inAppPurchasePriceSchedules', method='POST', body=body)
    print('create', st, json.dumps(res, ensure_ascii=False)[:400])

print('== availability')
st, res = api(f'/v2/inAppPurchases/{IAP}/inAppPurchaseAvailability')
print('existing', st, json.dumps(res, ensure_ascii=False)[:200])
if st != 200:
    st, res = api('/v1/territories', {'limit': 200})
    ids = [d['id'] for d in res.get('data', []) if d['id'] != 'CHN']
    print('territories', len(ids))
    body = {"data": {"type": "inAppPurchaseAvailabilities", "relationships": {
        "inAppPurchase": {"data": {"type": "inAppPurchases", "id": IAP}},
        "availableTerritories": {"data": [{"type": "territories", "id": t} for t in ids]}}}}
    st, res = api('/v2/inAppPurchaseAvailabilities', method='POST', body=body)
    if st not in (200, 201):
        st, res = api('/v1/inAppPurchaseAvailabilities', method='POST', body=body)
    print('create', st, json.dumps(res, ensure_ascii=False)[:400])

print('== versions again')
st, res = api(f'/v2/inAppPurchases/{IAP}/versions')
print(st, json.dumps(res, ensure_ascii=False)[:600])

print('== state')
st, res = api(f'/v2/inAppPurchases/{IAP}')
a = res.get('data', {}).get('attributes', {})
print(st, a.get('name'), a.get('productId'), a.get('state'))
