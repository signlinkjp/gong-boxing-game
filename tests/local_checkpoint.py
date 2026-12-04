from test_web import *
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path='/tmp/fpc/chromium',args=['--no-sandbox','--enable-unsafe-swiftshader'])
    page=browser.new_page(viewport={'width':390,'height':844})
    # Exercise the state machine without software-rendering contention.
    
    httpd,url=serve()
    page.goto(url)
    page.evaluate("S.sfx=false;S.bgm=false;document.getElementById('splashTap').click();sleep=()=>Promise.resolve()")
    for rounds in [3,5]:
        page.evaluate(f"start({{mode:'local',rounds:{rounds}}})")
        for i in range(rounds*2):
            page.wait_for_function("match.phase==='handoff'",timeout=8000)
            page.evaluate("document.getElementById('handoffGo').click()")
            pick(page,'L')
            page.wait_for_function("match.phase==='handoff'",timeout=8000)
            page.evaluate("document.getElementById('handoffGo').click()")
            pick(page,'R' if i%2==0 else 'L')
            page.wait_for_function(f"match.exchange.length>={i+1}")
        page.wait_for_function("screen==='result'")
        print(page.evaluate('FP3D.stats()'),rounds,page.locator('#total').inner_text(),flush=True)
        page.evaluate("abortMatch()")
    browser.close()
