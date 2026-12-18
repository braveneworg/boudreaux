# zsh does not expand a glob held in a variable

On 2026-12-17, building the message board, each slice was linted before its
commit with

```bash
FILES="src/lib/services/board-*.ts src/lib/board/*.ts"
pnpm exec oxlint --max-warnings 0 $=FILES; echo "lint exit: $?"
```

and every run printed `lint exit: 0`. None of them had linted a file.
`$=FILES` splits the value into words, but zsh does not then expand a glob
that came out of a variable (that needs `$~FILES`, or the `GLOB_SUBST`
option), so oxlint was handed the literal text `src/lib/services/board-*.ts`.
It found no such path, linted nothing and exited 0.

It surfaced only when the pre-commit hook refused a commit for a
`tanstack-query(exhaustive-deps)` error the "passing" lint had not seen. A
real run over the whole repository then found one error and four warnings
in files from five earlier commits. The hook had let those commits through
because lint-staged runs `oxlint --fix` without `--max-warnings 0`:
warnings pass the hook and fail `pnpm run lint`.

Prettier hid the mistake: it expands glob patterns itself, so the format
step over the same variable did real work and reported real files.

Rules:

- Lint a slice by passing the paths on the command line, where the shell
  expands them (`pnpm exec oxlint --max-warnings 0 src/lib/board src/hooks`),
  or pass directories, which need no expansion. Never hold glob patterns in
  a variable.
- A scoped lint that prints nothing proves nothing. Before trusting a new
  scoped lint command, plant a finding (an unused import) and see it
  reported, or check that the run names the number of files it read.
- A passing scoped lint does not replace `pnpm run lint` before a commit is
  called done: the hook's lint lets warnings through.
- See also [`zsh-no-word-splitting.md`](zsh-no-word-splitting.md): the same
  shell, the other half of the difference from bash.
