# A reviewer that runs specs runs them in the worktree

On 2026-12-23 two read-only reviewers were started on one worktree, and
each was told it might check a claim with `pnpm exec vitest run <file>`.
The prompt did not say where.

One of them wanted to run a spec against an earlier commit. It reported
that it extracted that commit into the scratchpad, linked the copy's
`node_modules` to the worktree's, and ran `pnpm exec` in the copy; that
`pnpm exec` installed dependencies there, through the link, into the
worktree (vitest 5.1.2 where the lockfile says 5.0.0); and that it then
ran `pnpm install --frozen-lockfile` in the worktree to put the versions
back. The other reviewer reported an install set off by its own
`pnpm exec` in the same minutes. Why pnpm installed was not looked into.

No tracked file changed. But a gate that had passed before the review now
described dependencies that had been replaced and put back, so it was run
again from a fresh `pnpm install --frozen-lockfile` before the push.

Rules:

- A prompt that lets a subagent run specs says where: inside the
  worktree, on the files as they are. It says not to copy the tree, and
  never to link `node_modules` into a copy.
- A spec is run against an earlier commit by the session that owns the
  worktree: write `git show <commit>:<path>` over the file, run, and copy
  the file back (`docs/lessons/testing/watch-the-red-run-before-the-fix.md`).
- After a subagent that could run `pnpm` hands back, run
  `pnpm install --frozen-lockfile` and the whole gate again. A green from
  before the subagent ran is not evidence about the tree it left.
- The scratchpad's parent folder is shared between agents. A copy a
  subagent left there is reported to the user, not removed.
