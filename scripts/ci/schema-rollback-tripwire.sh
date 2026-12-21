#!/usr/bin/env bash
# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at https://mozilla.org/MPL/2.0/.
#
# Decide whether a rollback crosses a destructive schema change (ADR-0021).
#
# Usage: schema-rollback-tripwire.sh <live-sha|''> <target-sha>
#
# A rollback never touches the indexes, and the live version's additions are
# harmless to older code. What older code may need is a field, a type, an
# index or a collection name that the live version removed. Those show up as
# lines the target's schema package (packages/data-models) has and the live
# one lacks. Comments, imports, blank lines and specs never count. A line the
# live version only added to counts as changed: read the diff, then force.
#
# A target from before the schema package is always blocked: it reads the
# collections by the names they had under Prisma, so the renames have to be
# reversed first (ADR-0036).
#
# An empty live sha means the live version is unknown, as after a deploy that
# failed half-way. There is nothing to diff then, and only that last rule
# applies.
#
# Prints exactly one word on stdout — `clear` or `blocked` — and the schema
# diff (live → target) on stderr, so the run summary can show it. Exits
# non-zero, printing no decision, when either commit cannot be resolved.

set -euo pipefail

SCHEMA_PATH='packages/data-models/src'
SPECS=':(exclude)*.spec.ts'

fail() {
  echo "schema-rollback-tripwire: $1" >&2
  exit 1
}

if [ "$#" -ne 2 ] || [ -z "$2" ]; then
  echo "usage: schema-rollback-tripwire.sh <live-sha|''> <target-sha>" >&2
  exit 2
fi

live_sha=''
if [ -n "$1" ]; then
  live_sha=$(git rev-parse --verify --quiet "$1^{commit}") || fail "live commit '$1' not found in this clone"
fi
target_sha=$(git rev-parse --verify --quiet "$2^{commit}") || fail "target commit '$2' not found in this clone"

has_schemas() {
  git cat-file -e "$1:${SCHEMA_PATH}" 2> /dev/null
}

if ! has_schemas "$target_sha" && { [ -z "$live_sha" ] || has_schemas "$live_sha"; }; then
  echo "schema-rollback-tripwire: ${target_sha} has no ${SCHEMA_PATH}: it reads the collections by their old names, so reverse the renames first" >&2
  echo blocked
  exit 0
fi

if [ -z "$live_sha" ]; then
  echo "schema-rollback-tripwire: the live version is unknown; nothing to compare ${target_sha} with" >&2
  echo clear
  exit 0
fi

diff_output=$(git diff "$live_sha" "$target_sha" -- "$SCHEMA_PATH" "$SPECS")

if [ -z "$diff_output" ]; then
  echo "schema-rollback-tripwire: ${SCHEMA_PATH} identical at ${live_sha} and ${target_sha}" >&2
  echo clear
  exit 0
fi

printf '%s\n' "$diff_output" >&2

# Lines the target has that live lacks: `+` lines of the live→target diff,
# minus the `+++` file header, blank lines, comments, and imports.
removed_by_live=$(printf '%s\n' "$diff_output" |
  grep -E '^\+' | grep -Ev '^\+\+\+ ' | sed 's/^+//' |
  grep -Ev '^[[:space:]]*$' | grep -Ev '^[[:space:]]*(//|/\*|\*)' |
  grep -Ev '^import .* from ' || true)

if [ -n "$removed_by_live" ]; then
  echo "schema-rollback-tripwire: the live version removed or changed schema the target has:" >&2
  printf '%s\n' "$removed_by_live" >&2
  echo blocked
  exit 0
fi

echo "schema-rollback-tripwire: the live version only added to ${SCHEMA_PATH}; older code reads past additions" >&2
echo clear
