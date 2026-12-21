# A text filter runs its value as a regular expression

MongoDB compares text without regard to case only through a regular
expression, and reads whatever it is given as a pattern. A value a visitor
typed has to be escaped first.

It was found on 2026-11-13, when the data layer still wrote such filters
itself and did not escape the value. On the site that meant:

- every search box answered a `500` to anyone whose term began `(`, `[`,
  `*` or `\` (error 51111, an invalid pattern);
- a dot matched any character, so a duplicate check by name could find a
  different record;
- a public form handed the database a pattern its sender controlled, and a
  pattern built to backtrack is a way to spend the database's CPU.

A unit spec with a mocked model cannot see any of this: it asserts the
filter that was sent, and the filter looks right.

Rules:

- Never write `$regex` or a `RegExp` in a repository. Build the filter from
  `containsText`, `equalsText` or `inTexts` in
  `src/lib/repositories/_internal/filter-kit.ts`, which escape the value.
  `text-filter-seam.spec.ts` scans every repository and fails on one
  written by hand.
- A new text helper is proved in `filter-kit.contract.spec.ts` with a value
  made of pattern syntax and a row that holds those characters.
- A new search is added to `text-search.contract.spec.ts`, which calls the
  real repository reads with `(`, `[`, `*`, `\`, `.*`, `a{2` and `(?<x`.
- When a search answers `500` for some inputs and not others, try `(`
  before reading the query.
