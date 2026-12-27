# A worktree finds packages only the main checkout has

A worktree under `.claude/worktrees/` sits inside the main checkout, so Node
looks in the main checkout's `node_modules` when the worktree's own lacks a
package. On 2026-12-27 jsdom was taken out of the lockfile as unused. One
spec still asked for it with `// @vitest-environment jsdom`, and the whole
unit suite passed locally on the main checkout's copy. CI, with no parent to
look in, failed both shards (PR #1048).

Rules:

- Before removing a package, search every way it is named, and not only
  imports: `git grep -n '<package>'` with no file filter and no `head`. The
  search that time was cut to ten lines, and the pragma came after them.
- A local pass does not prove a removed package is unused. Only CI, or a
  checkout outside this one, does.
- DOM specs run on happy-dom. No spec names `jsdom` in its pragma.
