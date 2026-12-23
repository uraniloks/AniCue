"""Online integration test for the eight visible roles from AniDB episode 251907."""
import os
from ui import WEB, URL, bridge, sync_playwright

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM"))
    page = browser.new_page(viewport={"width": 1280, "height": 900})
    def route(r):
        if r.request.url.startswith(URL.rsplit('/',1)[0]+'/'):
            r.fulfill(path=WEB / r.request.url.split('/',3)[-1])
        elif r.request.url.startswith("https://cdn.anidb.net/images/main/"):
            r.continue_()
        else:
            r.abort()
    page.route("**/*",route)
    page.add_init_script("window.samples={};" + bridge)
    page.goto(URL)
    page.wait_for_selector(".role")
    result = page.evaluate("""async () => {
        const ids=[119219,119220,123379,123448,123447,123446,123449,123433];
        const names=['Olivier','Roland Fortis','Sougetsu no Kyuuketsuki','Astolfo no Chichi',
            'Astolfo no Haha','Astolfo no Imouto','Kyuuketsuki no Shounen','Marco'];
        const p = newProject({title:'Мемуары Ванитаса 2',aid:16367,count:12,checkedAid:16367});
        state.projects.push(p);
        p.episodes[6]={eid:251907,cached:true,roles:ids.map((id,i)=>({id,name:names[i],actor:'Ник '+i}))};
        activate(p,{fromWeb:true,n:6});
        const data = cardData();
        const loaded = await Promise.all(data.roles.map(r=>portraits.get(r.photo)));
        const img = await createImageBitmap(await renderCard(data));
        const canvas = document.createElement('canvas');
        canvas.width=img.width;canvas.height=img.height;
        const ctx = canvas.getContext('2d',{willReadFrequently:true});
        ctx.drawImage(img,0,0);
        const colors=ids.map((_,i)=>new Set(new Uint32Array(ctx.getImageData(50,117+i*82,40,40).data.buffer)).size);
        return {decoded:loaded.filter(Boolean).length,colors,
            visible:[...document.querySelectorAll('.role .portraitBox img')].filter(n=>n.naturalWidth>0).length,
            actors:record.roles.every((r,i)=>r.actor==='Ник '+i)};
    }""")
    print(result)
    assert result["actors"] and result["decoded"] == result["visible"] == 8 and min(result["colors"]) > 120
    browser.close()
