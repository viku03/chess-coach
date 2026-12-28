#!/bin/bash
# Starts a test copy of Supabase in Docker with this repo's tables and rules, and writes its throwaway keys for tests/test_accounts.py.
# It never touches a real project. Stop it with: npx supabase@latest stop
set -euo pipefail
cd "$(dirname "$0")/.."
export SUPABASE_TELEMETRY_DISABLED=1
npx --yes supabase@latest start -x realtime,storage-api,imgproxy,mailpit,postgres-meta,studio,edge-runtime,logflare,vector,supavisor > /dev/null
npx --yes supabase@latest status -o env 2>/dev/null | sed -nE 's/^API_URL=/SUPABASE_URL=/p; s/^PUBLISHABLE_KEY=/SUPABASE_PUBLISHABLE_KEY=/p; s/^SECRET_KEY=/SUPABASE_SECRET_KEY=/p' > supabase/.env.local
[ "$(wc -l < supabase/.env.local)" -eq 3 ] || { echo "The test copy didn't give its keys."; exit 1; }
echo "The test copy is running."
