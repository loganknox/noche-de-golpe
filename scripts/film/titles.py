"""Draws the lettering as transparent pictures for part of the beats. usage: python titles.py OUT_DIR PART PARTS"""
import sys, os, json, subprocess; from playwright.sync_api import sync_playwright
here = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, here); from edl import TITLES, BEAT
out, part, parts = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]); os.makedirs(out, exist_ok=True)
js = subprocess.run(['node', os.path.join(here, '../../node_modules/esbuild/bin/esbuild'), os.path.join(here, 'titles.ts'), '--bundle', '--format=iife'], check=True, capture_output=True, text=True, encoding='utf8').stdout
fr = sorted({f for a, n, *_ in TITLES for f in range(int(a * BEAT * 60), int((a + n) * BEAT * 60) + 1)}); fr = fr[len(fr) * part // parts:len(fr) * (part + 1) // parts]
with sync_playwright() as p:
    b = p.chromium.launch(channel='chromium', headless=True); pg = b.new_page(viewport={'width': 1920, 'height': 1080}); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.set_content('<!doctype html><html><head></head><body></body></html>'); pg.evaluate(f'window.TITLES={json.dumps(TITLES)}'); pg.add_script_tag(content=js); pg.evaluate('document.fonts.ready.then(()=>0)')
    for f in fr: pg.evaluate(f'window.at({f}/60)'); pg.screenshot(path=f'{out}/{f:05d}.png', omit_background=True)
    print(part, len(fr), pg.evaluate('window.family'), errs); b.close()
