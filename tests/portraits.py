"""Regression tests. Uses the same embedded assets and an emulated WebView2 bridge."""
from pathlib import Path
import base64
import os
from playwright.sync_api import sync_playwright
from portrait_fixture import image

WEB = Path(__file__).resolve().parents[1] / "web"
ORIGIN = "https://app.anicue.invalid/"
bridge = r"""
window.jobs=[];
window.xml=null;
window.chrome = window.chrome || {};
window.chrome.webview = {
  addEventListener(_, cb) { window.emit = x => cb({data:x}); },
  postMessage(v) {
    jobs.push(v);
    if (!v.id) return;
    let data;
    if(v.cmd==='init') {
      const roles=includedPortraits.map((r,i)=>({
        id:i===11?undefined:r.id, name:r.name,orig:r.name,actor:'Актёр '+(i+1),photo:i%2?'':'https://cdn.anidb.net/images/main/'+r.file
      }));
      const p={uid:'old',show:{title:'Класс превосходства',aid:18844,count:13},last:1,
        episodes:{1:{roles,ready:true,cached:true}},pool:[]};
      data={bundledPortraits:true,state:JSON.parse(localStorage.test||'null')||{version:2,active:'old',projects:[p],auto:true,fetch:true}};
    }
    if(v.cmd==='photo')data=null;
    if(v.cmd==='archive')data=window.xml;
    if(v.cmd==='save'){localStorage.test=JSON.stringify(v.data);data=true}
    queueMicrotask(()=>emit({event:'reply',id:v.id,data}))
  }
};
"""
def test(ctx):
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.set_default_timeout(4000)
    attempts = []
    fixture = image()
    def reply(route):
        url = route.request.url
        if url.startswith(ORIGIN+"portraits/"):
            return route.fulfill(content_type="image/png", body=fixture)
        if url.startswith(ORIGIN):
            path = WEB / url[len(ORIGIN):]
            assert path.resolve().is_relative_to(WEB) and path.is_file()
            return route.fulfill(path=path)
        if url.startswith("https://cdn.anidb.net/images/main/"):
            attempts.append(url)
            if url.endswith("/999888.jpg"):
                return route.fulfill(status=404,headers={"Access-Control-Allow-Origin":"*"},body="Unavailable")
            if url.endswith("/999999.png") and attempts.count(url) == 1:
                return route.fulfill(status=503, headers={"Access-Control-Allow-Origin":"*"},body="Unavailable")
            return route.fulfill(status=200,headers={"Access-Control-Allow-Origin":"*","Content-Type":"image/png"},
                                 body=fixture)
        route.abort()
    page.route("**/*", reply)
    page.add_init_script(bridge)
    page.goto(ORIGIN+"index.html")
    e, click = page.evaluate, page.click
    page.wait_for_selector("#roleList .role:last-child .portraitBox img.tall")
    page.wait_for_timeout(180)
    assert e("document.querySelectorAll('.role .portraitBox img.tall').length") == 12
    assert e("record.roles.every((r,i)=>r.actor==='Актёр '+(i+1))")
    assert e("jobs.filter(v=>v.cmd==='photo'||v.cmd==='archive').length") == 0
    assert not attempts
    click("#copy")
    page.locator("#toast").filter(has_text="Каст в буфере обмена").wait_for()
    raw = e("""async()=>{
      const [item] = await navigator.clipboard.read();
      const blob = await item.getType('image/png');
      const img = await createImageBitmap(blob);
      const canvas=document.createElement('canvas');
      canvas.width=img.width;canvas.height=img.height;
      const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0);
      const colors=Array.from({length:12},(_,i)=>new Set(new Uint32Array(ctx.getImageData(50,117+i*82,40,40).data.buffer)).size);
      return {colors,url:canvas.toDataURL()}
    }""")
    print("Offline cast: 12 images, 12 assignments, 0 network calls. Colors per PNG avatar",raw["colors"])
    assert min(raw["colors"])>120
    if os.getenv("SHOTS"):
        folder=Path(os.environ["SHOTS"])
        (folder/"portrait-card.png").write_bytes(base64.b64decode(raw['url'].split(',')[1]))
        page.locator("#castPanel").screenshot(path=str(folder/"portrait-panel.png"))
    page.locator(".role .person").first.click()
    page.set_input_files("#photoFile",{"name":"test.png","mimeType":"image/png","buffer":fixture})
    page.wait_for_selector('#contents img[data-photo^="data:image/jpeg"]')
    click("#confirm")
    page.wait_for_timeout(480)
    page.reload()
    page.wait_for_selector('.role:first-child img[data-photo^="data:image/jpeg"]')
    assert e("record.roles[0].actor==='Актёр 1'")
    page.locator(".role .person").first.click()
    click("#restorePhoto");click("#confirm")
    assert e("!record.roles[0].customPhoto")
    print("Local override, reload, restore OK")
    e("""()=>{
      xml='<anime id="18844"><characters><character id="740"><name>Mei</name><picture>99123.png</picture></character><character id="500"><name>Extra</name><picture>77.png</picture></character></characters></anime>';
      project.pool=[{id:741,name:'Sam',photo:'https://cdn.anidb.net/images/65/99124.png'}];
      record.roles=[{id:740,name:'Моё имя',actor:'a'},{id:741,name:'Сам',actor:'b'}];
      renderCast();
    }""")
    page.wait_for_selector('.role:first-child .portraitBox img.tall')
    page.wait_for_selector('.role:last-child .portraitBox img.tall')
    assert e("record.roles.length===2 && record.roles[0].name==='Моё имя'&&record.roles[1].actor==='b'&&record.roles[0].photo.endsWith('99123.png')")
    assert e("jobs.filter(v=>v.cmd==='storePortrait').length===2")
    print("Missing URLs repaired via season XML and saved project. No extra roles. Fallback persisted.")
    retry="https://cdn.anidb.net/images/main/999999.png"
    assert not e("url=>portraits.get(url)",retry)
    assert e("url=>portraits.get(url).then(v=>v.startsWith('data:image/png;base64,'))",retry)
    assert e("url=>portraits.get(url).then(v=>Boolean(v))",retry)
    assert attempts.count(retry)==2
    assert e(r"""()=>{
        const t=document.createElement('template');
        t.innerHTML=`<ul>
        <li><a href="/character/111" style="background-image:url('//cdn.anidb.net/images/65/31.jpg')">M</a></li>
        <li><a href="/character/112"><img data-lazy-src="/images/90/41.png"></a><a href="/character/112">S</a></li>
        <li><a href="/character/113">T</a><a href="/creator/7"><img src="/images/90/55.png"></a></li>
        <li><a href="/character/114"><img srcset="/images/thumbs/119.webp 1x, /images/main/119.webp 2x">K</a></li>
        </ul>`;
        const got=aniCueExtract(t.content,'https://anidb.net/episode/100').roles;
        return got[0].photo.endsWith('31.jpg') && got[1].photo.endsWith('41.png')&&!got[2].photo&&got[3].photo.endsWith('119.webp');
    }""")
    click('#options');click('#refreshPortraits')
    assert e("record.roles.length===2&&record.roles[0].actor==='a'")
    assert not errors,errors
    print("Retry after 503, DOM images, no creator mix-up, manual refresh OK")
    e("""() => {
        project.show.aid=16367;
        xml='<anime id="16367"><characters><character id="119219"><picture>268597.jpg</picture></character></characters></anime>';
        project.pool=[];
        record.eid=251907;
        record.roles=[{id:119219,name:'Оливье',actor:'a',photo:'https://cdn.anidb.net/images/main/999888.jpg'},
          {id:119220,name:'Роланд',actor:'b'}, {id:989990,name:'Позднее фото',actor:'c'}];
        renderCast();
    }""")
    page.wait_for_selector('.role:first-child img.tall[data-photo$="268597.jpg"]')
    page.wait_for_selector('.role:nth-child(2) img.tall[data-photo$="271974.jpg"]')
    assert e("""() => {
        const late = {kind:'db',roles:[{id:989990,name:'Новое имя',photo:'https://cdn.anidb.net/images/main/990101.jpg'},
            {id:989991,name:'Лишняя роль'}]};
        dbPage(late,'https://anidb.net/episode/251906');
        if(record.roles[2].photo) return false;
        dbPage(late,'https://anidb.net/episode/251907');
        return record.roles.length===3 && record.roles[2].name==='Позднее фото' &&
          record.roles.map(r=>r.actor).join('')==='abc' && cardData().roles.every(r=>r.photo);
    }""")
    page.wait_for_selector('.role:last-child img.tall[data-photo$="990101.jpg"]')
    assert not errors,errors
    print("Vanitas #251907, stale link, fallback, late portrait, assignments OK")
    page.close()

if __name__=="__main__":
    with sync_playwright() as pw:
        opts={"args":["--no-sandbox","--disable-dev-shm-usage"]}
        if os.getenv("CHROMIUM"):opts["executable_path"]=os.environ["CHROMIUM"]
        browser=pw.chromium.launch(**opts)
        test(browser.new_context(permissions=["clipboard-write","clipboard-read"],viewport={"width":1450,"height":1350}))
        browser.close()
