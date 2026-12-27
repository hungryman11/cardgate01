#!/usr/bin/env bash
# Unit-test the persistence layer with a fake in-memory backend.
# No real Vibed/Vercel services are called.
set -euo pipefail
cd "$(dirname "$0")/.."
rm -rf /tmp/cardgate-persistence-test
npx tsc src/lib/store.ts src/lib/persistence.ts src/lib/types.ts \
  --module commonjs --target es2022 --outDir /tmp/cardgate-persistence-test \
  --moduleResolution node --esModuleInterop --skipLibCheck
cp scripts/persistence.test.cjs /tmp/cardgate-persistence-test/test.cjs
node /tmp/cardgate-persistence-test/test.cjs
