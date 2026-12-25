"""GPU screenshots of a page. usage: python scripts/shot.py URL OUT.png [--wait 3] [--size 1600x900] [--js "code run before the shot"] [--touch]
Prints console errors, the WebGL renderer and the frame rate. window.__ready (if the page sets it) is awaited."""
import argparse, time
from playwright.sync_api import sync_playwright
a = argparse.ArgumentParser(); a.add_argument('url'); a.add_argument('out'); a.add_argument('--wait', type=float, default=3)
a.add_argument('--size', default='1600x900'); a.add_argument('--js', default=''); a.add_argument('--touch', action='store_true'); a = a.parse_args()
w, h = map(int, a.size.split('x'))
with sync_playwright() as p:
    b = p.chromium.launch(headless=True, channel='chromium', args=['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'])
    pg = b.new_context(viewport={'width': w, 'height': h}, has_touch=a.touch, is_mobile=a.touch).new_page()
    pg.on('console', lambda m: m.type in ('error', 'warning') and print(m.type, m.text[:1500]))
    pg.on('pageerror', lambda e: print('PAGEERROR', e))
    pg.goto(a.url)
    try: pg.wait_for_function('window.__ready !== false', timeout=30000)
    except Exception as e: print('not ready', e)
    time.sleep(a.wait)
    if a.js: print('js:', pg.evaluate(a.js)); time.sleep(0.6)
    pg.screenshot(path=a.out)
    print(pg.evaluate("""async()=>{let n=0,t=performance.now();await new Promise(r=>{const f=()=>{n++;performance.now()-t<1500?requestAnimationFrame(f):r()};f()});
      const g=document.createElement('canvas').getContext('webgl2'),e=g&&g.getExtension('WEBGL_debug_renderer_info');return {fps:Math.round(n/1.5),gpu:e&&g.getParameter(e.UNMASKED_RENDERER_WEBGL)}}"""))
    b.close()
