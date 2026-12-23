"""Run with Playwright + Chromium. Simulate the native IPC boundary, no live sites required."""
import base64, hashlib, json, os, re, sys, tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
WEB=ROOT/'web'
SAMPLES=Path(os.environ['ANICUE_FIXTURES']) if 'ANICUE_FIXTURES' in os.environ else None
URL='https://app.anicue.invalid/index.html'
bridge="""
window.tasks=[];window.chrome=window.chrome||{};
window.chrome.webview={
 addEventListener(_,cb){window.deliver=x=>cb({data:x})},
 postMessage(v){
  tasks.push(v);
  if(!v.id)return;
  let data;
  if(v.cmd==='init')data={state:JSON.parse(localStorage.test||'null'),legacy:JSON.parse(localStorage.legacy||'null')};
  if(v.cmd==='save'){localStorage.test=JSON.stringify(v.data);data=true}
  if(v.cmd==='lookup')data=12345;
  if(v.cmd==='photo')data=window.samples[v.url]||null;
  queueMicrotask(()=>deliver({event:'reply',id:v.id,data}))
 }
};
"""
def samples():
 if not SAMPLES:return {}
 keys=json.loads((SAMPLES/'start.json').read_text(encoding="utf-8"))['first']['roles']
 result={}
 for row in keys:
  u=row.get('photo','')
  if not u:continue
  p=SAMPLES/'testdb'/'cache'/hashlib.sha256(u.encode()).hexdigest()
  if p.exists():result[u]='data:image/jpeg;base64,'+base64.b64encode(p.read_bytes()).decode()
 return result

def reader(context,url,body,playlist=None):
 page=context.new_page()
 def fulfill(route):
  if route.request.url==url:
   route.fulfill(status=200,body=body,headers={'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none';style-src 'unsafe-inline'"})
  else:route.abort()
 page.route('**/*',fulfill)
 page.add_init_script("window.msgs=[];window.chrome=window.chrome||{};window.chrome.webview={postMessage:s=>msgs.push(s)};"+(WEB/'reader.js').read_text(encoding="utf-8"))
 page.goto(url)
 if playlist:
  page.evaluate("""p=>{document.querySelector('.playlists-ajax').innerHTML=p;const list=[...document.querySelectorAll('.playlists-videos li[data-file]')];list.forEach(n=>n.classList.remove('active')); list.find(n=>n.textContent.trim()==='2 серия').classList.add('visible','active')}""",playlist)
 page.evaluate("window.__aniCueRead(true)")
 data=page.evaluate("msgs.at(-1)")
 print('DOM',data.get('kind'),data.get('title'),data.get('ep'),data.get('count'),len(data.get('roles',[])))
 page.close()
 return data
def exercise(pw,work):
 opts={'args':['--no-sandbox','--disable-dev-shm-usage']}
 if os.getenv('CHROMIUM'):opts['executable_path']=os.environ['CHROMIUM']
 browser=pw.chromium.launch(**opts)
 ctx=browser.new_context(permissions=['clipboard-write','clipboard-read'],viewport={'width':1440,'height':900},locale='ru-RU')
 db='https://anidb.net/'
 season=reader(ctx,db+'anime/12345','<h1>Проверка</h1><table><tr><td class="id">1</td><td><a href="/episode/44">The start</a></td></tr><tr><td><a href="/episode/45">2</a></td></tr><tr><td><a href="/episode/999">S1</a></td></tr><tr><td><a href="/character/28">Общая роль</a></td></tr></table>')
 assert season['eps']=={'1':44,'2':45},season
 cast=reader(ctx,db+'episode/44','<table><tr><td><a href="/character/5"><img src="//cdn.anidb.net/images/65/345.jpg"></a></td><td><a href="/character/5">Мэй</a></td><td><a href="/creator/7">Имя</a></td></tr><tr><td><a href="/perl-bin/animedb.pl?show=character&amp;charid=8">Аки</a></td></tr></table>')
 assert len(cast['roles'])==2 and cast['roles'][0]['photo']=='https://cdn.anidb.net/images/main/345.jpg'
 if SAMPLES:
  aj=reader(ctx,'https://animejoy.ru/tv-serialy/3647-example.html',(SAMPLES/'af').read_text(),json.loads((SAMPLES/'ajpl5').read_text())['response'])
  assert aj['ep']==2 and aj['id']==3647 and aj['count']==28 and 'Sousou no Frieren' in aj['aliases'],aj
  ya=reader(ctx,'https://old.yummyani.me/catalog/item/test',next(SAMPLES.glob('v2provozh*')).read_text())
  assert ya['id']==10661 and ya['count']==28 and 'Sousou no Frieren' in ya['aliases'],ya
  tv=reader(ctx,'https://yummyanime.tv/2573-test.html',(SAMPLES/'current-tv').read_text())
  assert tv['id']==2573 and tv['count']==28 and 'Sousou no Frieren' in tv['aliases'],tv
  cf=reader(ctx,db+'episode/123',(SAMPLES/'v2271418').read_text())
  assert cf['gate'] and not cf['roles']
 page=ctx.new_page()
 page.set_default_timeout(3700)
 errors=[]
 page.on('pageerror',lambda e:(errors.append(str(e)),print('Page error',str(e))))
 page.on('console',lambda m:print("console",m.text[:90]) if m.type=='error' else None)
 page.route('**/*',lambda r:r.fulfill(path=WEB/r.request.url.split('/',3)[-1]) if r.request.url.startswith(URL.rsplit('/',1)[0]+'/') else r.abort())
 page.add_init_script("window.samples="+json.dumps(samples())+';'+bridge)
 run,wait,click,fill=page.evaluate,page.wait_for_timeout,page.click,page.fill
 def shot(name):
  if os.getenv('SHOTS'):page.screenshot(path=str(Path(os.getenv('SHOTS'))/('v2-'+name+'.png')))
 def report(tab,url,obj,forced=False):
  page.evaluate('v=>deliver(v)',dict(event='page',tab=tab,url=url,page={**obj,'forced':forced}))
 try:
  page.goto(URL);wait(450)
  print('init',page.inner_text('#title'),page.locator('.role').count(),run('document.images.length'))
  shot('main')
  assert page.locator('.role').count()==6
  if SAMPLES:assert run("document.querySelector('.portraitBox img').naturalWidth>0")
  fill('.actor input','test_voice')
  click('#copy');wait(380)
  assert run("async()=> (await navigator.clipboard.read()).some(it=>it.types.includes('image/png'))")
  print('clipboard PNG OK')
  click('#preview');page.wait_for_selector('#shot');wait(180);shot('card');click('#dismiss')
  click('#add');fill('#manualName','Тест');click('#manual')
  assert page.locator('.role').count()==7
  page.locator('.role .dots').last.click();click('#higher');fill('#roleName','Тест 2');click('#confirm')
  assert run('record.roles[5].name')=='Тест 2'
  click('#all');click('[data-ep="2"]');wait(130);click('#minus')
  assert run("ep===1&&record.roles[0].actor==='test_voice'");wait(380)
  page.reload();wait(160);assert run("record.roles[0].actor==='test_voice'")
  print('edit, reorder, change episode, reload OK')
  page.set_viewport_size({'width':930,'height':605});wait(150);shot('small')
  assert run("document.documentElement.scrollWidth===innerWidth && document.getElementById('copy').getBoundingClientRect().bottom<=innerHeight")
  page.set_viewport_size({'width':1440,'height':900})
  click('[data-provider=y]');fill('#query','Тест');click('#find')
  assert run("tasks.some(x=>x.cmd==='go'&&x.tab===1&&x.url.includes('yummyani.me/search?word='))")
  article='https://old.yummyani.me/catalog/item/example'
  report(1,article,dict(kind='show',title='Тест',aliases=['Test'],site='y',id=343,ep=1,count=2))
  wait(560)
  assert run('project.show.aid===12345 && record.roles.length===0')
  report(2,db+'anime/12345',season);wait(1650)
  assert run("tasks.some(x=>x.cmd==='go'&&x.tab===2&&x.url.endsWith('/episode/44'))")
  assert run('record.roles.length===0 && project.pool.length===1')
  report(2,db+'episode/44',cast)
  assert run("record.roles.length===2 && !record.roles.some(r=>r.id===28)")
  fill('.actor input','Актёр 1');click('#plus');wait(510)
  report(2,db+'episode/44',cast)
  assert run("record.roles.length===0")
  report(2,db+'episode/45',{**cast,'eid':45})
  assert run("record.roles[0].actor==='Актёр 1'")
  fill('.actor input','Актёр 2');click('#minus');wait(525)
  assert run("record.roles[0].actor==='Актёр 1' && tasks.filter(x=>x.cmd==='go'&&x.url.endsWith('/episode/44')).length===1")
  click('#db');click('#read');report(2,db+'episode/44',cast,True)
  assert run("record.roles.length===2&&record.roles[0].actor==='Актёр 1'")
  click('#add');assert run("tasks.filter(x=>x.cmd==='bounds').at(-1).tab===0")
  click('#dismiss');assert run("tasks.filter(x=>x.cmd==='bounds').at(-1).tab===2")
  print('site search, episode extraction, stale results, cache, carry, merge, modal OK')
  click('#source');xml='<anime id="12345"><characters><character id="203"><name>Сэм</name><episodes>1-2</episodes></character><character id="204"><name>Друг</name><episodes>S1,10</episodes></character></characters></anime>'
  page.set_input_files('#castFile',{'name':'sample.xml','mimeType':'text/xml','buffer':xml.encode()});wait(120)
  assert run('record.roles.length===3&&record.roles[2].id===203')
  click('#source');page.set_input_files('#castFile',{'name':'sample.html','mimeType':'text/html','buffer':b'<a href="/character/405">XYZ</a>'});wait(150)
  assert run('record.roles.length===4&&record.roles[3].id===405')
  click('#local')
  if SAMPLES:
   page.set_input_files('#videoFile',str(SAMPLES/'clip.webm'));wait(220);page.set_input_files('#subsFile',str(SAMPLES/'test.srt'));wait(170)
   assert run("document.querySelector('video').readyState>=2&&document.querySelector('video').textTracks[0].cues.length===1")
   fill('#offset','1.2');page.press('#offset','Tab')
   assert run("document.querySelector('video').textTracks[0].cues[0].startTime===1.2")
  assert run("""parseSubs('Dialogue: 0,0:00:01.00,0:00:03.00,Default,Лис,0,0,0,,Привет').names[0]==='Лис'""")
  run("""async () => {
    await loadFiles([new File([], 'clip.mp4')]);
    let release;
    const slow = loadFiles([{name:'old.srt',arrayBuffer:()=>new Promise(r=>release=r)}]);
    const data = '00:01 --> 00:02\\nHi';
    await loadFiles([new File([data],'new.srt')]);
    release(new TextEncoder().encode(data).buffer);
    await slow;
  }""")
  assert run("local.subs.name==='new.srt'")
  print('HTML, XML, subtitles OK')
  click('#library');click('#own');fill('#newName','Свой тайтл');click('#create')
  assert run("project.show.title==='Свой тайтл'")
  assert run("!local && !document.querySelector('#player video')")
  click('#settings');fill('#team','Студия');click('#assigned');click('#savePrefs')
  run("localStorage.legacy=JSON.stringify({projects:[{uid:'legacy1',show:{title:'Старый каст'},last:1,episodes:{1:{roles:[{name:'Перс',actor:'Актёр'}]}}}]})")
  page.reload();wait(190);click('#settings');click('#importOld')
  assert run("state.only&&state.team==='Студия'&&state.projects.filter(p=>p.fromV1==='legacy1').length===1")
  click('#dismiss');click('#settings');click('#importOld')
  assert run("state.projects.filter(p=>p.fromV1==='legacy1').length===1")
  if SAMPLES:
   click('#dismiss')
   size=page.evaluate('xml=>{stopDB();project.show.aid=18886;project.pool=[];project.map={};const perEpisode=xmlData(xml);return [project.pool.length, Object.keys(project.map).length,perEpisode.length]}',(SAMPLES/'anix').read_text())
   assert size[0]>=6 and size[1]==10 and size[2]==0,size
   print('real AniDB XML season (pool, episodes, auto)',size)
  print('library, settings, migration OK')
  assert not errors,errors
 except Exception:
  print('state',run("({toast:document.getElementById('toast').textContent,task:tasks.at(-1)?.cmd,text:document.body.innerText.slice(0,510)})"))
  shot('error');raise
 finally:browser.close()
if __name__=='__main__':
 with sync_playwright() as pw, tempfile.TemporaryDirectory() as work:exercise(pw,work)
