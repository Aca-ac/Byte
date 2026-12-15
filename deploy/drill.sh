#!/usr/bin/env bash
set -Eeuo pipefail
source "$(dirname "$0")/release.sh"
sandbox=$(mktemp -d)
trap 'rm -f "$sandbox/active" "$sandbox/log"; rmdir "$sandbox"' EXIT
activate() {
  echo "$1" >> "$sandbox/log"
  echo "$1" > "$sandbox/active"
  test "$1" != bad
}
set +e
( set -e; release_version bad good )
status=$?
set -e
test "$status" -ne 0
test "$(cat "$sandbox/active")" = good
test "$(cat "$sandbox/log")" = "$(printf 'bad\ngood')"
release_version next good
test "$(cat "$sandbox/active")" = next
echo "Rollback and subsequent release passed"
