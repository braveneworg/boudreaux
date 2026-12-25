# "Each" with two claims is checked for both

["Each" and "as before" in a commit message are counts](each-and-as-before-in-a-commit-message-are-counts.md)
says to list the things an "each" covers and look at every one. On
2026-12-25 that was done for half a sentence. A docs commit for ADR-0037
changed three places beside the ADR, two code comments and a bullet of
`src/lib/AGENTS.md`, and its message said of them: "Each now says that
one repository is left, and that runTransaction is the only thing behind
a declared repository that still translates".

All three say that one repository is left. Two say the second thing. The
comment on the scan's list says why the last repository waits, and
nothing about `runTransaction` translating. The sentence was written
from the plan for the three edits, which had one purpose, and not from
the three hunks.

Every hook passed. It was seen on reading the message back against the
diff, before the push, and the commit was made again with
`git reset --soft HEAD~1` and the hooks running.

The first draft of this lesson then called the three places "three
comments". One of them is a bullet in a guide. The code review found it.

Rules:

- An "each" followed by "and" is two counts. Check every thing it covers
  against the first claim, then against the second.
- Write such a sentence with the hunks open (`git diff --cached`), one
  hunk at a time, not from what the edits were meant to do.
- When the things differ, give each its own sentence.
- The noun beside a count is checked too: list the things and say what
  each one is before calling them all by one name.
