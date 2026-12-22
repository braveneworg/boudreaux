# A message line starting with `#` is a comment when git edits it

Commit bodies here open with the ticket, `#977. …`. A message given with
`git commit -F <file>` keeps that line, because git cleans it up only for
whitespace. A message that passes through an editor (an `amend!` fixup
folded by `rebase --autosquash`, a `reword`, `GIT_EDITOR=…`) is cleaned up
in strip mode, and every line starting with `#` is dropped as a comment.

On 2026-12-20, during #977 on `feat/mongoose-switch`, an `amend!` fixup
corrected a commit message whose body began `#977. No contract spec …`.
After the autosquash the line was gone and the body began mid-sentence.

Rules:

- In a message that will go through an editor, never start a line with
  `#`: write `For #977: …`, or keep the reference mid-line.
- Read `git log -1 --format=%B <commit>` after any rebase that touched a
  message.
- `reword` and an empty `amend!` commit run the pre-commit hook, which
  refuses a commit with nothing staged. To change only an unpushed
  commit's message, stop at it with an `edit` step and run
  `git reset --soft HEAD~1`. Then commit again with `-F <file>` and the
  hooks running, and `git rebase --continue`. Never `--no-verify`.
