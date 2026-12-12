#!/bin/bash
set -e

export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/mac"

if ! command -v npm >/dev/null 2>&1; then
  printf '%s\n' '请先安装 Node.js 22，再双击此文件。' >&2
  exit 1
fi

if [[ ! -x node_modules/.bin/electron || ! -x node_modules/.bin/esbuild ]]; then
  npm ci
fi
exec npm start
