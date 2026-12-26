"""Playback sharing is opt-in. Simulate the native status messages without a call."""
import os
from ui import WEB, URL, bridge, sync_playwright

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM'))
    page = browser.new_page(viewport={'width': 540, 'height': 445})
    page.set_default_timeout(5000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.route('**/*', lambda r: r.fulfill(path=WEB/r.request.url.split('/',3)[-1]) if
               r.request.url.startswith(URL.rsplit('/',1)[0]+'/') else r.abort())
    page.add_init_script("window.samples={};window.framesToReport=0;" + bridge
        .replace("data={state:", "data={shareAudio:localStorage.mode==='1',shareAudioRequested:localStorage.mode==='1',state:")
        .replace("if(v.cmd==='lookup')", """
        if(v.cmd==='checkAudio')data=window.framesToReport;
        if(v.cmd==='shareAudio'){
            data=!window.fail;
            if(data)localStorage.mode=v.enabled?'1':'0';
        }
        if(v.cmd==='lookup')"""))
    run = page.evaluate
    def state():
        return page.get_attribute('#shareAudioStatus','data-state')
    def check(value, text):
        run("v=>window.framesToReport=v",value)
        page.click("#checkAudio")
        assert text in page.inner_text("#audioResult")
    page.goto(URL)
    page.click('#settings')
    assert state()=='off' and not run("tasks.some(v=>v.cmd==='checkAudio'||v.cmd==='shareAudio')")
    check(0,"не слышит")
    check(None,"недоступна")
    run('window.fail=true')
    page.click('#shareAudio')
    assert state()=='off' and 'Не удалось сохранить' in page.inner_text('#audioResult')
    run('window.fail=false')
    page.check('#shareAudio')
    assert state()=='pending' and page.is_disabled('#checkAudio')
    assert 'закрой AniCue' in page.inner_text('#shareAudioStatus')
    page.reload()
    page.click('#settings')
    assert state()=='on' and page.is_checked('#shareAudio')
    check(96000,"Windows слышит")
    assert run("el('contents').scrollWidth<=el('contents').clientWidth+1")
    page.uncheck('#shareAudio')
    assert state()=='pending'
    page.reload()
    page.click('#settings')
    assert state()=='off' and not page.is_checked('#shareAudio')
    assert not errors, errors
    print('Share audio: default off, signal, silence, errors, persistence, narrow window OK')
    browser.close()
