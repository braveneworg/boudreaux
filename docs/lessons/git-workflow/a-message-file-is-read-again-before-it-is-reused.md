# A message file is read again before it is reused

A commit message kept in a file is only as good as the file is at the
moment `git commit -F` reads it. Agents launched from one session share a
scratchpad
([parallel agents share one scratchpad](../tooling/parallel-agents-share-the-scratchpad.md)),
and a file with a plain name there belongs to whoever wrote it last.

On 2026-12-23 the fix for the board's announcements view was committed
from `commit-msg.txt` in the scratchpad, and the message was right. Five
minutes later the review's fixes were folded into that unpushed commit
with `git commit --amend -F` and the same file. Another agent had written
its own `commit-msg.txt` in between. The amend put its message, "re-encode
once per draft", on a change to the announcements. Every hook passed: the
header was a valid one, for another change.

It was seen in the hook's last line, which prints the header, before
anything was pushed. The commit was taken back with
`git reset --soft HEAD~1` and made again from a file in a folder of the
task's own.

The scratchpad lesson already had the rule, with this failure described as
the one that had not happened yet. It is filed under `tooling/`, which this
task did not load: a fix with one commit did not look like shell-heavy
work. The gate's logs went to bare names there as well (`testrun.log`,
`lint.log`).

Rules:

- A message file is written for one commit. For a second commit, or an
  amend, write it again, or check it in the command that commits:

  ```bash
  test "$(head -1 "$F")" = 'fix(board): 🐛 the header you meant' \
    && git commit -F "$F"
  ```

- Keep the file under a folder named for the task
  (`<scratchpad>/<branch>/commit-msg.txt`), never at the scratchpad's top
  with a name another agent would choose.
- After every commit and every amend, read `git log -1 --format=%B`, not
  only the file count. A wrong message has the right number of files.
- Before the first write to the scratchpad, read the scratchpad lesson,
  whatever the task is.
- If a plain name was used, say so in the report: the file that was
  overwritten may have been another agent's, and its commit may carry the
  wrong message too.
