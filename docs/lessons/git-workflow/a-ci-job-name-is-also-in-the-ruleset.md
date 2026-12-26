# A CI job's name is also in the ruleset

Since 2026-12-25 the run of `ci.yml` on `main` builds the app the deploy
ships and updates the README badges, and nothing else. Every check runs on
the pull request. That is safe only while the `main-branch` ruleset requires
each of those checks, with "require branches to be up to date" on: the pull
request's run then tests the tree that lands, and nothing tests it again.

The ruleset is a GitHub setting, not a file in the repository. It matches a
check by the name GitHub reports for it, which is the job's `name:` with its
matrix values filled in (`Unit Tests (Shard 1/2)`). So a change to `ci.yml`
can break the rule from either side, and no hook sees it:

- A job renamed or removed, or a matrix that loses a value, leaves a required
  name that no job reports. GitHub waits for it without end, on every pull
  request, the one that made the change included.
- A job added is required by nothing until its name is in the ruleset. It
  can be red at the merge, and no run on `main` repeats it.

Before that date the ruleset required `Build Next.js app` alone and the run
on `main` repeated every check. A pull request with a red shard could be
merged, and the failure showed only afterwards, as a deploy that did not
start.

Rules:

- A job renamed, added or removed, or a matrix changed, is three edits: the
  workflow, `REQUIRED_CHECKS` in `scripts/ci/ci-required-checks.spec.ts`, and
  the ruleset's required checks. The spec fails until the first two agree.
  Nothing in the repository reads the third, so read it:

  ```bash
  gh api repos/braveneworg/boudreaux/rules/branches/main \
    --jq '.[] | select(.type == "required_status_checks")
      | .parameters.required_status_checks[].context'
  ```

- The ruleset is the owner's to change, not an agent's. Say in the pull
  request which names leave the list and which join it. For a rename the
  owner changes the list while that pull request is open, and merges it
  first: until then its new name is required of every other pull request,
  which cannot report it before it has `main` merged in.
- A job that is not the build or the badges carries
  `if: github.event_name == 'pull_request'`. A skipped job does not fail the
  run, and a job that `needs` a skipped job is skipped with it, so `build`
  never needs one of them.
- GitHub counts a skipped job as passed, a required one too. A condition
  that skips a required job on a pull request would let every pull request
  through. The spec reads `ci.yml` as text (`scripts/ci/workflow-jobs.ts`)
  and fails on a job condition, a `needs` or a matrix it cannot read. Write
  the key the way the reader knows, or teach the reader the new condition,
  and never loosen it to get past one.
- The run on `main` cannot be exercised by a pull request's own run
  ([a workflow that runs only on main is first tested after the merge](../tooling/a-main-only-workflow-is-first-tested-after-the-merge.md)).
  After a change to what a push runs, read the first run on `main`: the
  build ran, the run concluded `success`, and the deploy started.
- Admins can bypass the ruleset. The version bump relies on that
  ([GH013 on the release push](../ops/gh013-read-the-rule-suite-before-blaming-the-token.md)).
  A merge that bypasses it reaches production with no check behind it.
