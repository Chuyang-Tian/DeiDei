#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
game=$(cd "${GAME:-..}" && pwd)
ui="$game/desktop"
test -f "$ui/build/ui/style.css" || { echo "Run the desktop build first." >&2; exit 1; }
stage=$(mktemp -d ./stage.XXXXXXXX)
trap 'rm -rf -- "$stage"' EXIT
src="$stage/game/desktop"
assets="$stage/web"
mkdir -p "$src" "$assets"
cp "$ui"/*.{ts,tsx} "$ui"/{graphics.cjs,graphics.d.cts,tsconfig.json,catalog.json,fixture-availability.json} "$src/"
cp -R "$ui/online" "$src/"
ln -s "$ui/node_modules" "$src/node_modules"
ln -s "$game/../docs" "$stage/docs"
cp TouchDeck.tsx music.ts bridge.js "$src/"
(cd "$src" && patch -s -f -p1 < ../../../mobile.patch && node_modules/.bin/tsc --noEmit)
cp -R "$ui/build/ui/assets" "$assets/"
cp "$ui/build/ui/"{style.css,welcome.css} "$assets/"
cp node_modules/pyodide/{pyodide.js,pyodide.asm.js,pyodide.asm.wasm,python_stdlib.zip,pyodide-lock.json} "$assets/"
cp hall.mp3 arena.mp3 engine.js mobile.css index.html "$assets/"
python3 - "$game" "$src" "$assets" <<'PY'
from pathlib import Path
import sys,zipfile
game,src,assets=map(Path,sys.argv[1:])
# Reuse the pure validators, without bundling Electron or any Node filesystem code.
profile=(game/'desktop/profile.cjs').read_text()
validation=profile[profile.index('const { graphicsForPreset'):profile.index('class ProfileStore')]
(src/'validation.cjs').write_text(validation+'module.exports = {validateInput,validateStored,validateSettings};\n')
with zipfile.ZipFile(assets/'game.zip','w') as z:
 for d in ['core/deidei_core','runtime/deidei_runtime']:
  for p in sorted((game/d).iterdir()):
   if p.suffix in ['.py','.json']: z.write(p,p.relative_to(game).as_posix())
 z.write(game/'desktop/catalog.json','desktop/catalog.json')
 z.write("strategy.py")
 z.write("standard.py")
PY
"$ui/node_modules/.bin/esbuild" "$src/renderer.tsx" "$src/bridge.js" --bundle --minify --platform=browser --outdir="$assets"
rm -rf -- web
mv "$assets" web
