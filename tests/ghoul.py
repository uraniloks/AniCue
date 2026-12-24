"""Offline regression for 14 roles, failed metadata requests and late AniDB images."""
import os
from ui import WEB, URL, bridge, sync_playwright
from portrait_fixture import image

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM"))
    page = browser.new_page(viewport={"width": 1380, "height": 850})
    page.set_default_timeout(6500)
    errors, archive_requests = [], []
    page.on("pageerror", lambda e: errors.append(str(e)))
    fixture = image()
    def route(r):
        url = r.request.url
        if url.startswith(URL.rsplit("/", 1)[0]+"/"):
            return r.fulfill(path=WEB / url.split("/", 3)[-1])
        headers = {"Access-Control-Allow-Origin":"*"}
        if url.startswith("https://cdn.anidb.net/images/main/") and not url.endswith("999000.jpg"):
            return r.fulfill(headers=headers, content_type="image/png", body=fixture)
        if url.startswith("https://animap.id/api/anidb/"):
            archive_requests.append(url)
            if url.endswith("/98765/raw/xml"):
                return r.fulfill(headers=headers, content_type="application/xml", body=(
                    '<anime id="98765"><characters><character id="991001"><name>One</name>'
                    '<picture>72880.jpg</picture><gender>male</gender></character>'
                    '<character id="991002"><picture>72881.jpg</picture></character></characters></anime>'))
            if url.endswith("/98766/raw/xml"):
                return r.fulfill(headers=headers, content_type="application/xml", body=(
                    '<anime id="98765"><characters><character id="991001"><picture>111.jpg</picture>'
                    '</character></characters></anime>'))
        r.abort()
    page.route("**/*",route)
    page.add_init_script("window.samples={};" + bridge.replace("tasks.push(v);",
        "tasks.push(v); if(v.cmd==='archive' && v.aid===98765)return;"))
    page.goto(URL)
    page.wait_for_selector(".role")
    run = page.evaluate
    run("""() => {
        const ids=[65636,65637,65638,67130,67131,66564,70247,68389,68405,66561,66562,66563,67128,67129];
        const p = newProject({title:'Токийский гуль',aid:10401,count:12,checkedAid:10401});
        state.projects.push(p);
        p.episodes[1]={eid:160686,cached:true,roles:ids.map((id,i)=>({
          id,name:['Kaneki Ken','Kirishima Touka'][i]||'Роль '+i,actor:'Ник '+i}))};
        activate(p,{fromWeb:true,n:1});
    }""")
    print("Ghoul URLs with AniMap unavailable",run("record.roles.filter(r=>portraits.source(r)).length"),"/ 14")
    assert run("record.roles.every(r=>portraits.source(r))")
    page.locator('.role img.tall').nth(13).wait_for(state="attached")
    assert run("[...document.querySelectorAll('.role img')].filter(n=>n.naturalWidth).length===14")
    assert run("record.roles.every((r,i)=>r.actor==='Ник '+i) && cardData().roles.every(r=>r.photo)")
    assert run("portraits.source(record.roles[0]).endsWith('/156345.jpg')")
    assert run("portraits.source({id:72229,name:'Kaneki Ken'}).endsWith('/166667.jpg')")
    run("""() => {
        project.show.aid=98765;
        project.pool=[];
        record.roles=[{id:991001,actor:'Ник',name:'Один'}];
        renderCast();
    }""")
    page.wait_for_selector('.role img.tall[data-photo$="/72880.jpg"]')
    assert run("record.roles.length===1 && record.roles[0].actor==='Ник'")
    assert archive_requests.count('https://animap.id/api/anidb/98765/raw/xml') == 1
    assert not run("async()=> (await portraits.archive(98766)).length")
    print("Stalled native archive, browser fallback, deduplication and wrong season OK")
    run("""() => {
        project.show.aid=98766;
        record.roles=[{id:991030,actor:'а',name:'Своё имя',photo:'https://cdn.anidb.net/images/main/999000.jpg'}];
        renderCast();
    }""")
    page.wait_for_selector('.role .portraitBox[title]')
    assert run("""() => {
        const t=document.createElement('template');
        t.innerHTML='<section class="g_section"><div><a href="/images/main/3312.jpg"><img src="/images/65/3312.jpg"></a><div><a href="/character/991030">Hero</a></div></div>'+
          '<div><a href="/character/991031">Other</a><a href="/creator/7"><img src="/images/main/21.png"></a></div></section>';
        const s=aniCueExtract(t.content,'https://anidb.net/anime/98766');
        dbPage(s,'https://anidb.net/anime/98766');
        return s.roles[0].photo.endsWith('/3312.jpg')&&!s.roles[1].photo;
    }""")
    page.wait_for_selector('.role img.tall[data-photo$="/3312.jpg"]')
    assert run("record.roles.length===1 && record.roles[0].name==='Своё имя' && record.roles[0].actor==='а'")
    assert not errors, errors
    print("Late gallery image replaced a dead URL without touching names or cast OK")
    run("""() => {
        record.roles.push({name:'Без ID'}, {id:991033,name:'Битый URL',photo:'https://cdn.anidb.net/images/main/999000.jpg'});
        renderCast();
    }""")
    run("portraits.repair(true)")
    status = page.inner_text("#toast")
    assert "1 из 3" in status and "нет ссылки · 1" in status and "не удалось загрузить · 1" in status, status
    print("Manual check distinguishes missing URLs from download errors")
    assert not errors, errors
    browser.close()
