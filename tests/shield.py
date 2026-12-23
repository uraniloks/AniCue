"""Frame IPC, shield states, CSP, real DOM fixtures if present. No live network."""
import os, sys
from pathlib import Path
sys.dont_write_bytecode=True
from ui import WEB, URL, bridge, samples, SAMPLES
from playwright.sync_api import sync_playwright

def frame(ctx,native):
    page=ctx.new_page()
    page.set_default_timeout(3000)
    errors=[]
    page.on('pageerror',lambda e: errors.append(str(e)))
    page.route('**/*',lambda r:r.fulfill(path=WEB/r.request.url.split('/',3)[-1]) if r.request.url.startswith(URL.rsplit('/',1)[0]+'/') else r.abort())
    import json
    page.add_init_script("window.samples="+json.dumps(samples())+';'+bridge.replace('data={state:',"data={maximized:true,drag:"+str(native).lower()+",state:"))
    page.goto(URL)
    page.wait_for_selector('#winMax[title="Восстановить"]')
    run=page.evaluate
    run('document.fonts.ready')
    for w in [840,850,915,916,930,965,966,1040,1041,1080,1140,1141,1280,1440,1920,2560]:
        page.set_viewport_size(dict(width=w,height=650))
        sizes=run("""() => {
          const h=document.querySelector('header');
          const boxes=[...h.querySelectorAll('button')].map(e=>e.getBoundingClientRect());
          return [h.scrollWidth-innerWidth,boxes.at(-1).right-innerWidth,
                  boxes.every((b,i)=>!i||b.left>=boxes[i-1].right-0.1),
                  h.querySelector('.spacer').offsetWidth]
        }""")
        assert sizes[0]<=0 and abs(sizes[1])<1 and sizes[2] and sizes[3]>=32,(w,sizes)
    page.set_viewport_size(dict(width=1440,height=900))
    page.wait_for_timeout(300)
    if os.getenv('SHOTS') and native:
        page.screenshot(path=str(Path(os.getenv('SHOTS'))/'window.png'))
        page.locator('header').screenshot(path=str(Path(os.getenv('SHOTS'))/'header.png'))
    click=page.click
    for target,cmd in [('winMin','minimize'),('winMax','maximize'),('winClose','close')]:
        click('#'+target)
        assert run("tasks.filter(t=>t.cmd==='window').at(-1).action")==cmd
    run("deliver({event:'window',maximized:false});tasks.length=0")
    assert page.get_attribute('#winMax','title')=='Развернуть'
    page.mouse.dblclick(840,29)
    page.mouse.move(840,29)
    page.mouse.down()
    page.mouse.move(860,29)
    page.mouse.up()
    calls=run("tasks.filter(t=>t.cmd==='window').map(t=>t.action)")
    if native:
        assert not calls and run("document.querySelector('header').classList.contains('draggable')")
    else:
        assert calls==['maximize','drag'],calls
    click('#shield')
    assert 'uBlock Origin Lite' in page.inner_text('#contents')
    click('#shieldToggle')
    assert run("tasks.filter(v=>v.cmd==='shield').at(-1).enabled") is False
    run("deliver({event:'shield',enabled:false,ready:false,changed:true})")
    assert page.get_attribute('#shield','data-state')=='off'
    click('#shield')
    click('#shieldToggle')
    assert run("tasks.filter(v=>v.cmd==='shield').at(-1).enabled") is True
    run("deliver({event:'shield',enabled:true,ready:true,network:true,extension:false})")
    click('#shield')
    assert 'Работают встроенные' in page.inner_text('#contents')
    assert 'обновить' in page.inner_text('#shieldToggle')
    click('#shieldCancel')
    run("deliver({event:'shield',enabled:true,ready:true,network:true,extension:true})")
    click('#shield')
    assert 'uBlock Origin Lite включён' in page.inner_text('#contents')
    if os.getenv('SHOTS') and native: page.locator('#modal').screenshot(path=str(Path(os.getenv('SHOTS'))/'shield.png'))
    click('#dismiss')
    assert not errors,errors
    print('Header 840–2560, drag IPC, native controls, uBOL & fallback states OK',native)
    page.close()

def fixture(ctx,url,html,strict,enabled=True):
    page=ctx.new_page()
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    csp="default-src 'none';style-src "+("'none'" if strict else "'unsafe-inline'")
    def fulfill(route):
        if route.request.url!=url:route.abort();return
        route.fulfill(status=200,body=html,headers={'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':csp})
    page.route('**/*',fulfill)
    if enabled:page.add_init_script((WEB/'ads.js').read_text(encoding="utf-8"))
    page.goto(url)
    page.evaluate("""() => {
        const fixture = document.createElement('section');
        fixture.innerHTML='<div class="adfinity_block_41" id="adTest">ad</div><div id="yandex_rtb_test">ad</div><div id="testMovie"><video controls></video><span>Серия 3</span></div>';
        document.body.append(fixture);
    }""")
    page.wait_for_timeout(130)
    stats=page.evaluate("""() => {
        const ads=[...document.querySelectorAll('[id^=yandex_rtb_],[class*=adfinity_block_],.adsbygoogle,#offreklama')];
        return [ads.length,ads.filter(x=>getComputedStyle(x).display!=='none').length,
          getComputedStyle(document.getElementById('testMovie')).display!=='none',
          document.querySelectorAll('#testMovie video').length];
    }""")
    assert stats[0]>=2 and stats[1]==(0 if enabled else stats[0]) and stats[2:]==[True,1],(url,stats)
    assert not errors,errors
    print('DOM',url,'strict CSP',strict,'ads / visible',stats[:2],'player OK')
    page.close()

if __name__=='__main__':
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM'),args=['--no-sandbox','--disable-dev-shm-usage'])
        ctx=browser.new_context(locale='ru-RU')
        frame(ctx,True)
        frame(ctx,False)
        for enabled in (False,True):
            for strict in (False,True):
                fixture(ctx,'https://animejoy.ru/test/','<div id="offreklama">promo</div>',strict,enabled)
        if SAMPLES:
            fixture(ctx,'https://animejoy.ru/tv-serialy/3647-example.html',(SAMPLES/'af').read_text(),False)
            fixture(ctx,'https://old.yummyani.me/catalog/item/test',next(SAMPLES.glob('v2provozh*')).read_text(),True)
        browser.close()
