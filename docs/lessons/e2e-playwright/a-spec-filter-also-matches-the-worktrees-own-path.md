# A spec filter also matches the worktree's own path

On 2026-12-26 `playwright test language-filter` was meant to run one spec
file of three tests. It ran all 555. Playwright reads the words after
`test` as patterns against each spec's **absolute** path, and the worktree
was `.claude/worktrees/feat-language-filter`, so every file matched.

## Rules

- Name a spec by its place in the tree: `e2e/tests/language-filter`, never
  a bare word that the branch, and so the worktree, is named after.
- Before a run meant to be short, `--list` says how many tests it holds.
