# A count of failures is matched to the files the sentence names

[A number in a commit message is counted from the diff](a-number-in-a-commit-message-is-counted-from-the-diff.md)
is about what a change deletes. On 2026-12-25 the same slip was made with
the result of a mutation run. The commit that moved `canSeeBoardMessage`
out of the message repository changed 11 service specs, and its message
said that a mutation of the rule "fails 18 cases in 9 of those specs".

The run did fail 18 cases in 9 spec files. One of the 9,
`board-attachment-views.spec.ts`, was not among the 11 the commit changed:
it never stood in for the rule. So 17 cases failed in 8 of "those specs",
and one more beside them. The two numbers were read off the run's summary
line, and "those" was added from memory.

Every hook passed. It was seen on reading the message back against the
list of failed files, before the push, and the commit was made again with
`git reset --soft HEAD~1` and the hooks running.

Rules:

- A sentence that says where failures landed is checked file by file: list
  the files that failed, list the files the sentence names, and compare
  the two lists.

  ```bash
  grep -E '^ FAIL' "$LOG" | sed 's/ >.*//' | sort | uniq -c
  git diff --cached --name-only -- '<the files the sentence names>'
  ```

- A run's summary line counts the whole run. It says nothing about which
  of the files a sentence singles out.
- "Those", "these" and "the same" point at a list. Write the list out
  before writing the word.
