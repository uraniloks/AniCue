"""Season matching, stale projects and player fallback. Pass a directory of saved pages optionally."""
import os
import sys
from pathlib import Path
from ui import WEB, URL, bridge, reader, sync_playwright

old_url = 'https://old.yummyani.me/catalog/item/memuary-vanitasa-2'
tv_url = 'https://yummyanime.tv/1212-memuary-vanitasa-2.html'
old = '''<h1 itemprop="name">Мемуары Ванитаса 2</h1>
<ul class="alt-names-list"><li>Memoir of Vanitas 2nd Season</li><li>The Case Study of Vanitas</li>
<li>Vanitas no Karte Part 2</li></ul>
<div class="content-ref-ids"><a href="//myanimelist.net/anime/49114"></a></div>
<div class="rating-info" data-id="5657"></div><a href="?from_year=2022">Зима 2022</a>
<div>Количество серий: 12</div><div id="video"></div>'''
tv = '''<h1 itemprop="name">Мемуары Ванитаса. Часть 2</h1>
<div itemprop="alternativeHeadline">Vanitas no Karte Part 2</div>
<div class="inner-page__list"><a href="/catalog/2022/">2022</a></div>
<div class="movie-item__label">12 серий</div><div data-player-anime-id="1212"></div>'''
results = '''<div class="movie-item__inner"><a class="movie-item__link" href="/1212-memuary-vanitasa-2.html">
<div class="movie-item__title">Мемуары Ванитаса. Часть 2</div></a><div class="movie-item__meta">(2022)</div></div>'''
if len(sys.argv) > 1:
    directory = Path(sys.argv[1])
    old, tv, results = [(directory / name).read_text(encoding="utf-8") for name in
        ['old.yummyani.mememuary-vanitasa-2.html', 'tv.html', 'yummyanime.tvindex.php.html']]

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM'))
    ctx = browser.new_context(viewport={'width': 840, 'height': 605})
    strip = '<div class="Yqy0"><div class="Y56k oVgn">1</div><div class="Y56k pQCG">3</div></div>'
    start = old.index('>', old.index('id="video"')) + 1
    a = reader(ctx, old_url, old[:start] + strip + old[start:])
    b = reader(ctx, tv_url, tv)
    assert (a['id'], a['year'], a['mal'], a['count'], a['ep']) == (5657, 2022, 49114, 12, 3), a
    assert (b['id'], b['year'], b['count']) == (1212, 2022, 12), b
    page = ctx.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.route('**/*', lambda r: r.fulfill(path=WEB/r.request.url.split('/',3)[-1]) if
               r.request.url.startswith(URL.rsplit('/',1)[0]+'/') else r.abort())
    page.add_init_script(bridge.replace("if(v.cmd==='lookup')data=12345;",
        """if(v.cmd==='lookup')data=v.mal===49114||v.names.includes('Vanitas no Karte Part 2')?16367:null;
        if(v.cmd==='alternative')data=window.html;"""))
    page.goto(URL)
    run = page.evaluate
    def wait(expr,timeout=4500):
        for _ in range(timeout//50):
            if run(expr): return
            page.wait_for_timeout(50)
        raise AssertionError((expr,errors,run("({tab,busy,hint,ep,show:project.show})")))
    wait('!!state')
    run('html => window.html=html', results)
    for sh in (a, b):
        names = run('s=>lookupArgs(s).names', sh)
        assert 'The Case Study of Vanitas' not in names and 'Vanitas no Karte 2' in names
        assert 'Мемуары Ванитаса (2022)' in names, names
    assert run("seasonTitle('Тест (2 сезон)').key===seasonTitle('Тест. Часть 2').key")
    assert run("!related({show:{title:'Тест'}},{title:'Тест 2'})")
    assert run("matchingAlternative(html,'Мемуары Ванитаса 2',2022)") == tv_url
    assert not run("matchingAlternative(html,'Мемуары Ванитаса 2',2021)")
    run("search('Мемуары Ванитаса 2','aj')")
    wait('!!pages[1].alternative.link')
    assert run("tab==='aj' && !el('alternate').hidden && document.body.scrollWidth <= innerWidth")
    run("""() => {let url=pages[1].url;
        deliver({event:'loading',url,tab:1,nav:2});
        deliver({event:'loaded',url,tab:1,nav:1,ok:false})}""")
    assert run("tab==='aj'")
    run("deliver({event:'loaded',url:pages[1].url,tab:1,nav:2,ok:false})")
    assert run("tab==='y' && pages[1].url") == tv_url
    run("s=>deliver({event:'page',tab:1,url:pages[1].url,page:s})", b)
    wait('project.show.aid===16367')
    assert run("pages[2].url.endsWith('/anime/16367')")
    run("""() => {
        stopDB(); project.show.aid=16174; delete project.show.checkedAid;
        project.map[3]=11; project.episodes[3]={cached:true,roles:[{id:7,name:'Роль',actor:'Ник'}]};
        videoProject=''; }""")
    run("([s,url])=>deliver({event:'page',tab:1,url,page:s})", [a, old_url])
    page.wait_for_selector('#fixSeason')
    page.click('#fixSeason')
    wait("pending?.aid===16367")
    assert run("""ep===3 && !project.map[3] && !record.roles.length &&
        state.projects.find(p=>p.archivedSeason).episodes[3].roles[0].actor==='Ник'""")
    run("deliver({event:'page',tab:2,url:pages[2].url,page:{kind:'db',eps:{3:555}}})")
    wait('pending?.eid===555')
    run("deliver({event:'page',tab:2,url:pages[2].url,page:{kind:'db',roles:[{id:25,name:'Новая роль'}]}})")
    assert run("record.roles.length===1 && record.roles[0].id===25")
    run("search('Другой тайтл 2','aj')")
    wait("tab==='y'",timeout=12500)
    assert run("new URL(pages[1].url).searchParams.get('word')") == 'Другой тайтл 2'
    assert not errors, errors
    print('YummyAnime seasons, project backup, episode cast, failed navigation and timeout OK')
    browser.close()
