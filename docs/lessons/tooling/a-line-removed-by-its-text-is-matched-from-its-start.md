# A line removed by its text is matched from its start

On 2026-12-24 a script took one repository at a time out of the
`NOT_YET_DECLARED` list in `repository-seam.spec.ts`, by replacing the text
`  '/tours/venue-repository.ts',` and its newline with nothing. The same
spec names that path a second time, eight spaces in, in the list one of its
own cases expects the scan to answer. The text to replace was the tail of
that line too, so it was in the file twice. The script asserted one match
before it wrote, stopped, and changed nothing; without the assertion it
would have cut the end off that expected list's line as well.

Rules:

- Match a whole line from its start: put the newline before it in the text
  to replace, and keep that newline in what replaces it.
- Assert the number of matches before writing, as that script did. A
  replace that finds two is not the edit that was meant.
- After a scripted edit, read the file's diff before going on: the lines
  that changed are the ones that were meant, and no others.
