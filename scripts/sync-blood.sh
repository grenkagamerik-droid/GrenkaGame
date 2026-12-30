#!/usr/bin/env bash
# Синхронизирует сгенерированную боевую сборку Blood в public/:
#   battle.html -> public/blood-battle.html
#   blood-art/<hash>/* -> public/blood-art/<hash>/*
# Использование: bash scripts/sync-blood.sh [/root/blood/apps/bloodify-arena/web]
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC="${1:-/root/blood/apps/bloodify-arena/web}"

if [ ! -f "$SRC/battle.html" ]; then
  echo "Нет $SRC/battle.html — сначала соберите Blood web (node build.mjs)" >&2
  exit 1
fi

cp "$SRC/battle.html" "$ROOT/public/blood-battle.html"
rm -rf "$ROOT/public/blood-art"
if [ -d "$SRC/blood-art" ]; then
  cp -r "$SRC/blood-art" "$ROOT/public/blood-art"
fi

# Проверяем, что HTML ссылается на реально существующий версионированный каталог арта.
ART_BASE="$(grep -o 'blood-art/[0-9a-f]\{10\}/' "$ROOT/public/blood-battle.html" | head -n 1 || true)"
if [ -z "$ART_BASE" ]; then
  echo "В battle.html не найден путь blood-art/<hash>/" >&2
  exit 1
fi
if [ ! -d "$ROOT/public/${ART_BASE%/}" ]; then
  echo "Не найден каталог public/${ART_BASE%/}" >&2
  exit 1
fi
echo "synced blood-battle.html ($(du -h "$ROOT/public/blood-battle.html" | cut -f1)) + ${ART_BASE}*"
