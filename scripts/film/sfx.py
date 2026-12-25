"""usage: python sfx.py CLIPS_DIR NAME[,NAME]  (reads NAME.json, writes NAME.wav)"""
import sys, os, json, base64, subprocess, wave; from playwright.sync_api import sync_playwright
here = os.path.dirname(os.path.abspath(__file__)); d, names = sys.argv[1], sys.argv[2].split(',')
js = subprocess.run(['node', os.path.join(here, '../../node_modules/esbuild/bin/esbuild'), os.path.join(here, 'sfx.ts'), '--bundle', '--format=iife', '--define:import.meta.url="http://x/"'], check=True, capture_output=True, text=True, encoding='utf8').stdout
with sync_playwright() as p:
    b = p.chromium.launch(channel='chromium', headless=True); pg = b.new_page(); pg.on('pageerror', lambda e: print('ERR', e)); pg.add_script_tag(content=js)
    for n in names:
        j = json.load(open(f'{d}/{n}.json')); ln = max(e[0] for e in j['log'])
        raw = base64.b64decode(pg.evaluate('([l,n,s])=>window.render(l,n,s)', [j['log'], ln, j['slow']]))
        with wave.open(f'{d}/{n}.wav', 'wb') as w: w.setnchannels(2); w.setsampwidth(2); w.setframerate(48000); w.writeframes(raw)
        print(n, round(ln, 2), sorted({e[1] + (':' + str(e[2][0]) if e[1] in ('play', 'shot') else '') for e in j['log']})[:14])
    b.close()
