"""Verify the shell and native child rectangle across resize breakpoints."""
import os
from pathlib import Path
from ui import WEB, URL, bridge, sync_playwright

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM"))
    page = browser.new_page(viewport={"width": 1440, "height": 900}, device_scale_factor=1.25, locale='ru-RU')
    page.set_default_timeout(4000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.route("**/*", lambda r: r.fulfill(path=WEB / r.request.url.split("/",3)[-1]) if
               r.request.url.startswith(URL.rsplit("/",1)[0]+"/") else r.abort())
    page.add_init_script("window.samples={};"+bridge)
    page.goto(URL)
    page.wait_for_selector(".role")
    run, click = page.evaluate, page.click
    run('document.fonts.ready')
    def shot(name):
        if os.getenv('SHOTS'):
            page.screenshot(path=Path(os.environ['SHOTS']) / (name+'.png'))
    def settle():
        run("()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())))")
    def resize(w, h):
        page.set_viewport_size(dict(width=w,height=h))
        settle()
    def check():
        overflow = run("""() => {
          const out=[];
          for (const e of $$('html,body,header,main,#landing,#viewport,#workspace,#castPanel,.castHead,.castFoot,.role,.filterRow,#roleList,#toolbar,#files,#fileBar,#subbar,#updateBanner,dialog')) {
            if(e.offsetWidth && e.scrollWidth > e.clientWidth+1)
              out.push([e.id||e.className||e.tagName,e.scrollWidth,e.clientWidth]);
          }
          const rect = id=>el(id).getBoundingClientRect();
          if(Math.abs(rect('winClose').right-innerWidth)>1)out.push('close');
          if($('header .spacer').offsetWidth<32)out.push('drag area');
          if(!el('castPanel').hidden) {
            if(rect('copy').bottom>innerHeight || !rect('copy').width)out.push('copy');
            if(!el('roleList').hidden&&rect('roleList').height<48)out.push(['list',rect('roleList').height]);
          }
          if(!el('workspace').hidden&&!el('landing').hidden) {
            const center=(rect('query').left+rect('query').right)/2;
            if(Math.abs(center-rect('workspace').width/2)>32)out.push(['query',center]);
          }
          if(!modal.open&&pane()) {
            const v=tasks.filter(t=>t.cmd==='bounds').at(-1);
            if(el('workspace').hidden) {
              if(v.tab!==0)out.push(['native overlay',v.tab]);
            } else if(v.tab!==pane()||['left','top','right','bottom'].some((k,i)=>
              v[['x','y','r','b'][i]]!==Math.round(rect('viewport')[k]*devicePixelRatio)))out.push(['bounds',v]);
          }
          return out;
        }""")
        assert not overflow,(page.viewport_size,overflow)
    widths = [1440,1271,1270,1201,1200,1141,1140,1091,1090,1041,965,931,930,915,850,840,820,819,760,759,640,561,560,512,500]
    for w in widths:
        resize(w,410)
        check()
    shot("mini-home")
    run("deliver({event:'update',status:'available',version:'2.1.5'})")
    check()
    click('#castToggle')
    check()
    click('#findCast')
    shot("mini-roles")
    check()
    click('#closeSearch')
    click('#add')
    check()
    click('#dismiss')
    click('#castToggle')
    click('#local')
    check()
    shot("mini-files")
    click('#aj')
    run("pages[1].alternative={query:'Тест'};bar()")
    settle()
    check()
    click('#castToggle')
    check()
    assert run("tasks.filter(v=>v.cmd==='bounds').at(-1).tab") == 0
    click('#castToggle')
    check()
    assert run("tasks.filter(v=>v.cmd==='bounds').at(-1).tab") == 1
    for w in reversed(widths):
        resize(w,410 if w <= 930 else 670)
        check()
    click('#bannerLater')
    settle()
    check()
    grab = page.locator('#splitter')
    area = grab.bounding_box()
    x, y = area['x'] + 4, area['y'] + 70
    page.mouse.move(x, y)
    page.mouse.down()
    page.mouse.move(x-113, y, steps=8)
    page.mouse.up()
    settle()
    assert abs(grab.bounding_box()['x'] - area['x'] + 113) <= 1
    check()
    grab.press('Home')
    settle()
    assert run("el('castPanel').offsetWidth") == 340
    check()
    grab.press('Enter')
    settle()
    assert abs(grab.bounding_box()['x'] - area['x']) <= 1
    click('#castToggle')
    settle()
    check()
    assert run("el('workspace').offsetWidth===innerWidth")
    click('#castToggle')
    click('#home')
    resize(820,410)
    click('#findCast')
    run("status('Не удалось получить каст', true)")
    check()
    shot('short-cast')
    resize(500,410)
    assert page.is_visible('#castPanel') and not page.is_visible('#workspace')
    click('#closeSearch')
    click('#settings')
    check()
    click('#dismiss')
    click('#source')
    check()
    click('#dismiss')
    resize(1440,900)
    run('status()')
    check()
    shot('desktop')
    assert not errors,errors
    print("Resize 500..1440, minimum height 410, panel drag and keyboard, full-width cast, native bounds at 125% OK")
    browser.close()
