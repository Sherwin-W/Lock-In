#!/usr/bin/env bash
# Start Habit League locally: Docker -> Supabase -> .env.local -> Next dev server.
# Safe to re-run. Does NOT wipe your local data (no db reset).
set -euo pipefail
cd "$(dirname "$0")"

if ! docker info >/dev/null 2>&1; then
  echo "Starting Docker Desktop (first launch can take a minute)..."
  open -a Docker
  until docker info >/dev/null 2>&1; do sleep 2; printf "."; done
  echo
fi

echo "Installing packages..."
npm install --no-audit --no-fund

echo "Starting Supabase (first run downloads images, a few minutes)..."
npx --yes supabase start
npx supabase migration up --local   # apply any new migrations, keeps data

# Point the app at the local stack.
STATUS="$(npx supabase status -o env)"
API_URL="$(printf '%s\n' "$STATUS" | sed -n 's/^API_URL="\{0,1\}\([^"]*\)"\{0,1\}$/\1/p')"
KEY="$(printf '%s\n' "$STATUS" | sed -n 's/^ANON_KEY="\{0,1\}\([^"]*\)"\{0,1\}$/\1/p')"
if [ -z "$KEY" ]; then
  KEY="$(printf '%s\n' "$STATUS" | sed -n 's/^PUBLISHABLE_KEY="\{0,1\}\([^"]*\)"\{0,1\}$/\1/p')"
fi
if [ -z "$API_URL" ] || [ -z "$KEY" ]; then
  echo "Couldn't read the URL/key from 'supabase status'. Run 'npx supabase status' and fill .env.local by hand."
  exit 1
fi
cat > .env.local <<ENV
NEXT_PUBLIC_SUPABASE_URL=$API_URL
NEXT_PUBLIC_SUPABASE_ANON_KEY=$KEY
NEXT_PUBLIC_SITE_URL=http://localhost:3000
NEXT_PUBLIC_PORTFOLIO_URL=
ENV
echo "Wrote .env.local"

echo
echo "App:    http://localhost:3000"
echo "Studio: http://127.0.0.1:54323  (tables + Storage > proofs)"
echo "Stop the app with Ctrl+C. Stop Supabase later with: npx supabase stop"
echo
npm run dev
