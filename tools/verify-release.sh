#!/usr/bin/env bash
# Rebuild from this checkout. Never execute code supplied as a release asset.
set -euo pipefail
version="$(node -p "require('./codex/manifest.json').version")"
[[ "$version" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]]
if [[ -n "${RELEASE_TAG:-}" && "$RELEASE_TAG" != "$version" ]]; then
  echo "Release tag does not match codex/manifest.json ($version)." >&2
  exit 1
fi
gh release download "$version" --repo "$GITHUB_REPOSITORY" -D dist \
  -p 'kiki-*' -p manifest.json -p worker.mjs -p cloudflare.zip
cmp codex/manifest.json dist/manifest.json
cp dist/worker.mjs dist/released.mjs
node tools/package.mjs
cmp dist/released.mjs dist/worker.mjs
python tests/verify_bundle.py
node --test tests/worker.test.mjs
