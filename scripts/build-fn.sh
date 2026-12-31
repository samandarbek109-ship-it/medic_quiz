#!/usr/bin/env bash
# Bitta edge funksiyaning runtime'ini yig'ish:
#   supabase/functions/<slug>/main.ts → runtime.js
# Ishlatish: ./scripts/build-fn.sh tg-api   (yoki bir nechta: ./scripts/build-fn.sh tg-api tg-study)
# index.ts — loader (o'zgartirilmaydi); main.ts o'zgarsa shu skriptni ishlatib,
# main.ts va runtime.js ni commit qiling.
set -euo pipefail
cd "$(dirname "$0")/.."
for slug in "$@"; do
  d="supabase/functions/$slug"
  [ -f "$d/main.ts" ] || { echo "yo'q: $d/main.ts"; exit 1; }
  cp "$d/main.ts" "frontend/tmp-$slug.build.ts"
  python3 - "$slug" <<'PY'
import sys
slug = sys.argv[1]
p = f'frontend/tmp-{slug}.build.ts'
s = open(p).read().replace("from 'npm:@supabase/supabase-js@2'", "from '@supabase/supabase-js'", 1)
open(p, 'w').write(s)
PY
  (cd frontend && ./node_modules/.bin/esbuild "./tmp-$slug.build.ts" --bundle --format=esm \
    --platform=browser --target=es2020 --minify --outfile="../$d/runtime.js")
  rm -f "frontend/tmp-$slug.build.ts"
  E=$(./frontend/node_modules/.bin/esbuild "$d/main.ts" --format=esm --loader:.ts=ts --log-level=error > /dev/null && echo ok)
  echo "$slug runtime.js: $(du -h $d/runtime.js | cut -f1) · sintaksis: $E"
done
