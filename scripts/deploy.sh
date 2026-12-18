#!/usr/bin/env bash
# Сборка с base=/GrenkaGame/ и публикация dist/ в ветку gh-pages.
# gh-pages CLI не подхватывает credential helper, поэтому пушим вручную
# через временный worktree и токен gh.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TMP="$(mktemp -d)"
trap 'git -C "$ROOT" worktree remove "$TMP" --force >/dev/null 2>&1 || true; rm -rf "$TMP"' EXIT

cd "$ROOT"
GH_PAGES=true npx vite build

git worktree add --detach "$TMP" >/dev/null
cd "$TMP"
git checkout --orphan gh-pages-deploy >/dev/null 2>&1 || git checkout gh-pages-deploy
git rm -rf . --quiet >/dev/null 2>&1 || true
cp -r "$ROOT/dist/." .
touch .nojekyll
git add -A
git -c user.name=hermes -c user.email=hermes@local commit -q -m "deploy: $(date -u +%Y-%m-%dT%H:%MZ)"
TOKEN="$(gh auth token)"
git push -f "https://x-access-token:${TOKEN}@github.com/grenkagamerik-droid/GrenkaGame.git" gh-pages-deploy:gh-pages
echo "Deployed to https://grenkagamerik-droid.github.io/GrenkaGame/"
