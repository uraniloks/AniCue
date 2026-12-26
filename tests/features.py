"""Use the real editor and PNG renderer with an in-memory host."""
import base64
import os
from pathlib import Path
from ui import WEB, URL, bridge, sync_playwright
from portrait_fixture import image

shots = Path(os.environ["SHOTS"]) if os.getenv("SHOTS") else None
sample = """<anime id="16367"><characters>
<character id="1" type="main character in"><name>One</name><gender>male</gender></character>
<character id="2" type="secondary cast in"><name>Two</name><gender>female</gender></character>
<character id="3" type="secondary cast in"><name>Three</name><gender>male</gender></character>
<character id="4" type="secondary cast in"><name>Four</name><gender>female</gender></character>
<character id="5" type="appears in"><name>Five</name><gender>unknown</gender></character>
<character id="6" type="secondary cast in"><name>Six</name><gender>female</gender></character>
<character id="7" type="secondary cast in"><name>Seven</name><gender>female</gender></character>
<character id="8" type="appears in"><name>Eight</name><gender>male</gender></character>
</characters></anime>"""

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM"))
    page = browser.new_page(viewport={"width": 1310, "height": 810}, locale="ru-RU")
    page.set_default_timeout(4000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.route("**/*", lambda r: r.fulfill(path=WEB / r.request.url.split("/",3)[-1]) if
               r.request.url.startswith(URL.rsplit("/",1)[0]+"/") else r.abort())
    fixture = base64.b64encode(image()).decode('ascii')
    page.add_init_script("window.samples={};window.fixture='data:image/png;base64," + fixture + "';" + bridge
        .replace("data={state:", "data={version:'2.1.6',state:")
        .replace("data=window.samples[v.url]||null", "data=window.fixture")
        .replace("if(v.cmd==='lookup')", "if(v.cmd==='archive')data=window.xml;if(v.cmd==='lookup')"))
    page.goto(URL)
    run, click, select = page.evaluate, page.click, page.select_option
    def shot(name):
        if shots:
            page.screenshot(path=shots / (name + ".png"))
    def shown():
        return run("$$('.role:not([hidden])').map(b=>record.roles[+b.dataset.index].id)")
    def update(version, status="available"):
        run("([version,status])=>deliver({event:'update',status,version})", [version, status])
    def count(cmd):
        return run("cmd=>tasks.filter(t=>t.cmd===cmd).length", cmd)
    page.wait_for_selector("#releaseNotes")
    assert run("portraits.source({id:89342})==='https://cdn.anidb.net/images/main/65140.png'")
    run("document.fonts.ready")
    shot("notes")
    assert count('checkUpdate') == 1 and not count('save')
    update('2.1.7')
    click('#gotIt')
    assert page.is_visible("#updateBanner") and "2.1.7" in page.inner_text("#bannerMessage")
    shot("banner")
    click('#bannerLater')
    update('2.1.7')
    assert not page.is_visible("#updateBanner")
    update('2.1.8')
    assert page.is_visible("#updateBanner")
    page.reload()
    page.wait_for_selector(".role")
    assert not page.is_visible('#modal')
    run("deliver({event:'update',status:'error',message:'Нет сети'})")
    assert not page.is_visible("#updateBanner")
    update('2.1.7')
    run("deliver({event:'update',status:'error',message:'Загрузка прервалась'})")
    assert page.inner_text('#bannerUpdate') == 'Повторить'
    click('#bannerUpdate')
    assert page.is_disabled('#bannerUpdate') and count('checkUpdate') == 2
    update('2.1.7')
    click('#settings')
    page.fill('#team','Актёры')
    click('#whatsNew')
    assert page.is_visible('#notesInSettings') and page.input_value('#team') == 'Актёры'
    click('#dismiss')
    update('2.1.7')
    click('#bannerUpdate')
    assert not count('downloadUpdate')
    click('#updateAction')
    assert count('downloadUpdate') == 1
    run("deliver({event:'updateProgress',percent:43})")
    assert '43%' in page.inner_text('#updateStatus')
    click('#postpone')
    update('2.1.7','ready')
    assert not count('installUpdate') and page.is_visible('#updateBanner')
    click('#bannerUpdate')
    click('#updateAction')
    assert count('installUpdate') == 1 and count('save') == 1
    assert run("tasks.filter(v=>['save','installUpdate'].includes(v.cmd)).map(v=>v.cmd)") == ['save','installUpdate']
    print("New version notice, snooze, update from main view, changelog once and re-open OK")
    page.reload()
    page.wait_for_selector('.role')
    run("""xml=>{
      window.xml=xml;
      const p=newProject({title:'Мемуары Ванитаса 2',aid:16367,count:12});
      state.projects.push(p);
      p.episodes[6]={eid:251907,cached:true,roles:[1,2,3,4,5].map(id=>({
        id,name:'Герой '+id,orig:'Name '+id,voice:'Seiyuu '+id,actor:id===1?'Мой ник':'',
        photo:'https://cdn.anidb.net/images/main/42.jpg'
      }))};
      p.pool=[6,7,8].map(id=>({id,name:'Роль '+id}));
      activate(p,{fromWeb:true,n:6,initial:true});
    }""", sample)
    assert run("tasks.filter(v=>v.cmd==='archive' && v.aid===16367).length") == 1, run("tasks.filter(v=>v.cmd==='archive')")
    assert run("record.roles.map(r=>[r.type,r.gender])") == [
        ['main','male'],['second','female'],['second','male'],['second','female'],['other',None]]
    assert run("record.roles[0].actor==='Мой ник'&&record.roles[0].name==='Герой 1'&&project.pool.length===3")
    select('#castType','second')
    select('#castGender','female')
    assert shown() == [2,4] and page.inner_text('#matchCount') == '2/5'
    assert run('cardData().roles.length') == 5
    shot("filtered")
    page.fill('.role[data-index="1"] input','Актриса')
    page.press('.role[data-index="1"] input','Enter')
    assert run("document.activeElement.closest('.role').dataset.index") == '3'
    page.fill('.role[data-index="3"] input','Ник 2')
    assert run("record.roles.map(r=>r.actor)") == ['Мой ник','Актриса','','Ник 2','']
    click('#findCast')
    page.fill('#castSearch','актр')
    assert shown() == [2]
    page.fill('#castSearch','Seiyuu 4')
    assert shown() == [4]
    page.fill('#castSearch','No such name')
    assert page.is_visible('#noMatches')
    click('#showAll')
    assert shown() == [1,2,3,4,5]
    click('#unassigned')
    assert shown() == [3,5]
    page.fill('.role[data-index="2"] input','Рэй')
    page.press('.role[data-index="2"] input','Enter')
    page.wait_for_timeout(80)
    assert shown() == [5]
    click('#clearFilters')
    select('#castGender','unknown')
    assert shown() == [5]
    click('.role[data-index="4"] .person')
    select('#editType','main')
    select('#editGender','female')
    click('#confirm')
    click('#clearFilters')
    run("cast.enrich([{id:5,type:'other',gender:'male'}])")
    assert run("record.roles[4].type==='main'&&record.roles[4].gender==='female'")
    click('#add')
    select('#poolType','second')
    select('#poolGender','female')
    click('#pickFound')
    shot("cast-picker")
    assert page.locator('#candidates .selected').count() == 2
    select('#poolGender','male')
    assert not page.locator('[data-pick]').count()
    click('#withSelection')
    assert shown() == [1,2,3,4,5,6,7]
    run('flush()')
    page.reload()
    page.wait_for_selector('.role')
    assert shown() == [1,2,3,4,5,6,7]
    assert run("record.roles[4].gender==='female'&&record.roles[5].type==='second'")
    print("Old projects, exact IDs, filters, search, empty state, Enter, manual overrides, multi-select OK")
    html = '''<h3>Main Characters (1)</h3><div class="character"><a href="/character/1">One</a>
        <span class="tags">18, male, black hair</span><div class="seiyuu"><span class="gender">female</span></div></div>
        <h3>Secondary Cast</h3><div class="g_card"><a href="/character/2">Two</a>
        <a href="/tag/2">female</a></div>
        <h3>Appears</h3><div class="character"><a href="/character/3">Three</a>
        <a href="/creator/3" title="male">Actor</a></div>'''
    got = run("""html=>{const t=document.createElement('template');t.innerHTML=html;
      return rolesFrom(aniCueExtract(t.content,'https://anidb.net/episode/6').roles).map(r=>[r.type,r.gender])}""",html)
    assert got == [['main','male'],['second','female'],['other','']],got
    real = WEB.parent / 'target/online/vani.xml'
    if real.exists():
        stats = run("""xml=>{
          const p=newProject({title:'Мемуары Ванитаса 2',aid:16367,count:12});
          state.projects.push(p);activate(p,{fromWeb:true,initial:true});xmlData(xml);
          return ['main','second','other'].map(t=>p.pool.filter(r=>r.type===t).length);
        }""",real.read_text(encoding="utf-8"))
        assert stats == [2,15,24],stats
        print("Vanitas season XML types",stats)
    run("""()=>{
        project.show.title='Класс превосходства';project.demo=false;
        const actors=['актёр 1','актёр 2','актёр 3','актёр 4','актёр 5','актёр 6','актёр 7'];
        record.roles=includedPortraits.slice(0,7).map((r,i)=>({id:r.id,name:r.name,
            actor:actors[i],orig:'Original',voice:'Private',type:'main'}));
        record.source='AniDB';heading();renderCast();
        window.texts=[];const prev=CanvasRenderingContext2D.prototype.fillText;
        CanvasRenderingContext2D.prototype.fillText=function(t,...args){texts.push(t);return prev.call(this,t,...args)};
    }""")
    click('#preview')
    page.wait_for_selector('#shot')
    assert run("!texts.some(t=>/AniDB|AniCue|Назначено|КАСТ ОЗВУЧКИ|Private|Original|✓/.test(t))")
    assert run("texts.includes('Класс превосходства')&&texts.includes('актёр 2')&&texts.length===16")
    if shots:
        with page.expect_download() as download:
            click('#getShot')
        download.value.save_as(shots / 'clean.png')
    click('#dismiss')
    run("record.roles[1].actor='';renderCast()")
    click('#preview')
    page.wait_for_selector('#shotAssigned')
    click('#shotAssigned')
    page.wait_for_selector('#shotAssigned:enabled')
    run('el("shot").decode()')
    assert run("state.only&&el('shot').naturalHeight===117+6*82&&cardData().roles.length===6")
    click('#dismiss')
    long = run("""async()=>{
        const roles = Array.from({length:32},(_,i)=>({name:i===0?'Очень длинное имя героя с двумя фамилиями':'Герой '+(i+1),
          actor:i===1?'ОченьДлинныйНикДляПроверкиПереносаСтрок':'Ник '+(i+1)}));
        const blob=await renderCard({show:{title:'Провожающая в последний путь Фрирен'},ep:21,roles,team:'Команда'});
        const im=await createImageBitmap(blob);
        const raw=await new Promise(resolve=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.readAsDataURL(blob)});
        return [im.width,im.height,raw];
    }""")
    assert long[:2] == [1920,96+16*82+60]
    if shots:
        (shots/'long.png').write_bytes(base64.b64decode(long[2].split(',')[1]))
    print("Clean PNG, no service labels, preview switch, assigned only, multi-column long list OK")
    assert not errors, errors
    browser.close()
