#!/usr/bin/env bash
# Bitta edge funksiyaning runtime'ini yig'ish:
#   supabase/functions/<slug>/main.ts (+ shu papkadagi *.ts yordamchi modullar) → runtime.js
# Ishlatish: ./scripts/build-fn.sh tg-ai   (yoki bir nechta: ./scripts/build-fn.sh tg-ai tg-study)
# index.ts — loader (o'zgartirilmaydi); main.ts o'zgarsa shu skriptni ishlatib,
# main.ts va runtime.js ni commit qiling.
set -euo pipefail
cd "$(dirname "$0")/.."
for slug in "$@"; do
  d="supabase/functions/$slug"
  [ -f "$d/main.ts" ] || { echo "yo'q: $d/main.ts"; exit 1; }
  lib="frontend/tmp-$slug-lib"
  rm -rf "$lib"
  mkdir -p "$lib"
  for f in "$d"/*.ts; do
    [ "$(basename "$f")" = "main.ts" ] && continue
    cp "$f" "$lib/$(basename "$f")"
  done
  cp "$d/main.ts" "frontend/tmp-$slug.build.ts"
  python3 - "$slug" <<'PY'
import glob, sys, os
slug = sys.argv[1]
lib = f'tmp-{slug}-lib'
files = [f'frontend/tmp-{slug}.build.ts'] + glob.glob(f'frontend/{lib}/*.ts')
for p in files:
    s = open(p).read().replace("from 'npm:@supabase/supabase-js@2'", "from '@supabase/supabase-js'", 1)
    for aux in glob.glob(f'frontend/{lib}/*.ts'):
        base = os.path.basename(aux)
        s = s.replace(f"from './{base}'", f"from './{lib}/{base}'")
    open(p, 'w').write(s)
PY
  (cd frontend && ./node_modules/.bin/esbuild "./tmp-$slug.build.ts" --bundle --format=esm \
    --platform=browser --target=es2020 --minify --outfile="../$d/runtime.js")
  rm -rf "frontend/tmp-$slug.build.ts" "$lib"
  E=$(./frontend/node_modules/.bin/esbuild "$d/main.ts" --format=esm --loader:.ts=ts --log-level=error > /dev/null && echo ok)
  echo "$slug runtime.js: $(du -h $d/runtime.js | cut -f1) · sintaksis: $E"
done
