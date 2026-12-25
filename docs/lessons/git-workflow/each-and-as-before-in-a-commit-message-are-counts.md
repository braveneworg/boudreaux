# "Each" and "as before" in a commit message are counts

On 2026-12-25 the board's six repositories were declared through
`repository()` (ADR-0037, stage 2), one commit for each. Every number in
their messages had been counted from the diff, as
[a number in a commit message is counted from the diff](a-number-in-a-commit-message-is-counted-from-the-diff.md)
says. The review of the branch still found three sentences the diff did
not bear out. In each, the number was right and a word beside it was not.

- "11 service specs handed the rule to their stand-in […] The rule the
  services run in a spec is the real one, as before." Ten had handed over
  the real rule. The eleventh held `canSeeBoardMessage: vi.fn()`, so "as
  before" was false for it.
- "was a class of 19 static methods […] 10 in the repository, one in each
  method but createDraft […] and remove". One in each of 19 but two is 17.
  Seven of the 19 were written in another module and held none here;
  "each method" meant the other 12.
- "was a class of 11 static methods, each wrapping its work in runQuery
  by hand". Five of the 11 called one of two private functions, and those
  wrapped. The next paragraph of the same message said so.

Nothing was pushed. The commits were made again, in order, on a fresh
branch off `origin/main`: `git cherry-pick -n <commit>`, then
`git commit -F <the corrected message>`, so every hook ran on each.

`docs/lessons/testing/a-sentence-about-other-specs-is-counted-in-them.md`
says the same of a comment in code. A commit message is held to it too.

Rules:

- "Each", "every", "all" and "as before" are counts. For each one in a
  message, list the things it covers and look at every one of them in the
  base, not in memory:

  ```bash
  git grep -n '<what the sentence says each has>' <base> -- <the files>
  ```

- "One in each but N" is checked by arithmetic: the things counted, less
  N, is the number written before it.
- When the things are not alike, say how many are which: "10 handed it the
  real rule, and one a `vi.fn()`".
- A message is read once more as a reviewer would, after the numbers are
  checked, for the words between them.
