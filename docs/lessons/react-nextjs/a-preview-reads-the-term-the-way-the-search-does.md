# A preview reads the term the way the search does

The board's search dialog shows each match's words with the term in bold.
The server decides what matched; the page decides what to mark. When the
two read the term by different rules, the page marks a word the search
never looked for.

## What failed

On 2026-12-23 the first `boardSnippetOf` dropped a leading `@` or `#` from
the term before looking for it in a message's words. The search does not:

- `@bob` finds bob's messages by their author and reads no words at all.
  The preview marked "bob" wherever one of his messages said it, and cut
  the message around that word.
- `#punk` is read against a message's words as `#punk`. The preview marked
  a bare "punk" in a message that was found by its topic's tag.

The unit spec had a case that asserted the wrong rule, written from what
seemed helpful and not from the service. A reviewer traced `termOf` and
`BoardMessageService.search` and found it.

## Rules

- Before writing a client-side mark, cut or count of a server's matches,
  read how the server reads the term (`BoardMessageService.search`,
  `termOf`, `textOf`) and give the client the same rule, case by case.
- A row found another way (by its author, by its topic) has nothing to
  mark. Show its start.
- Write the spec's cases from the server's branches, one per branch, so a
  branch added there has an obvious place to be added here.
