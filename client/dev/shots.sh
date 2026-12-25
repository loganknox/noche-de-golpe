#!/bin/bash
# usage: shots.sh "extra params" cam1 cam2 ...  -> shots/world-<cam>.png with stats
x="$1"; tag="$2"; shift 2
for c in "$@"; do ( o=$(python scripts/shot.py "http://127.0.0.1:5191/dev/world.html?cam=$c&hud=0$x" "shots/world-$c$tag.png" --wait 2 --js "JSON.stringify([window.__stats, window.__bench && window.__bench(40)])" 2>&1 | cut -c1-1500); echo "$c$tag: $o" ) & done; wait
