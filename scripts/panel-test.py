"""Çevrimdışı kullanıcı akışı. npm run build:demo ardından python scripts/panel-test.py."""
import os
from pathlib import Path
from mimetypes import guess_type
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

ROOT = (Path(__file__).resolve().parents[1] / 'dist/demo').resolve()


def yerel(route):
    url = urlsplit(route.request.url)
    path = (ROOT / (url.path.strip('/') or 'index.html')).resolve()
    if url.hostname != 'nova.test' or not path.is_relative_to(ROOT) or not path.is_file():
        return route.abort()
    mime = 'application/javascript' if path.suffix == '.js' else guess_type(str(path))[0]
    route.fulfill(body=path.read_bytes(), content_type=mime or 'application/octet-stream')


def kontrol(p, w, h):
    a = p.new_page(viewport={'width': w, 'height': h}, has_touch=w < 500,
                   reduced_motion='reduce' if w == 320 else 'no-preference')
    a.set_default_timeout(6000)
    errors = []
    a.on('pageerror', lambda e: errors.append(str(e)))
    a.route('**/*', yerel)
    a.goto('https://nova.test/')
    a.wait_for_selector('#balonlar:not([hidden])')
    a.wait_for_timeout(950)

    if w == 1440:
        for durum in ['uyku','konusuyor']:
            a.evaluate('(d)=>window.__aliceDemoDurum(d)',durum)
            print(durum, a.evaluate("""async()=>{
              const t=[], bas=performance.now();
              let son=0;
              await new Promise(ok=>requestAnimationFrame(function kare(an){
                if(son) t.push(an-son);
                son=an;
                if(an-bas<2400) requestAnimationFrame(kare);else ok();
              }));
              t.sort((a,b)=>a-b);
              return {kare:t.length, medyanMs:+t[Math.floor(t.length*.5)].toFixed(2),
                p95Ms:+t[Math.floor(t.length*.95)].toFixed(2), uzunKare:t.filter(x=>x>50).length};
            }"""),flush=True)
        a.evaluate("window.__aliceDemoDurum('uyku')")

    def tasi(ad, dx, dy):
        hedef = a.locator('#'+ad)
        tut = hedef.locator('.yer-tut').first
        tut.scroll_into_view_if_needed()
        start = hedef.bounding_box()
        r = tut.bounding_box()
        x, y = r['x'] + r['width']/2, r['y'] + r['height']/2
        if w < 500:
            c = a.context.new_cdp_session(a)
            for tip, points in [('touchStart', [{'x':x,'y':y}]), ('touchMove',[{'x':x+dx,'y':y+dy}]), ('touchEnd',[])]:
                c.send('Input.dispatchTouchEvent', {'type':tip,'touchPoints':points})
            c.detach()
        else:
            a.mouse.move(x,y)
            a.mouse.down()
            a.mouse.move(x+dx,y+dy,steps=9)
            a.mouse.up()
        a.wait_for_timeout(100)
        end = hedef.bounding_box()
        print(w, ad, tuple(round(start[k]) for k in ['x','y']), tuple(round(end[k]) for k in ['x','y']),flush=True)
        assert abs(end['x']-start['x'])+abs(end['y']-start['y'])>4, ad
        assert end['x']>=-1 and end['y']>=-1 and end['x']+end['width']<=w+1 and end['y']+end['height']<=h+1, end
        return end

    def panel(ad):
        a.click('[data-pano="'+ad+'"]')
        a.wait_for_timeout(600)

    def kapat():
        a.keyboard.press('Escape')
        a.wait_for_timeout(325)

    a.fill('#komut-metin','Instagram son videoya minimum bütçeyle etkileşim reklamı çıkalım')
    a.click('#komut-gonder')
    a.locator('#meta-kontrol[open]').wait_for()
    assert 'Demo' in a.locator('#meta-durum').inner_text()
    a.wait_for_timeout(400)
    tasi('meta-kontrol',-45,55)
    kapat()
    if a.locator('#balon-liste').is_visible():
        a.click('#balonlar [aria-expanded]')
    tasi('balonlar',-88,110)
    pos = tasi('komut',0,-int(h*.52))
    a.click('#proje')
    a.wait_for_timeout(400)
    menu = a.locator('#proje-panel').bounding_box()
    assert menu and menu['y']>=-1 and menu['y']+menu['height']<=h+1, menu
    kapat()
    a.reload()
    a.wait_for_selector('#balonlar:not([hidden])')
    a.wait_for_timeout(1100)
    assert abs(a.locator('#komut').bounding_box()['y']-pos['y']) < 4
    panel('sol')
    tasi('sol',min(175,w//4),-45)
    kapat()
    panel('sag')
    tasi('sag',-120,-38)
    a.click('#merkez-ac')
    a.wait_for_timeout(520)
    tasi('merkez',-60,42)
    kapat()
    if a.locator('#sag').is_visible():
        kapat()
    panel('ayarlar')
    tasi('ayarlar',-80,-40)
    a.click('#deneme-ac')
    a.wait_for_timeout(460)
    tasi('deneme',-45,34)
    assert a.locator('#deneme-adimlar input').count()==12
    a.locator('#deneme-adimlar input').first.check()
    assert '1 / 12' in a.locator('#deneme-bilgi').inner_text()
    a.click('#deneme-kapat')
    a.click('#yer-sifirla')
    assert not a.locator('[data-yer-x]').count()
    kapat()
    a.click('#balonlar [aria-pressed]')
    assert a.locator('.balon-grafik div').count()==4
    a.locator('.balon-git',has_text='İsteği incele').first.click()
    a.locator('#onay-kartlari .onay-ver').wait_for()
    assert a.locator('#bekleyen-adet').text_content().strip()=='3'
    kapat()
    if not a.locator('#balon-liste').is_visible():
        a.click('#balonlar .balon-menu [aria-expanded]')
    a.locator('.balon-git',has_text='Yanıtla').first.click()
    a.locator('#sohbet').wait_for()
    assert not errors,errors
    print(w, 'OK',flush=True)
    a.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel=os.environ.get('NOVA_CHROME','chrome'))
        for width,height in [(1440,900),(390,844),(320,620)]:
            kontrol(browser,width,height)
        browser.close()
