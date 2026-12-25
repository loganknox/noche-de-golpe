"""Films trailer shots from the real game, picture by picture. usage: python scripts/film.py OUT_DIR SHOT[,SHOT] [--test]
--test: three stills per shot instead of the full clip. Needs `npm run build` and the server on 8855."""
import sys, os, json, base64, subprocess, time
from playwright.sync_api import sync_playwright
out, names = sys.argv[1], sys.argv[2].split(','); test = '--test' in sys.argv; url = os.environ.get('URL', 'http://127.0.0.1:8855')
here = os.path.dirname(os.path.abspath(__file__)); os.makedirs(out, exist_ok=True); bundle = os.path.join(out, f'sim-{os.getpid()}.js')
subprocess.run(['node', os.path.join(here, '../node_modules/esbuild/bin/esbuild'), os.path.join(here, 'film/sim.ts'), '--bundle', '--format=iife', f'--outfile={bundle}', '--log-level=warning'], check=True)
code = open(bundle, encoding='utf8').read(); os.remove(bundle)
with sync_playwright() as p:
    b = p.chromium.launch(headless=True, channel='chromium', args=['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'])
    for name in names:
        t0 = time.time(); cx = b.new_context(viewport={'width': 1920, 'height': 1080}); pg = cx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)[:300])); pg.on('console', lambda m: m.type == 'error' and errs.append(m.text[:300]))
        pg.add_init_script(f'window.__shot={json.dumps(name)};' + code)
        team = 'cops' if "team: 'cops'" in next(l for l in open(os.path.join(here, 'film/shots.ts'), encoding='utf8') if l.startswith(f'  {name}: ')) else 'robbers'
        pg.goto(f'{url}/?auto=Guest&q=high&team={team}'); pg.wait_for_function('window.__ready===true && window.__game && __game.bodies.get(__game.net.myId)', timeout=40000)
        info = pg.evaluate('window.__shotInfo'); pg.evaluate('window.__begin()'); slow = info['slow']; n = int(info['len'] / 1 * 60)
        def grab(blur=1):
            if info['hud']: pg.evaluate(f'window.__next({slow})'); return pg.screenshot(type='jpeg', quality=95)
            return base64.b64decode(pg.evaluate(f'window.__frame({slow},{blur})'))
        if test:
            for i in range(n):
                if i in (int(n * .2), int(n * .45), int(n * .7)): open(f'{out}/{name}-{i:03d}.jpg', 'wb').write(grab())
                else: pg.evaluate(f'window.__next({slow})')
        else:
            ff = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-r', '60', '-i', '-', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '12', '-pix_fmt', 'yuv420p', f'{out}/{name}.mp4'], stdin=subprocess.PIPE)
            for i in range(n): ff.stdin.write(grab())
            ff.stdin.close(); ff.wait(); json.dump({'slow': slow, 'log': pg.evaluate('window.__sfx()')}, open(f'{out}/{name}.json', 'w'))
        print(name, n, 'frames', round(time.time() - t0, 1), 's', errs[:4], flush=True); cx.close()
    b.close()
