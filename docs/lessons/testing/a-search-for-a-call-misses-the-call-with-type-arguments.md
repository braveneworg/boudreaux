# A search for `name(` misses the call with type arguments

A spec that scans the sources for the callers of a function is tempted to
search for the name with its opening bracket, `name(`, so that an import or
a comment does not count. A generic function is also called as
`name<Type>(`, and that text does not hold `name(`.

On 2026-12-23 `board-caller-routes.spec.ts` checked its table of routes
against the sources by looking for `boardCallerRoute(`. Six routes are
built with it; the two that take an id call it as
`boardCallerRoute<{ id: string }>(`, and the search found four. The case
failed on its first run, because the table pinned all six. Had it only
asked for "at least these", two routes would have been outside the check
with nothing to show for it.

Rules:

- Search for the name alone, as a whole word (`\bname\b`), and say in the
  spec that an import or a comment counts.
- Pin the whole list a scan finds, not a part of it, so a miss shows as a
  failure and not as a shorter list nobody reads. A case that only proves
  the scan reads the right folder may name one file; it says that it is a
  guard and not the rule.
- Run a new scan against the real tree before trusting it, and count what
  it found against what you can count by hand (`git grep -c`).
