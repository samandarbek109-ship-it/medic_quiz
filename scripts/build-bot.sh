#!/usr/bin/env bash
# tg-bot runtime'ini yig'ish: supabase/functions/tg-bot/main.ts → runtime.js
# Bot kodini o'zgartirgandan keyin SHU skriptni ishlating va ikkala faylni commit qiling.
# (index.ts — loader; u o'zgarmaydi.)
set -euo pipefail
cd "$(dirname "$0")/.."
cp supabase/functions/tg-bot/main.ts frontend/tmp-main.build.ts
cp supabase/functions/tg-bot/book.ts frontend/tmp-book.build.ts
cp supabase/functions/tg-bot/seed.ts frontend/tmp-seed.build.ts
cp supabase/functions/tg-bot/lessons.ts frontend/tmp-lessons.build.ts
cp supabase/functions/tg-bot/tgtext.ts frontend/tmp-tgtext.build.ts
cp supabase/functions/tg-bot/font.ts frontend/tmp-font.build.ts
cp supabase/functions/tg-bot/png.ts frontend/tmp-png.build.ts
cp supabase/functions/tg-bot/diagram.ts frontend/tmp-diagram.build.ts
python3 - <<'PY'
p = 'frontend/tmp-main.build.ts'
s = open(p).read().replace("from 'npm:@supabase/supabase-js@2'", "from '@supabase/supabase-js'", 1)
s = s.replace("from './book.ts'", "from './tmp-book.build.ts'")
s = s.replace("from './seed.ts'", "from './tmp-seed.build.ts'")
s = s.replace("from './lessons.ts'", "from './tmp-lessons.build.ts'")
s = s.replace("from './tgtext.ts'", "from './tmp-tgtext.build.ts'")
s = s.replace("from './diagram.ts'", "from './tmp-diagram.build.ts'")
for f, a, b in [
    ('frontend/tmp-png.build.ts', "from './font.ts'", "from './tmp-font.build.ts'"),
    ('frontend/tmp-diagram.build.ts', "from './png.ts'", "from './tmp-png.build.ts'"),
]:
    t = open(f).read().replace(a, b)
    open(f, 'w').write(t)
open(p, 'w').write(s)
PY
(cd frontend && ./node_modules/.bin/esbuild ./tmp-main.build.ts --bundle --format=esm \
  --platform=browser --target=es2020 --minify --outfile=../supabase/functions/tg-bot/runtime.js)
rm -f frontend/tmp-main.build.ts frontend/tmp-book.build.ts frontend/tmp-seed.build.ts frontend/tmp-tgtext.build.ts frontend/tmp-lessons.build.ts frontend/tmp-font.build.ts frontend/tmp-png.build.ts frontend/tmp-diagram.build.ts
E=$(./frontend/node_modules/.bin/esbuild supabase/functions/tg-bot/main.ts --format=esm --loader:.ts=ts --log-level=error > /dev/null && echo ok)
echo "runtime.js: $(du -h supabase/functions/tg-bot/runtime.js | cut -f1) · sintaksis: $E"
