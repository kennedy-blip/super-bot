#!/usr/bin/env bash
# Run every SuperBot check hermetically: the build must not pick up the
# committed .env, so no test fixture embeds the Gemini key.
set -euo pipefail
cd "$(dirname "$0")/../.."
export SUPERBOT_DISABLE_DOTENV=1
unset VITE_GEMINI_API_KEY || true

echo "== python build =="
python3 static-site/build.py

echo "== python unit tests =="
python3 -m unittest discover -s static-site/tests -p 'test_build.py'

echo "== jsdom interaction tests (generated output) =="
node static-site/tests/test_interactions.cjs

echo "== production-equivalent build (npm ci && ./node_modules/.bin/vite build) =="
python3 static-site/tests/verify_render_build.py --keep

echo "== jsdom interaction tests (published dist/) =="
npm run build >/dev/null
node static-site/tests/test_interactions.cjs --built

echo "ALL SUPERBOT CHECKS PASSED"
