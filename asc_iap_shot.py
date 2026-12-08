import sys, os, json, time, urllib.request
sys.path.insert(0, '/workspace/tmp-asc')
from asc import api

IAP = '6844481432'
PNG = '/workspace/work/fivepunch-store/iphone-ja-06-pro.png'

st, res = api(f'/v2/inAppPurchases/{IAP}/appStoreReviewScreenshot')
print('existing', st, json.dumps(res, ensure_ascii=False)[:200])
if st != 200 or not res.get('data'):
    size = os.path.getsize(PNG)
    st, res = api('/v1/inAppPurchaseAppStoreReviewScreenshots', method='POST', body={"data": {
        "type": "inAppPurchaseAppStoreReviewScreenshots",
        "attributes": {"fileSize": size, "fileName": "five-punch-pro.png"},
        "relationships": {"inAppPurchaseV2": {"data": {"type": "inAppPurchases", "id": IAP}}}}})
    print('create', st, json.dumps(res, ensure_ascii=False)[:300])
    assert st in (200, 201), 'screenshot create failed'
    sid = res['data']['id']
    data = open(PNG, 'rb').read()
    for op in res['data']['attributes'].get('uploadOperations') or []:
        chunk = data[op['offset']:op['offset'] + op['length']]
        req = urllib.request.Request(op['url'], data=chunk, method=op['method'])
        for h in op.get('requestHeaders') or []:
            req.add_header(h['name'], h['value'])
        with urllib.request.urlopen(req, timeout=180) as r:
            print('  chunk', r.status)
    st, res = api(f'/v1/inAppPurchaseAppStoreReviewScreenshots/{sid}', method='PATCH', body={"data": {
        "type": "inAppPurchaseAppStoreReviewScreenshots", "id": sid, "attributes": {"uploaded": True}}})
    print('commit', st, json.dumps(res, ensure_ascii=False)[:200])
    for _ in range(24):
        st, res = api(f'/v1/inAppPurchaseAppStoreReviewScreenshots/{sid}')
        a = res.get('data', {}).get('attributes', {})
        state = (a.get('assetDeliveryState') or {}).get('state')
        print('  state', state)
        if state in ('COMPLETE', 'FAILED'):
            print(json.dumps(a.get('assetDeliveryState'), ensure_ascii=False)[:400])
            break
        time.sleep(5)
