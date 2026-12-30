#!/usr/bin/env bash
# tg-admin runtime'ini yig'ish: supabase/functions/tg-admin/handle.ts → runtime.js
# Admin/billing kodini o'zgartirgandan keyin SHU skriptni ishlating va ikkala
# faylni commit qiling. (index.ts — loader; u o'zgarmaydi.)
set -euo pipefail
cd "$(dirname "$0")/.."
cp supabase/functions/tg-admin/handle.ts frontend/tmp-admin.build.ts
python3 - <<'PY'
p = 'frontend/tmp-admin.build.ts'
s = open(p).read().replace("from 'npm:@supabase/supabase-js@2'", "from '@supabase/supabase-js'", 1)
open(p, 'w').write(s)
PY
(cd frontend && ./node_modules/.bin/esbuild ./tmp-admin.build.ts --bundle --format=esm \
  --platform=browser --target=es2020 --minify --outfile=../supabase/functions/tg-admin/runtime.js)
rm -f frontend/tmp-admin.build.ts
echo "admin runtime.js: $(du -h supabase/functions/tg-admin/runtime.js | cut -f1)"
