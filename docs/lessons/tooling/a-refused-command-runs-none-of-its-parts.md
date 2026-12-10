# A refused command runs none of its parts

In a worktree session the isolation hook refuses a Bash command it cannot
verify: a long chain that mixes `git` with loops, pipes into `node -e`, or a
heredoc. The refusal covers the whole command. Nothing in it runs, including
the plain `mkdir` and `mv` at its start.

On 2026-12-09 a new gate spec had to sit outside the tree while three
earlier commits were made, because the pre-commit hook runs
`vitest --changed` over untracked specs too. The `mv` that parked it was the
first step of a long survey command, sent in the same turn as a second
command. The hook refused the first command and the second one ran, so the
turn looked productive and the refusal went unread. The spec stayed in the
tree. The next full gate ran 18,598 tests, failed on that one spec, and
stopped before lint and format; both had to be run again.

Rules:

- A step that later work depends on (parking a file, creating a folder,
  switching a branch) gets a command of its own, and its result is read
  before anything relies on it.
- When several commands go out in one turn, read every result. One refusal
  among several successes is easy to miss, and it means that command did
  nothing at all.
- After a refusal, check the state the command was meant to change
  (`ls`, `git status --short`) instead of assuming any part of it landed.
- Keep analysis out of the shell line: write the script to the scratchpad
  with the Write tool and run it as `node <file>`. The hook accepts that,
  and the script can be rerun.
