"""Phone path without ?auto: taps Jugar, moves, looks and drives a little. usage: python scripts/phone.py URL OUT_PREFIX [WxH]"""
import sys, time
from playwright.sync_api import sync_playwright
url, out = sys.argv[1:3]; w, h = map(int, (sys.argv[3] if len(sys.argv) > 3 else '852x393').split('x'))
with sync_playwright() as p:
    b = p.chromium.launch(headless=True, channel='chromium', args=['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'])
    cx = b.new_context(viewport={'width': w, 'height': h}, has_touch=True, is_mobile=True, device_scale_factor=2); pg = cx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: m.type == 'error' and errs.append(m.text[:200]))
    pg.goto(url); pg.wait_for_selector('text=JUGAR', timeout=20000); pg.screenshot(path=f'{out}-menu.png'); t = time.time(); pg.tap('text=JUGAR'); time.sleep(.3); pg.screenshot(path=f'{out}-loading.png')
    pg.wait_for_function('window.__ready===true', timeout=60000); print('ready', round(time.time() - t, 1)); time.sleep(2.5); pg.screenshot(path=f'{out}-game.png')
    c = cx.new_cdp_session(pg); T = lambda k, pts: c.send('Input.dispatchTouchEvent', {'type': k, 'touchPoints': [{'x': x, 'y': y, 'id': i} for i, x, y in pts]})
    T('touchStart', [(0, w*.17, h*.7)]); T('touchMove', [(0, w*.17, h*.7-55)]); time.sleep(1.5); T('touchStart', [(0, w*.17, h*.7-55), (1, w*.55, h*.45)])
    for i in range(10): T('touchMove', [(0, w*.17, h*.7-55), (1, w*.55+i*6, h*.45)]); time.sleep(.03)
    pg.screenshot(path=f'{out}-move.png'); T('touchEnd', []); print('errors', errs, 'canvas', pg.evaluate("[document.querySelector('#view').width,document.querySelector('#view').height]")); b.close()
