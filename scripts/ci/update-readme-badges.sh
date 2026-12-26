#!/usr/bin/env bash
# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at https://mozilla.org/MPL/2.0/.
#
# Writes the README's coverage and version badges: one shields.io endpoint
# JSON each, pushed to a public gist. ci.yml runs it on a push to main.
#
# That run has no unit tests, so the coverage figure is the committed one:
# the Lines row of COVERAGE_METRICS.md, the baseline
# scripts/check-coverage-regression.ts holds every pull request to. The real
# figure on main can be up to 2 points under it (the check's tolerance), or
# over it until somebody commits the file the check rewrites when coverage
# improves.
#
# Badges are cosmetic, so nothing they depend on stops the run: a figure
# that cannot be read, or a gist that cannot be written (an expired
# GIST_TOKEN, a 401 on back-to-back gist writes), is a warning, and the
# other badge is still written.
#
# Usage: update-readme-badges.sh <coverage-gist-id> <version-gist-id> [repo-root]
# Env:   GH_TOKEN             - may edit both gists (repo secret GIST_TOKEN)
#        BADGE_RETRY_SECONDS  - pause between attempts at one gist (default 5)

set -u

coverage_gist="${1:-}"
version_gist="${2:-}"
root="${3:-.}"
retry_seconds="${BADGE_RETRY_SECONDS:-5}"

if [ -z "$coverage_gist" ] || [ -z "$version_gist" ]; then
  echo "::error::Usage: update-readme-badges.sh <coverage-gist-id> <version-gist-id> [repo-root]"
  exit 1
fi

work_dir=$(mktemp -d)
trap 'rm -rf "$work_dir"' EXIT

# Replaces one file of a gist, trying three times over transient GitHub API
# failures. Never fails: see the header. --filename names the gist's file,
# the one the README reads the badge from; without it `gh` picks the file
# only while the gist holds a single one.
update_gist() {
  local gist_id="$1" file_name="$2" file="$3" attempt
  for attempt in 1 2 3; do
    if gh gist edit "$gist_id" --filename "$file_name" "$file"; then
      return 0
    fi
    echo "gh gist edit $gist_id failed (attempt $attempt/3)" >&2
    if [ "$attempt" -lt 3 ]; then
      sleep "$retry_seconds"
    fi
  done
  echo "::warning::Badge gist $gist_id could not be updated after 3 attempts; skipping (badge may be stale)."
}

write_badge() {
  local gist_id="$1" file_name="$2" label="$3" message="$4" color="$5"
  if ! jq -cn --arg label "$label" --arg message "$message" --arg color "$color" \
    '{schemaVersion: 1, label: $label, message: $message, color: $color}' \
    > "$work_dir/$file_name"; then
    echo "::warning::The $label badge could not be built; it is left as it is."
    return 0
  fi
  update_gist "$gist_id" "$file_name" "$work_dir/$file_name"
}

# The summary table's `| Lines | 99.08% |` row, in any case and spacing, as
# the regression check reads it. A history row starts with its date, so it
# is never this one.
committed_lines_coverage() {
  local s='[[:space:]]*'
  [ -f "$root/COVERAGE_METRICS.md" ] || return 0
  sed -n "s/^|${s}[Ll][Ii][Nn][Ee][Ss]${s}|${s}\([0-9][0-9]*\(\.[0-9][0-9]*\)\{0,1\}\)%${s}|${s}\$/\1/p" \
    "$root/COVERAGE_METRICS.md" | head -1
}

coverage_color() {
  awk -v pct="$1" 'BEGIN {
    if (pct >= 90) print "brightgreen"
    else if (pct >= 80) print "green"
    else if (pct >= 70) print "yellowgreen"
    else if (pct >= 60) print "yellow"
    else if (pct >= 50) print "orange"
    else print "red"
  }'
}

lines=$(committed_lines_coverage)
if [ -n "$lines" ]; then
  write_badge "$coverage_gist" coverage-badge.json coverage "${lines}%" "$(coverage_color "$lines")"
else
  echo "::warning::No Lines row in the summary table of COVERAGE_METRICS.md; the coverage badge is left as it is."
fi

version=$(jq -r '.version // empty' "$root/package.json")
if [ -n "$version" ]; then
  write_badge "$version_gist" version-badge.json version "v${version}" blue
else
  echo "::warning::No version in package.json; the version badge is left as it is."
fi
