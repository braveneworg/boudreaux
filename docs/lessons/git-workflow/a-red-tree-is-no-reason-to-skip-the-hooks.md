# A red working tree is no reason to skip the hooks

The pre-commit hook type-checks the staged files and runs the specs related
to every changed file in the working tree, staged or not. While a
half-finished change leaves the tree red, a small fix to an earlier commit
cannot pass the hook.

On 2026-12-20, during #977 on `feat/mongoose-switch`, the featured-artist
repository was mid-switch (its Prisma code no longer type-checked) when a
fix to an earlier, unpushed commit was ready. The fixup commit was tried
with `--no-verify`, and the auto-mode check refused it. Bypassing a hook is
never allowed here, whatever the reason.

Rules:

- Never pass `--no-verify` (or `-n`) to `git commit` or `git push`.
- When the tree is red because a change is half done, finish that change
  first, then commit the fix with the hooks running. The fixup can still be
  folded into its commit afterwards with
  `GIT_SEQUENCE_EDITOR=: git rebase -i --autosquash <base>` while the
  commits are unpushed.
- Or set the half-done work aside in a WIP commit (see
  `commit-wip-instead-of-stash.md`), never a bare stash.
