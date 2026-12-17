#!/usr/bin/env bash
# Jalankan semua ujian dari pangkalan data tempatan yang kosong.
# Guna: npm test   (perlukan Node 22+, wrangler dalam node_modules; Playwright pilihan untuk ujian UI)
set -euo pipefail
cd "$(dirname "$0")/.."
PORT=${PORT:-8787}
export WRANGLER_HIDE_BANNER=true
if curl -s "http://127.0.0.1:${PORT}/" >/dev/null 2>&1; then echo "Port ${PORT} sedang digunakan. Hentikan wrangler dev yang lain dahulu."; exit 1; fi
export BASE="http://127.0.0.1:${PORT}"
LOG=$(mktemp -d)
PIDS=()
# Setiap proses latar dimulakan dalam kumpulan proses sendiri (setsid) supaya workerd anak turut dihentikan.
cleanup() { for p in "${PIDS[@]}"; do kill -TERM -- "-$p" 2>/dev/null || kill "$p" 2>/dev/null || true; done; }
trap cleanup EXIT

[ -f .dev.vars ] || cp .dev.vars.example .dev.vars

echo "== Semak sintaks JS"
for f in src/*.js src/lib/*.js src/routes/*.js public/js/*.js public/js/views/*.js public/sw.js tools/*.mjs tests/*.mjs; do node --check "$f"; done

echo "== Checksum Bayarcash (dilangkau jika SDK PHP tiada)"
node tests/checksum.test.mjs

echo "== Pangkalan data tempatan baharu"
rm -rf .wrangler/state/v3/d1
npx wrangler d1 execute sistem-pasti --local --file db/schema.sql >/dev/null
npx wrangler d1 execute sistem-pasti --local --file db/seed.sql >/dev/null
# Skema boleh dijalankan semula tanpa ralat (IF NOT EXISTS / INSERT OR IGNORE).
npx wrangler d1 execute sistem-pasti --local --file db/schema.sql >/dev/null
npx wrangler d1 execute sistem-pasti --local --file db/seed.sql >/dev/null

echo "== Mula mock Google, mock Bayarcash dan wrangler dev"
setsid node tests/mock-google.mjs >"$LOG/google.log" 2>&1 & PIDS+=($!)
setsid node tests/mock-bayarcash.mjs >"$LOG/bayarcash.log" 2>&1 & PIDS+=($!)
setsid npx wrangler dev --local --port "$PORT" --ip 127.0.0.1 --test-scheduled >"$LOG/wrangler.log" 2>&1 & PIDS+=($!)
for i in $(seq 1 60); do curl -sf "$BASE/api/health" >/dev/null && break; sleep 1; done
curl -sf "$BASE/api/health" >/dev/null || { echo "wrangler dev gagal dimulakan"; tail -30 "$LOG/wrangler.log"; exit 1; }

echo "== Setup SuperAdmin pertama"
TOKEN=$(grep '^SETUP_TOKEN=' .dev.vars | cut -d= -f2-)
curl -sS --fail-with-body -X POST "$BASE/api/setup" -H "Origin: $BASE" -H 'Content-Type: application/json' \
  -d "{\"setup_token\":\"$TOKEN\",\"nama\":\"Pengurus Ujian\",\"login_id\":\"superadmin\",\"kata_laluan\":\"KataLaluan#2026\"}" >/dev/null

echo "== Ujian API (Fasa 0-6 + pentest)"
node tests/api.test.mjs

echo "== Ujian restore backup"
node tests/restore.test.mjs

if node -e "require.resolve('playwright', { paths: [process.cwd(), require('child_process').execSync('npm root -g').toString().trim()] })" 2>/dev/null; then
  echo "== Ujian UI (Playwright)"
  npx wrangler d1 execute sistem-pasti --local --command "DELETE FROM login_attempts" >/dev/null
  NODE_PATH="$(npm root -g)" node tests/ui.smoke.mjs
else
  echo "== Ujian UI dilangkau (Playwright tiada)"
fi
echo "SEMUA UJIAN LULUS"
