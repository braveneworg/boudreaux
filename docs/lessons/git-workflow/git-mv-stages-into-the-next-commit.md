# `git mv` stages into the next commit, whatever it is

`git mv` (and `git rm`) change the index at once, and `git commit` takes the
whole index, not only the paths the last `git add` named.

On 2026-12-20, during the #976 review fixes on `feat/mongoose-switch`, a
helper was moved with `git mv` before three unrelated commits were made with
`git add <file> && git commit`. The rename rode into the first of them. That
commit did not pass on its own, because its spec still imported the old
path. It was caught before the push, and the three local commits were redone
with `git reset --soft` and `git restore --staged .`.

Rules:

- When several changes wait in the working tree, commit each with its paths
  named: `git commit -- <path>…`. That commits those paths only, whatever
  else is staged. A new file has to be added first, so check the index with
  `git diff --cached --stat` before that commit.
- Or leave the move for last, and make it the only change staged.
- After a run of commits, read `git show --stat HEAD~n..HEAD` before you
  push: every commit should hold only its own files.
- An unpushed commit with a stray file is redone with `git reset --soft`.
  Never `--hard`, and never once the branch is pushed.
