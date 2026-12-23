"""Exercise the actual settings screen and update IPC without installing anything."""
import os
from ui import WEB, URL, bridge, sync_playwright

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM'))
    page = browser.new_page(viewport={'width': 930, 'height': 605})
    page.set_default_timeout(4000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.route('**/*', lambda r: r.fulfill(path=WEB/r.request.url.split('/',3)[-1]) if
               r.request.url.startswith(URL.rsplit('/',1)[0]+'/') else r.abort())
    page.add_init_script(bridge.replace('data={state:', "data={version:'2.1.3',state:")
        .replace("if(v.cmd==='lookup')", "if(v.cmd==='save'&&window.failSave)data=false;if(v.cmd==='lookup')") +
        """window.samples={};const interval=window.setInterval;
        window.setInterval=(cb,ms,...a)=>{if(ms===21600000){window.tick=cb;return 0}
        return interval(cb,ms,...a)};""")
    page.goto(URL)
    run, click = page.evaluate, page.click
    def update(status):
        run("status=>deliver({event:'update',status,version:'2.1.4'})",status)
    def count(cmd):
        return run("cmd=>tasks.filter(t=>t.cmd===cmd).length",cmd)
    click('#settings')
    assert count('checkUpdate') == 1
    assert page.is_checked('#checkUpdates') and not page.is_checked('#prefetchUpdates')
    update('current')
    run('tick()')
    assert count('checkUpdate') == 2
    update('available')
    assert count('downloadUpdate') == 0 and run("el('settings').classList.contains('hasUpdate')")
    click('#prefetchUpdates')
    assert count('downloadUpdate') == 1
    run("deliver({event:'updateProgress',percent:72})")
    assert '72%' in page.inner_text('#updateStatus')
    update('ready')
    assert count('installUpdate') == 0
    assert run("modal.scrollWidth===modal.clientWidth")
    if os.getenv('SHOTS'):
        page.locator('#updates').screenshot(path=os.path.join(os.environ['SHOTS'],'update.png'))
    run('window.failSave=true')
    click('#updateAction')
    assert count('installUpdate') == 0 and 'сохранить' in page.inner_text('#modalError')
    run('window.failSave=false')
    click('#checkUpdates')
    click('#savePrefs')
    page.reload()
    click('#settings')
    run('tick()')
    assert count('checkUpdate') == 0 and page.is_disabled('#prefetchUpdates')
    click('#updateAction')
    assert count('checkUpdate') == 1
    update('available')
    click('#updateAction')
    assert count('downloadUpdate') == 1
    click('#dismiss')
    update('ready')
    assert count('installUpdate') == 0
    click('#settings')
    page.fill('#team','команда')
    click('#updateAction')
    assert count('installUpdate') == 1
    assert run("""() => {
      const last=tasks.filter(t=>t.cmd==='installUpdate'||t.cmd==='save').slice(-2);
      return last[0].cmd==='save' && last[0].data.team==='команда' &&
        last[1].cmd==='installUpdate' && last[1].version==='2.1.4';
    }""")
    assert not errors, errors
    print('Startup, 6h, prefetch, disable, manual, save failure, cancel and install OK')
    browser.close()
