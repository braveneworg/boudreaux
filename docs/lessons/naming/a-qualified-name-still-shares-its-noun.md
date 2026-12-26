# A qualified name still shares its noun with the glossary

The Stripe webhook Lambda got a "local runner"
([ADR-0038](../../adr/0038-the-app-records-no-purchases.md), 2026-12-25).
`CONTEXT.md` defines **job runner**, and inside that entry calls it "the
runner". The new module's README section, its ADR and its lesson wrote
"the runner" too, for another thing. The glossary had been searched for the
words the earlier lessons are about, and not for the words of the new name
itself. The word came from the brief, which
[the first lesson](check-a-new-name-against-the-glossary.md) already says
is no excuse. Review found it after three documents were written.

Rules:

- Search `CONTEXT.md` for every word of the new name, the noun first.
  A list of words that clashed before is not a search.
- Two terms may share a noun when each is qualified and each has its own
  entry: **job runner**, **local runner**. The new entry names the other
  one and says they are unrelated.
- The bare noun then belongs to neither in prose. Write the qualified term
  in every document. Inside the module's own directory the short form in an
  identifier (`startRunner`) is read with its path.
