# A wrapped line that starts with a plus becomes a list

In markdown a line that starts with `+ `, `- ` or `* ` opens a list item,
in the middle of a paragraph too. `pnpm run format` then makes it a real
one: Prettier puts a blank line before it, rewrites the marker as `-`, and
indents the lines after it.

On 2026-12-24 a lesson quoted a test title, "matched chip + new-artist
block + persistence after save", and the line was wrapped by hand just
before the first `+`. The gate's format step turned the rest of the
paragraph into a list item. The step exits 0 when it rewrites a file, and
`prettier --check` passes afterwards. It was seen in the diff, before the
commit.

Rules:

- When wrapping prose by hand, no line starts with `+`, `-`, `*`, `>`, `#`
  or a number and a full stop. Break the line one word earlier or later.
- After `pnpm run format`, read `git status --short` and the diff of any
  docs file it touched. A file the formatter changed is a finding, whatever
  the exit code (see
  [a markdown list is not split by blank lines](a-markdown-list-is-not-split-by-blank-lines.md)).
