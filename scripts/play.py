"""Plays the real game in a real page through keyboard and view only, taking shots on the way.
usage: python scripts/play.py URL robbers|cops OUT_PREFIX [seconds]"""
import sys, time, json, functools
print = functools.partial(print, flush=True)
from playwright.sync_api import sync_playwright
url, team, out = sys.argv[1:4]; limit = float(sys.argv[4]) if len(sys.argv) > 4 else 55
PILOT = r"""
window.__pilot = (tx,tz,o={}) => { const g=__game, me=()=>g.bodies.get(g.net.myId).drawn; const K=(c,d)=>dispatchEvent(new KeyboardEvent(d?'keydown':'keyup',{code:c}));
  clearInterval(window.__pi); let best=1e9, since=performance.now(); window.__there=false;
  window.__pi=setInterval(()=>{ const m=me(), dx=tx-m.x, dz=tz-m.z, d=Math.hypot(dx,dz); const car=m.veh&&m.seat===0; const c=car?g.cars.get(m.veh).drawn:null;
    if(d<(o.r||1.2)){ K('KeyW',0);K('KeyA',0);K('KeyD',0);K('ShiftLeft',0); if(car){K('Space',1);setTimeout(()=>K('Space',0),700)} window.__there=true; clearInterval(window.__pi); return }
    const want=Math.atan2(-dx,-dz);
    if(car){ const e=Math.atan2(Math.sin(want-c.yaw),Math.cos(want-c.yaw)), v=Math.hypot(c.vx,c.vz); K('KeyA',e>0.06);K('KeyD',e<-0.06); K('KeyW',v<(Math.abs(e)>0.4?6:(o.v||15))); }
    else { const e=Math.atan2(Math.sin(want-g.input.yaw),Math.cos(want-g.input.yaw)); g.input.yaw+=e*0.35; K('KeyW',1);K('ShiftLeft',1); }
  },16)};0"""
with sync_playwright() as p:
    b = p.chromium.launch(headless=True, channel='chromium', args=['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'])
    pg = b.new_page(viewport={'width': 1600, 'height': 900}); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: m.type == 'error' and errs.append(m.text[:300]))
    pg.on('websocket', lambda w: w.on('close', lambda *_: print('WS CLOSED')))
    pg.goto(f'{url}/?auto=Guest&team={team}'); t = time.time()
    pg.wait_for_function('window.__ready===true && window.__game && __game.bodies.get(__game.net.myId)', timeout=40000); print('ready', round(time.time() - t, 1))
    pg.evaluate(PILOT); n = 0; t0 = time.time()
    def st(): return pg.evaluate("(()=>{const g=__game,m=g.bodies.get(g.net.myId).drawn,r=g.net.round,c=m.veh?g.cars.get(m.veh).drawn:null;return {x:+m.x.toFixed(1),z:+m.z.toFixed(1),y:+m.y.toFixed(2),life:m.life,hp:m.hp,bag:m.bag,veh:m.veh,seat:m.seat,ph:r.phase,t:Math.round(r.time),drill:+r.drill.progress.toFixed(2),open:r.vaultOpen,del:r.delivered,prompt:g.net.you.prompt&&g.net.you.prompt.id,corr:g.predictor.corrections,fps:Math.round(g.fps),calls:g.renderer.info.render.calls}})()")
    def shot(tag):
        global n; n += 1; pg.screenshot(path=f'{out}-{n:02d}-{tag}.png'); print(f'{time.time()-t0:5.1f} {tag}', json.dumps(st()))
    def go(x, z, wait=20, **o):
        pg.evaluate(f'__pilot({x},{z},{json.dumps(o)})')
        try: pg.wait_for_function('window.__there', timeout=wait * 1000)
        except Exception: print('  not there', x, z, st())
    def tap(k): pg.keyboard.down(k); time.sleep(.08); pg.keyboard.up(k)
    def look(yaw, pitch=-0.05): pg.evaluate(f'(__game.input.yaw={yaw},__game.input.pitch={pitch},__game.input.idleLook=0)')
    steps = globals()['robbers' if team == 'robbers' else 'cops'] if False else None
    if team == 'robbers':
        shot("spawn"); go(82, 96, 5); go(70.8, 97.5, r=1.6); shot('atcar'); tap('KeyF'); time.sleep(.4); shot('incar')
        go(69, 78, 8, r=6); shot('drive'); go(66, 72, 6, r=6, v=8); go(30, 71, 10, r=6, v=20); shot('drive2'); go(24, 60, 8, r=6, v=8); go(24, 30, 8, r=6, v=14); go(12, 22, 8, r=4, v=8); time.sleep(.9)
        tap('KeyF'); time.sleep(.5); shot('exit'); go(0, 14); shot('door'); go(0, 5); shot('hall'); go(0, -3); pg.keyboard.down('KeyE'); time.sleep(1.2); shot('drilling'); time.sleep(1.4); pg.keyboard.up('KeyE'); look(3.14); time.sleep(.3); shot('guard')
        while time.time() - t0 < limit and not st()['open']: time.sleep(1)
        shot('vault'); go(-1.8, -8.6, 6); look(0, -.5); pg.keyboard.down('KeyE'); time.sleep(1.9); shot('grab'); pg.keyboard.up('KeyE')
    else:
        shot('spawn'); look(3.14 + .5); pg.mouse.move(800, 450); pg.mouse.down(button='right'); time.sleep(.5); shot('aim'); tap('Digit2'); time.sleep(.5); pg.mouse.down(); time.sleep(.22); shot('fire'); pg.mouse.up(); pg.mouse.up(button='right')
        go(-93, -90.4, 6, r=1.4); tap('KeyF'); time.sleep(.4); shot('incar'); go(-90, -72, 8, r=6, v=8); tap('KeyH'); go(-60, -71, 8, r=7, v=18); go(-26, -71, 8, r=7, v=22); shot('drive'); go(-23, -50, 8, r=6, v=9); go(-23, 14, 10, r=7, v=20); shot('bankside'); go(-8, 23, 8, r=5, v=8); tap('KeyF'); time.sleep(.5); go(0, 15); shot('door'); go(0, 5); shot('hall')
        while time.time() - t0 < limit: time.sleep(4); shot('watch')
    print('errors', errs[:8]); b.close()
