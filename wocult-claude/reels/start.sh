#!/bin/bash
# bash start.sh <empty folder> : puts the fonts, logos and scripts in the folder and makes sure Chrome and ffmpeg are there
set -e
HERE=$(cd "$(dirname "$0")" && pwd); mkdir -p "$1"; cd "$1"
node --input-type=module -e "import * as a from '$HERE/../src/artAssets.js';import {writeFileSync as w} from 'fs';for(const [k,e] of [['serif','woff2'],['sans','woff2'],['sansBold','woff2'],['markLight','png'],['markDark','png'],['speck','png']])w(k+'.'+e,Buffer.from(a[k],'base64'))"
cp "$HERE"/film.mjs "$HERE"/mix.sh .
command -v ffmpeg >/dev/null || (apt-get update -qq && apt-get install -y -qq ffmpeg) || (sudo apt-get update -qq && sudo apt-get install -y -qq ffmpeg)
[ -d node_modules/playwright-core ] || npm i --silent --no-audit --no-fund playwright-core
command -v google-chrome >/dev/null || command -v chromium >/dev/null || ls ~/.cache/ms-playwright/chromium*/ >/dev/null 2>&1 || npx playwright-core install --with-deps chromium
python3 -c "import numpy" 2>/dev/null || pip install -q --break-system-packages numpy
echo "Ready in $(pwd)"
