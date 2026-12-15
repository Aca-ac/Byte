#!/usr/bin/env bash
set -Eeuo pipefail

activate() {
  local revision=$1
  git checkout --detach "$revision"
  test "$(git rev-parse HEAD)" = "$revision"
  corepack pnpm install --frozen-lockfile
  corepack pnpm build
  printf 'BOD_RELEASE_SHA=%s\n' "$revision" > .release.env.next
  mv .release.env.next .release.env
  sudo systemctl restart bytedance-api
  if systemctl is-enabled --quiet bytedance-worker; then
    sudo systemctl restart bytedance-worker
  fi
  for attempt in {1..30}; do
    if curl -fsS --max-time 3 http://127.0.0.1:8787/ready |
       node -e 'const state = JSON.parse(require("fs").readFileSync(0,"utf8")); process.exit(state.ready && state.release === process.argv[1] ? 0 : 1)' "$revision"; then
      return 0
    fi
    sleep 2
  done
  return 1
}

release_version() {
  local candidate=$1 previous=$2
  trap 'trap - ERR; echo "Candidate failed, restoring $previous" >&2; activate "$previous"; echo "Rollback ready: $previous" >&2; exit 1' ERR
  activate "$candidate"
  trap - ERR
}

if [[ "${BASH_SOURCE[0]:-}" == "$0" || -z "${BASH_SOURCE[0]:-}" ]]; then
  [[ "$1" =~ ^[0-9a-f]{40}$ ]]
  git diff --exit-code --quiet HEAD --
  git fetch origin main
  test "$(git rev-parse FETCH_HEAD)" = "$1"
  sudo nginx -t
  release_version "$1" "$(git rev-parse HEAD)"
fi
