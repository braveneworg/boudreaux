# A number in a commit message is counted from the diff

On 2026-12-24 the commit that declared `ArtistRepository` through
`repository()` (ADR-0037) said that 16 of its methods had been wrapped in
`runQuery` in the four modules behind the class, and that 18 hand-written
wraps were deleted in those four modules. Both numbers were wrong.
Fourteen methods were wrapped there, nine went through the shared job
writes, and four were wrapped in the class. The 18 was the scan's count of
lines naming `runQuery` in the four modules: the 14 calls and their four
import lines. The whole commit does delete 18 calls, the 14 and the four
in the class, which is not what the sentence said.

Every hook passed: a number in prose is checked by nothing. It was seen on
reading the message back, before the push, and the commit was made again
with `git reset --soft HEAD~1` and the hooks running.

Rules:

- Before a message states a count, count it from the staged diff, for the
  files the sentence names, and say what was counted:
  `git diff --cached -U0 -- <those files> | grep -c '^-.*runQuery('` is
  the calls removed there, not the lines that name it.
- A count a tool printed for another question is not the count the
  sentence needs. Read what the tool counted before quoting it.
- Parts that are said to make a whole are added up before the commit: here
  14, 9 and 4 for 27 methods.
- Read `git log -1 --format=%B` after every commit for its numbers too, not
  only for its header.
