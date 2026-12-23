"""Load the unmodified Edge extension in full Chromium, with DNS disabled."""
from pathlib import Path
import tempfile, os, shutil
from playwright.sync_api import sync_playwright
ROOT = Path(__file__).resolve().parents[1]
urls = [
    'https://googleads.g.doubleclick.net/pagead/ads',
    'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js',
    'https://cdn.adfinity.pro/code/1617/adfinity.js?5',
    'https://yandex.ru/ads/system/context.js',
    'https://animejoy.ru/js/player.js',
]
with tempfile.TemporaryDirectory() as d, sync_playwright() as pw:
    path = Path(d)/'extension'
    shutil.copytree(ROOT/'vendor/uBOLite', path)
    for active in (False, True):
        switches=['--no-sandbox','--disable-dev-shm-usage','--no-proxy-server',
                  '--host-resolver-rules=MAP * ~NOTFOUND']
        if active:
            switches += [f'--disable-extensions-except={path}',f'--load-extension={path}']
        ctx = pw.chromium.launch_persistent_context(
            Path(d)/str(active), executable_path=os.environ.get('CHROMIUM_FULL'),
            headless=True, channel='chromium', locale='ru-RU', args=switches,
            ignore_default_args=['--disable-extensions'])
        page = ctx.pages[0]
        if active:
            worker = (ctx.service_workers or [None])[0] or ctx.wait_for_event('serviceworker',timeout=8000)
            print(worker.url,worker.evaluate('chrome.runtime.getManifest().version'))
            page.wait_for_timeout(1200)
            enabled=worker.evaluate('async()=>chrome.declarativeNetRequest.getEnabledRulesets()')
            print('active lists',enabled)
            assert 'easylist' in enabled and 'ublock-filters' in enabled
        failed={}
        responses=set()
        page.on('response', lambda r: responses.add(r.url) if r.status == 200 else None)
        page.on('requestfailed',lambda r:failed.update({r.url:r.failure}))
        page.route('https://animejoy.ru/demo',lambda r:r.fulfill(content_type='text/html',body='<html><body></body></html>'))
        page.goto('https://animejoy.ru/demo')
        page.evaluate("""urls=>Promise.all(urls.map(url=>new Promise(resolve=>{
            const s=document.createElement('script');s.onload=s.onerror=()=>resolve();
            s.src=url;document.body.append(s);
        })))""",urls)
        print(active,failed)
        blocked={u for u in urls if 'BLOCKED_BY_CLIENT' in str(failed.get(u))}
        assert urls[-1] not in blocked
        assert urls[1] not in responses
        if active:
            stub = worker.url.split('/js/')[0] + '/web_accessible_resources/googlesyndication_adsbygoogle.js'
            assert urls[0] in blocked
            assert urls[1] in blocked or stub in responses
        else:
            assert not blocked
        ctx.close()
