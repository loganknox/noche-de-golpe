"""Startup profile: long tasks, socket opens and the hottest functions. usage: python scripts/load.py URL [seconds]"""
import sys, time, collections
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b = p.chromium.launch(headless=True, channel='chromium', args=['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'])
    pg = b.new_page(viewport={'width': 1600, 'height': 900})
    t0 = time.time(); pg.on('websocket', lambda w: (print('ws open', round(time.time()-t0, 2)), w.on('close', lambda *_: print('ws close', round(time.time()-t0, 2)))))
    pg.add_init_script("window.__lt=[];new PerformanceObserver(l=>l.getEntries().forEach(e=>__lt.push([Math.round(e.startTime),Math.round(e.duration)]))).observe({entryTypes:['longtask']})")
    c = pg.context.new_cdp_session(pg); c.send('Profiler.enable'); c.send('Profiler.start')
    pg.goto(sys.argv[1]); time.sleep(float(sys.argv[2]) if len(sys.argv) > 2 else 14)
    print('long tasks [start,ms]', [x for x in pg.evaluate('__lt') if x[1] > 80])
    pr = c.send('Profiler.stop')['profile']; dt = dict(zip(range(len(pr['samples'])), pr['timeDeltas'])); own = collections.Counter()
    nodes = {n['id']: n for n in pr['nodes']}; parent = {ch: n['id'] for n in pr['nodes'] for ch in n.get('children', [])}; tot = collections.Counter()
    for i, s in enumerate(pr['samples']):
        own[nodes[s]['callFrame']['functionName']] += dt[i]; seen = set(); q = s
        while q:
            f = nodes[q]['callFrame']; k = f['functionName'] + ':' + f['url'].split('/')[-1][:22] + ':' + str(f['lineNumber'])
            if k not in seen: seen.add(k); tot[k] += dt[i]
            q = parent.get(q)
    print('own ms', [(k, v // 1000) for k, v in own.most_common(14)]); print('total ms'); [print('  ', v // 1000, k) for k, v in tot.most_common(45)]
    b.close()
