#!/usr/bin/env bash
# Activate Node 24.11.1 for this repo (nvm / fnm). Source from project root:
#   source scripts/use-node-24.sh
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

if [[ -n "${NVM_DIR:-}" && -s "${NVM_DIR}/nvm.sh" ]]; then
  # shellcheck source=/dev/null
  . "${NVM_DIR}/nvm.sh"
elif [[ -s "${HOME}/.nvm/nvm.sh" ]]; then
  # shellcheck source=/dev/null
  . "${HOME}/.nvm/nvm.sh"
fi

if type nvm &>/dev/null; then
  nvm install >/dev/null 2>&1 || true
  nvm use
fi

if command -v fnm &>/dev/null; then
  eval "$(fnm env)"
  fnm use
fi

node "${ROOT}/scripts/check-node-version.mjs"
